// Package admin serves the administrator pages. The overview is filled in with learner statistics later.
package admin

import (
	"go.laravel.com/inertia"
	"go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
	return inertia.Render("Admin/Overview")
}
