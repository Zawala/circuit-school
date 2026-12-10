package home

import (
	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/learning"
	"app/models"
	"app/services"
)

// Show is mission control: the tracks and the mission library, with the learner's scores when signed in.
func Show(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	progress := []learning.Progress{}
	if user := models.CurrentUser(r); user != nil {
		if progress, err = learning.ProgressOf(r, user.ID); err != nil {
			return web.Fail(err)
		}
	}
	return inertia.Render("Home", inertia.Props{"catalog": c.Catalog, "progress": progress})
}
