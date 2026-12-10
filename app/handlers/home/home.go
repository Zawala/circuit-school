package home

import (
	"go.laravel.com/config"
	"go.laravel.com/inertia"
	"go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
	return inertia.Render("Home", inertia.Props{"name": config.From(r).App.Name})
}
