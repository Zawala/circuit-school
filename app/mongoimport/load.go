// Package mongoimport moves the hosted edition's data from MongoDB to PostgreSQL: learners, their runs,
// the curriculum and its upload history. Sessions are left behind, so everyone signs in once more.
package mongoimport

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"go.laravel.com/auth/social"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/course"
	"app/curriculum"
	"app/models"
)

// ErrNotEmpty refuses to import into a database that already has learners, so learners and runs are never mixed
// or duplicated by a second run of the import.
var ErrNotEmpty = errors.New("the PostgreSQL database already has learners; import into a freshly migrated database")

// User is a learner as the old API stored it. ID is "google:" followed by their Google subject.
type User struct {
	ID      string
	Email   string
	Name    string
	Role    string
	Created time.Time
}

// Run is one learner's run, keyed by the old user ID.
type Run struct {
	User    string
	State   course.Run
	Updated time.Time
}

type Curriculum struct {
	Version  string
	Modes    []string
	Tracks   []course.Track
	Missions []course.MissionDoc
}

type Upload struct {
	At      time.Time
	By      string
	SHA256  string
	Version string
	Changes map[string]course.ChangeCount
}

// Dump is everything worth keeping from MongoDB. Curriculum is nil when MongoDB never held one.
type Dump struct {
	Users      []User
	Runs       []Run
	Curriculum *Curriculum
	Uploads    []Upload
}

type Report struct {
	Users, Runs, Tracks, Missions, Uploads int
	// Skipped explains each record that was left out.
	Skipped []string
}

const googlePrefix = "google:"

// Load writes a dump in one transaction: either everything arrives or nothing does.
func Load(ctx context.Context, d Dump) (Report, error) {
	var rep Report
	err := db.Transaction(ctx, func(ctx context.Context) error {
		rep = Report{}
		if n, err := db.Table("users").Count(ctx); err != nil {
			return err
		} else if n > 0 {
			return ErrNotEmpty
		}

		ids, emails, err := loadUsers(ctx, d.Users, &rep)
		if err != nil {
			return err
		}
		if err := loadRuns(ctx, d.Runs, ids, &rep); err != nil {
			return err
		}
		if c := d.Curriculum; c != nil && len(c.Missions) > 0 {
			if err := curriculum.Replace(ctx, c.Version, c.Modes, c.Tracks, c.Missions); err != nil {
				return err
			}
			rep.Tracks, rep.Missions = len(c.Tracks), len(c.Missions)
			// The seeded history describes the bundled curriculum, which the imported one replaces.
			if _, err := db.Table("curriculum_uploads").Delete(ctx); err != nil {
				return err
			}
		}
		return loadUploads(ctx, d.Uploads, emails, &rep)
	})
	return rep, err
}

func loadUsers(ctx context.Context, users []User, rep *Report) (map[string]int64, map[string]int64, error) {
	ids := map[string]int64{}
	emails := map[string]int64{}
	for _, u := range users {
		subject, ok := strings.CutPrefix(u.ID, googlePrefix)
		email := strings.ToLower(strings.TrimSpace(u.Email))
		switch {
		case !ok || subject == "":
			rep.Skipped = append(rep.Skipped, fmt.Sprintf("user %q: not a Google account", u.ID))
			continue
		case email == "":
			rep.Skipped = append(rep.Skipped, fmt.Sprintf("user %q: no email address", u.ID))
			continue
		case emails[email] != 0:
			rep.Skipped = append(rep.Skipped, fmt.Sprintf("user %q: %s already belongs to another Google account", u.ID, email))
			continue
		}
		role := models.RoleLearner
		if u.Role == models.RoleAdmin {
			role = models.RoleAdmin
		}
		created := u.Created
		if created.IsZero() {
			created = time.Now().UTC()
		}
		provider := social.Google
		row := models.User{
			Name: cmp.Or(u.Name, email), Email: email, Role: role,
			Provider: &provider, ProviderID: &subject,
			// The old API only let in addresses Google had verified.
			EmailVerifiedAt: &created, CreatedAt: created,
		}
		if err := model.Create(ctx, &row); err != nil {
			return nil, nil, fmt.Errorf("user %q: %w", u.ID, err)
		}
		ids[u.ID], emails[email] = row.ID, row.ID
		rep.Users++
	}
	return ids, emails, nil
}

func loadRuns(ctx context.Context, runs []Run, ids map[string]int64, rep *Report) error {
	// Keep the latest run when one learner somehow has two for a mission.
	runs = slices.Clone(runs)
	slices.SortStableFunc(runs, func(a, b Run) int { return b.Updated.Compare(a.Updated) })
	seen := map[string]bool{}
	for _, r := range runs {
		userID, ok := ids[r.User]
		if !ok {
			rep.Skipped = append(rep.Skipped, fmt.Sprintf("run of %q on %q: the learner was not imported", r.User, r.State.Mission))
			continue
		}
		key := r.User + "\x00" + r.State.Mission
		if seen[key] {
			rep.Skipped = append(rep.Skipped, fmt.Sprintf("run of %q on %q: an older duplicate", r.User, r.State.Mission))
			continue
		}
		seen[key] = true
		updated := r.Updated
		if updated.IsZero() {
			updated = time.Now().UTC()
		}
		row := models.Run{UserID: userID, CreatedAt: updated, UpdatedAt: updated}
		row.SetState(r.State)
		if err := model.Create(ctx, &row); err != nil {
			return fmt.Errorf("run of %q on %q: %w", r.User, r.State.Mission, err)
		}
		rep.Runs++
	}
	return nil
}

func loadUploads(ctx context.Context, uploads []Upload, emails map[string]int64, rep *Report) error {
	for _, u := range uploads {
		row := models.CurriculumUpload{ByEmail: u.By, SHA256: u.SHA256, Version: u.Version, CreatedAt: u.At, UpdatedAt: u.At,
			Changes: db.JSON[map[string]course.ChangeCount]{V: u.Changes}}
		if id, ok := emails[strings.ToLower(u.By)]; ok {
			row.UserID = &id
		}
		if row.Changes.V == nil {
			row.Changes.V = map[string]course.ChangeCount{}
		}
		if err := model.Create(ctx, &row); err != nil {
			return fmt.Errorf("upload %q: %w", u.Version, err)
		}
		rep.Uploads++
	}
	return nil
}
