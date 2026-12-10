// Package admin serves the administrator overview.
package admin

import (
	"time"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/course"
	"app/services"
)

type missionStat struct {
	MissionID string  `json:"id"`
	Title     string  `json:"title"`
	Completed int     `json:"completed"`
	Average   float64 `json:"average"`
}

type activity struct {
	Email     string    `json:"email"`
	MissionID string    `json:"-"`
	Mission   string    `json:"mission" db:"-"`
	Phase     string    `json:"phase"`
	Best      int       `json:"best"`
	UpdatedAt time.Time `json:"updated"`
}

// Show is the overview: how many learners there are, completion per mission, and recent activity.
func Show(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	users, err := db.Table("users").Count(r)
	if err != nil {
		return web.Fail(err)
	}
	missions, err := db.Table("runs").
		Select("mission_id").
		SelectRaw("count(*) as completed, avg(best)::float8 as average").
		Where("best", ">=", 0).
		GroupBy("mission_id").
		OrderBy("mission_id").
		Get[missionStat](r)
	if err != nil {
		return web.Fail(err)
	}
	for i := range missions {
		missions[i].Title = titleOf(c, missions[i].MissionID)
	}
	recent, err := db.Table("runs").
		Join("users", "users.id", "=", "runs.user_id").
		Select("users.email", "runs.mission_id", "runs.phase", "runs.best", "runs.updated_at").
		Latest("runs.updated_at").
		Limit(20).
		Get[activity](r)
	if err != nil {
		return web.Fail(err)
	}
	for i := range recent {
		recent[i].Mission = titleOf(c, recent[i].MissionID)
	}
	return inertia.Render("Admin/Overview", inertia.Props{
		"users":         users,
		"totalMissions": len(c.Missions),
		"missions":      missions,
		"recent":        recent,
	})
}

func titleOf(c *course.Course, id string) string {
	if m, ok := c.Missions[id]; ok {
		return m.Title
	}
	return id
}
