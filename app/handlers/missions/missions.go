// Package missions plays a mission. Grading happens on the server, and a question's answer and feedback
// only reach the page after the learner has chosen.
package missions

import (
	"errors"
	"net/http"
	"net/url"

	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/course"
	"app/learning"
	"app/models"
	"app/services"
)

// Path is a mission page, optionally reviewing one missed question.
func Path(id, review string) string {
	p := "/missions/" + url.PathEscape(id)
	if review != "" {
		p += "?review=" + url.QueryEscape(review)
	}
	return p
}

func Show(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	user := models.CurrentUser(r)
	row, err := learning.Open(r, user.ID, c, r.PathValue("mission"))
	if errors.Is(err, learning.ErrUnknownMission) {
		return web.Abort(http.StatusNotFound)
	}
	if err != nil {
		return web.Fail(err)
	}
	state := row.State()
	var review any // null unless a missed question is being reviewed
	if q := r.URL.Query().Get("review"); q != "" {
		// "review" never changes the run; it only returns the unanswered question if it was missed.
		if view, err := state.Apply(course.Command{Kind: "review", Question: q}, course.Mission{}); err == nil {
			review = view
		}
	}
	progress, err := learning.ProgressOf(r, user.ID)
	if err != nil {
		return web.Fail(err)
	}
	return inertia.Render("Mission", inertia.Props{
		"run":      state.View(),
		"review":   review,
		"catalog":  c.Catalog,
		"progress": progress,
	})
}
