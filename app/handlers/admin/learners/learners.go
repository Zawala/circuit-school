// Package learners lets administrators look up learners and their progress.
package learners

import (
	"strings"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/course"
	"app/models"
	"app/services"
)

type learnerRow struct {
	ID         int64                  `json:"id"`
	Name       string                 `json:"name"`
	Email      string                 `json:"email"`
	Role       string                 `json:"role"`
	Started    int                    `json:"started"`
	Tracks     []course.TrackProgress `json:"tracks"`
	LastActive *time.Time             `json:"lastActive"`
}

type runSummary struct {
	UserID    int64
	MissionID string
	Best      int
	UpdatedAt time.Time
}

// Index lists learners by email, 50 to a page, optionally searching names and emails.
func Index(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	query := model.Query[models.User]()
	if q != "" {
		like := likePattern(q)
		query = query.WhereRaw("(name ilike ? or email ilike ?)", like, like)
	}
	users, err := query.OrderBy("email").OrderBy("id").Paginate(r, r.Page(50))
	if err != nil {
		return web.Fail(err)
	}
	ids := make([]int64, 0, len(users.Items()))
	for _, u := range users.Items() {
		ids = append(ids, u.ID)
	}
	byUser := map[int64][]runSummary{}
	if len(ids) > 0 {
		runs, err := db.Table("runs").Select("user_id", "mission_id", "best", "updated_at").WhereIn("user_id", ids).Get[runSummary](r)
		if err != nil {
			return web.Fail(err)
		}
		for _, run := range runs {
			byUser[run.UserID] = append(byUser[run.UserID], run)
		}
	}
	rows := users.Map(func(u models.User) learnerRow {
		runs := byUser[u.ID]
		states := make([]course.Run, len(runs))
		times := make([]time.Time, len(runs))
		for i, run := range runs {
			states[i] = course.Run{Mission: run.MissionID, Best: run.Best}
			times[i] = run.UpdatedAt
		}
		return learnerRow{ID: u.ID, Name: u.Name, Email: u.Email, Role: u.Role, Started: len(runs),
			Tracks: c.ProgressByTrack(states), LastActive: lastPlayed(times)}
	})
	return inertia.Render("Admin/Learners", inertia.Props{"learners": rows.WithQueryString(), "q": q})
}

type learnerRun struct {
	Mission  string         `json:"mission"`
	Title    string         `json:"title"`
	Track    string         `json:"track"`
	Best     int            `json:"best"`
	Count    int            `json:"count"`
	Phase    string         `json:"phase"`
	Imported bool           `json:"imported"`
	Updated  time.Time      `json:"updated"`
	Missed   []missedPrompt `json:"missed"`
}

type missedPrompt struct {
	ID     string `json:"id"`
	Prompt string `json:"prompt"`
}

// Show is one learner: progress per track, and every mission they started with the questions they missed.
func Show(r *web.Request) *web.Response {
	id, err := r.PathInt("learner")
	if err != nil {
		return web.Fail(err)
	}
	user, err := model.Find[models.User](r, id)
	if err != nil {
		return web.Fail(err)
	}
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	runs, err := model.Query[models.Run]().WhereEq("user_id", id).Latest("updated_at").Get(r)
	if err != nil {
		return web.Fail(err)
	}
	rows := make([]learnerRun, 0, len(runs))
	states := make([]course.Run, len(runs))
	times := make([]time.Time, len(runs))
	for i, run := range runs {
		states[i], times[i] = run.State(), run.UpdatedAt
		// A mission removed from the curriculum keeps the title and track the run captured.
		info := run.Info.V
		if m, ok := c.Missions[run.MissionID]; ok {
			info = m.Summary
		}
		missed := []missedPrompt{}
		for _, step := range run.Steps.V {
			if run.Missed.V[step.Question.ID] {
				missed = append(missed, missedPrompt{ID: step.Question.ID, Prompt: step.Question.Prompt})
			}
		}
		rows = append(rows, learnerRun{Mission: run.MissionID, Title: info.Title, Track: info.Track, Best: run.Best,
			Count: len(run.Steps.V), Phase: run.Phase, Imported: run.Imported, Updated: run.UpdatedAt, Missed: missed})
	}
	return inertia.Render("Admin/Learner", inertia.Props{
		"learner": map[string]any{
			"id": user.ID, "name": user.Name, "email": user.Email, "role": user.Role, "created": user.CreatedAt,
			"lastActive": lastPlayed(times), "tracks": c.ProgressByTrack(states),
		},
		"runs":   rows,
		"tracks": c.Catalog.Tracks,
	})
}

func lastPlayed(times []time.Time) *time.Time {
	var last *time.Time
	for _, t := range times {
		if last == nil || t.After(*last) {
			last = &t
		}
	}
	return last
}

// likePattern matches q anywhere, treating LIKE's wildcards in q literally.
func likePattern(q string) string {
	return "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(q) + "%"
}
