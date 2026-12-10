// Package missionactions takes a learner's steps through a mission.
package missionactions

import (
	"errors"

	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/course"
	"app/handlers/missions"
	"app/learning"
	"app/models"
	"app/services"
)

// Store applies one step (next, answer, replay or checkReview) and returns to the mission.
func Store(r *web.Request) *web.Response {
	cmd, err := r.JSON[course.Command]()
	if err != nil {
		return web.Fail(err)
	}
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	id := r.PathValue("mission")
	if cmd.Kind == "review" {
		return web.Redirect(missions.Path(id, cmd.Question))
	}
	_, review, err := learning.Act(r, models.CurrentUser(r).ID, c, id, cmd)
	switch {
	case errors.Is(err, learning.ErrMoved):
		inertia.Flash(r, "notice", "This mission moved on in another tab or window, so here is its latest step.")
		return web.Redirect(missions.Path(id, ""))
	case errors.Is(err, course.ErrInvalidAction):
		inertia.Flash(r, "notice", "That action doesn't match this step of the mission, so nothing was changed.")
		return web.Redirect(missions.Path(id, ""))
	case err != nil:
		return web.Fail(err)
	}
	if cmd.Kind == "checkReview" {
		inertia.Flash(r, "review", review)
		return web.Redirect(missions.Path(id, cmd.Question))
	}
	return web.Redirect(missions.Path(id, ""))
}
