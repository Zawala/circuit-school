// Package curriculum lets administrators validate and apply curriculum uploads.
package curriculum

import (
	"errors"
	"fmt"

	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/course"
	live "app/curriculum"
	"app/models"
	"app/services"
)

// Show is the upload form and the upload history.
func Show(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	history, err := model.Query[models.CurriculumUpload]().Latest("created_at").OrderByDesc("id").Limit(20).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	return inertia.Render("Admin/Curriculum", inertia.Props{"version": c.Version, "modes": c.Modes, "history": history})
}

// uploadForm is a curriculum upload. Apply is false to only validate it. Base is the curriculum version
// the upload was validated against, so an upload checked before someone else's change can't be applied.
type uploadForm struct {
	JSON  string `json:"json"`
	Apply bool   `json:"apply"`
	Base  string `json:"base"`
}

// Outcome is what the page shows after a validation or an upload, delivered as flash data.
type Outcome struct {
	Applied bool         `json:"applied"`
	Plan    *course.Plan `json:"plan,omitempty"`
	Errors  []string     `json:"errors"`
}

func outcome(r *web.Request, o Outcome) *web.Response {
	if o.Errors == nil {
		o.Errors = []string{}
	}
	inertia.Flash(r, "upload", o)
	return web.Redirect("/admin/curriculum")
}

// Store validates an uploaded curriculum or, once validated, applies it. Nothing is ever deleted.
func Store(r *web.Request) *web.Response {
	form, err := r.JSON[uploadForm]()
	if err != nil {
		return web.Fail(err)
	}
	data := []byte(form.JSON)
	if len(data) > course.MaxUploadBytes {
		return outcome(r, Outcome{Errors: []string{fmt.Sprintf("The upload is larger than %d MB.", course.MaxUploadBytes>>20)}})
	}
	up, err := course.ParseUpload(data)
	if err != nil {
		return outcome(r, Outcome{Errors: []string{err.Error()}})
	}
	store := services.From(r).Curriculum
	c, err := store.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	plan := course.PlanUpload(c, up)
	if len(plan.Errors) > 0 {
		return outcome(r, Outcome{Plan: &plan, Errors: plan.Errors})
	}
	if !form.Apply {
		plan.Version = c.Version
		return outcome(r, Outcome{Plan: &plan})
	}
	if len(plan.NewTracks) == 0 && len(plan.NewMissions) == 0 {
		return outcome(r, Outcome{Plan: &plan, Errors: []string{"The upload contains no new or changed tracks or missions."}})
	}
	version, err := store.Apply(r, form.Base, plan, models.CurrentUser(r), live.Digest(data))
	if errors.Is(err, live.ErrStale) {
		return outcome(r, Outcome{Errors: []string{"The curriculum changed after this upload was validated. Validate it again."}})
	}
	if err != nil {
		return web.Fail(err)
	}
	plan.Version = version
	return outcome(r, Outcome{Applied: true, Plan: &plan})
}
