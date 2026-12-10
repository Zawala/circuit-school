package routes

import (
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/accounts"
	"app/course"
	"app/handlers/admin"
	"app/handlers/admin/curriculum"
	"app/handlers/admin/curriculumexample"
	"app/handlers/admin/curriculumexport"
	"app/handlers/admin/learners"
	"app/handlers/home"
	"app/handlers/missionactions"
	"app/handlers/missions"
	"app/handlers/progress"
	"app/handlers/progressimports"
	"app/handlers/sessions"
	"app/handlers/sociallogin"
)

func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", home.Show).Name("home")

	route.Middleware(auth.RedirectIfAuthenticated{}).Group(func(route *routing.Router) {
		// Google is the only way in, so the login page goes straight to it.
		route.Get("/login", sociallogin.Redirect).Name("login")
		route.Get("/auth/google/redirect", sociallogin.Redirect)
		route.Get("/auth/google/callback", sociallogin.Callback)
	})

	route.Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
		route.Post("/logout", sessions.Destroy).Name("logout")

		route.Get("/missions/{mission}", missions.Show).Name("missions.show")
		route.Post("/missions/{mission}/action", missionactions.Store).Limits(web.Limits{Body: 16 << 10})

		route.Get("/progress", progress.Show).Name("progress")
		route.Post("/progress/import", progressimports.Store).Limits(web.Limits{Body: 1 << 20})

		route.Middleware(accounts.Admin{}).Prefix("/admin").Group(func(route *routing.Router) {
			route.Get("", admin.Show).Name("admin")
			route.Get("/learners", learners.Index).Name("admin.learners")
			route.Get("/learners/{learner}", learners.Show).Name("admin.learner")
			route.Get("/curriculum", curriculum.Show).Name("admin.curriculum")
			// The JSON text travels as one escaped string, so allow room for escaping on top of the file limit.
			route.Post("/curriculum", curriculum.Store).Limits(web.Limits{Body: 3 * course.MaxUploadBytes})
			route.Get("/curriculum/export", curriculumexport.Show)
			route.Get("/curriculum/example", curriculumexample.Show)
		})
	})

	route.Fallback(func(*web.Request) *web.Response {
		return web.Abort(http.StatusNotFound)
	})
}
