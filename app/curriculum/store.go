// Package curriculum keeps the current course in memory and is the only code that writes the curriculum tables.
package curriculum

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"sync/atomic"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/course"
	"app/models"
)

// Seed is the bundled curriculum, generated from the standalone edition by deploy/export.cjs.
// It is loaded into an empty database once; later starts never overwrite what an administrator uploaded.
//
//go:embed seed.json
var Seed []byte

// ErrStale means another upload was applied after this one was validated.
var ErrStale = errors.New("the curriculum changed after this upload was checked; validate it again")

// Store holds the current course as an immutable snapshot that is swapped, never edited.
type Store struct {
	seed []byte
	cur  atomic.Pointer[course.Course]
	load sync.Mutex
}

func NewStore(seed []byte) *Store {
	return &Store{seed: seed}
}

// Current returns the loaded course, loading it (and seeding an empty database) on first use.
func (s *Store) Current(ctx context.Context) (*course.Course, error) {
	if c := s.cur.Load(); c != nil {
		return c, nil
	}
	if err := s.Sync(ctx); err != nil {
		return nil, err
	}
	return s.cur.Load(), nil
}

// Sync reloads the course when the stored version differs from the loaded one. Every server process calls it
// on a tick, so an upload applied by one process reaches the others.
func (s *Store) Sync(ctx context.Context) error {
	s.load.Lock()
	defer s.load.Unlock()
	meta, err := model.Query[models.CurriculumMeta]().First(ctx)
	if err != nil {
		return err
	}
	if meta.Version == "" {
		if err := s.seedLocked(ctx); err != nil {
			return err
		}
		return nil
	}
	if c := s.cur.Load(); c != nil && c.Version == meta.Version {
		return nil
	}
	return s.reloadLocked(ctx)
}

func (s *Store) seedLocked(ctx context.Context) error {
	up, err := course.ParseUpload(s.seed)
	if err != nil {
		return fmt.Errorf("bundled curriculum: %w", err)
	}
	p := course.PlanUpload(course.Empty(), up)
	if len(p.Errors) > 0 {
		return fmt.Errorf("bundled curriculum is invalid: %v", p.Errors)
	}
	if len(p.Missions.Added) == 0 {
		return errors.New("bundled curriculum is empty")
	}
	_, err = s.write(ctx, "", p, nil, "seed", Digest(s.seed))
	if errors.Is(err, ErrStale) {
		// Another process seeded first.
		return s.reloadLocked(ctx)
	}
	if err != nil {
		return err
	}
	slog.Info("seeded curriculum", "tracks", len(p.Tracks.Added), "missions", len(p.Missions.Added))
	return s.reloadLocked(ctx)
}

// Apply writes a validated plan made against the course with version base, bumps the version and reloads.
func (s *Store) Apply(ctx context.Context, base string, p course.Plan, by *models.User, sha string) (string, error) {
	if len(p.Errors) > 0 {
		return "", errors.New("an upload with errors cannot be applied")
	}
	s.load.Lock()
	defer s.load.Unlock()
	var uploader *int64
	email := ""
	if by != nil {
		uploader, email = &by.ID, by.Email
	}
	version, err := s.write(ctx, base, p, uploader, email, sha)
	if err != nil {
		return "", err
	}
	return version, s.reloadLocked(ctx)
}

// write runs in one transaction that locks the metadata row, so concurrent uploads from any process
// are applied one at a time, and an upload validated against an older version is refused.
func (s *Store) write(ctx context.Context, base string, p course.Plan, uploader *int64, email, sha string) (string, error) {
	version := newVersion()
	err := db.Transaction(ctx, func(ctx context.Context) error {
		meta, err := model.Query[models.CurriculumMeta]().LockForUpdate().First(ctx)
		if err != nil {
			return err
		}
		if meta.Version != base {
			return ErrStale
		}
		if len(p.NewTracks) > 0 {
			rows := make([]models.Track, len(p.NewTracks))
			for i, t := range p.NewTracks {
				rows[i] = trackRow(t)
			}
			if _, err := model.Upsert(ctx, rows, []string{"id"}); err != nil {
				return err
			}
		}
		if len(p.NewMissions) > 0 {
			rows := make([]models.Mission, len(p.NewMissions))
			for i, m := range p.NewMissions {
				rows[i] = missionRow(m)
			}
			if _, err := model.Upsert(ctx, rows, []string{"id"}); err != nil {
				return err
			}
		}
		err = model.Update(ctx, &meta, db.Values{"version": version, "modes": db.JSON[[]string]{V: p.Modes}})
		if err != nil {
			return err
		}
		return model.Create(ctx, &models.CurriculumUpload{
			UserID: uploader, ByEmail: email, SHA256: sha, Version: version,
			Changes: db.JSON[map[string]course.ChangeCount]{V: map[string]course.ChangeCount{
				"tracks":   {Added: len(p.Tracks.Added), Updated: len(p.Tracks.Updated)},
				"topics":   {Added: len(p.Topics.Added), Updated: len(p.Topics.Updated)},
				"missions": {Added: len(p.Missions.Added), Updated: len(p.Missions.Updated)},
			}},
		})
	})
	return version, err
}

func (s *Store) reloadLocked(ctx context.Context) error {
	meta, err := model.Query[models.CurriculumMeta]().First(ctx)
	if err != nil {
		return err
	}
	trackRows, err := model.Query[models.Track]().OrderBy("position").Get(ctx)
	if err != nil {
		return err
	}
	missionRows, err := model.Query[models.Mission]().OrderBy("position").Get(ctx)
	if err != nil {
		return err
	}
	tracks := make([]course.Track, len(trackRows))
	for i, t := range trackRows {
		tracks[i] = course.Track{ID: t.ID, Name: t.Name, Description: t.Description, Accent: t.Accent, Order: t.Position, Topics: t.Topics.V}
	}
	docs := make([]course.MissionDoc, len(missionRows))
	for i, m := range missionRows {
		docs[i] = course.MissionDoc{ID: m.ID, Track: m.TrackID, Topic: m.Topic, Mode: m.Mode, Title: m.Title, Brief: m.Brief,
			Readings: m.Readings.V, CaseStudy: m.CaseStudy, Order: m.Position, Questions: m.Questions.V}
	}
	s.cur.Store(course.Build(meta.Version, meta.Modes.V, tracks, docs))
	return nil
}

func trackRow(t course.Track) models.Track {
	topics := t.Topics
	if topics == nil {
		topics = []course.Topic{}
	}
	return models.Track{ID: t.ID, Name: t.Name, Description: t.Description, Accent: t.Accent, Position: t.Order,
		Topics: db.JSON[[]course.Topic]{V: topics}}
}

func missionRow(m course.MissionDoc) models.Mission {
	readings := m.Readings
	if readings == nil {
		readings = [][]string{}
	}
	return models.Mission{ID: m.ID, TrackID: m.Track, Topic: m.Topic, Mode: m.Mode, Title: m.Title, Brief: m.Brief,
		Readings: db.JSON[[][]string]{V: readings}, CaseStudy: m.CaseStudy, Position: m.Order,
		Questions: db.JSON[[]course.Question]{V: m.Questions}}
}

func Digest(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func newVersion() string {
	return rand.Text()[:16]
}

// Replace swaps the whole stored curriculum for another, such as one moved over from MongoDB. It runs in the
// caller's transaction and leaves upload history alone; running servers pick the new version up on their next sync.
func Replace(ctx context.Context, version string, modes []string, tracks []course.Track, docs []course.MissionDoc) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		meta, err := model.Query[models.CurriculumMeta]().LockForUpdate().First(ctx)
		if err != nil {
			return err
		}
		if _, err := db.Table("missions").Delete(ctx); err != nil {
			return err
		}
		if _, err := db.Table("tracks").Delete(ctx); err != nil {
			return err
		}
		for _, t := range tracks {
			row := trackRow(t)
			if err := model.Create(ctx, &row); err != nil {
				return err
			}
		}
		for _, m := range docs {
			row := missionRow(m)
			if err := model.Create(ctx, &row); err != nil {
				return err
			}
		}
		return model.Update(ctx, &meta, db.Values{"version": version, "modes": db.JSON[[]string]{V: modes}})
	})
}
