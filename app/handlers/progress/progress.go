package progress

import (
	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/learning"
	"app/models"
	"app/services"
)

func Show(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	progress, err := learning.ProgressOf(r, models.CurrentUser(r).ID)
	if err != nil {
		return web.Fail(err)
	}
	return inertia.Render("Progress", inertia.Props{"catalog": c.Catalog, "progress": progress})
}
