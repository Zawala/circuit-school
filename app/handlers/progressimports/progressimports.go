// Package progressimports brings over the progress the standalone edition saved in the browser.
package progressimports

import (
	"errors"
	"fmt"

	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/course"
	"app/learning"
	"app/models"
	"app/services"
)

// Store imports a browser save once, into an account that has no progress yet.
func Store(r *web.Request) *web.Response {
	save, err := r.JSON[course.LegacySave]()
	if err != nil {
		return web.Fail(err)
	}
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	n, err := learning.Import(r, models.CurrentUser(r).ID, c, save)
	switch {
	case errors.Is(err, learning.ErrHasProgress):
		inertia.Flash(r, "notice", "This account already has progress, so the browser save was not imported.")
	case err != nil:
		return web.Fail(err)
	case n == 1:
		inertia.Flash(r, "notice", "Imported your progress on 1 mission.")
	default:
		inertia.Flash(r, "notice", fmt.Sprintf("Imported your progress on %d missions.", n))
	}
	inertia.Flash(r, "imported", true)
	return web.Back()
}
