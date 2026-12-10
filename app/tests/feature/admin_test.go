package feature_test

import (
	"encoding/json"
	"strconv"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/course"
	"app/database/factories"
	"app/models"
	"app/services"
	"app/tests"
)

func asAdmin(t *testing.T) (*laraveltest.Client, models.User) {
	client := tests.New(t)
	admin := client.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin; u.Email = "boss@example.com" })
	return client.ActingAs(&admin), admin
}

const upload = `{"tracks":[{"id":"security","name":"Security","description":"Keeping systems safe.","accent":"#f2b84b",
"topics":[{"id":"authn","label":"Authentication"}]}],
"missions":[{"track":"security","topic":"authn","mode":0,"title":"Sessions","brief":"Pick how a web app remembers who signed in.",
"questions":[{"prompt":"Where should a session id live?","example":"Like a coat check ticket.",
"options":[{"label":"An HttpOnly cookie","feedback":"Scripts can't read it."},{"label":"localStorage","feedback":"Any script can read it."}]}]}]}`

func TestTheOverviewAndLearnerPages(t *testing.T) {
	client, _ := asAdmin(t)
	learner := client.Create(factories.User, func(u *models.User) { u.Name = "Grace Hopper"; u.Email = "grace@example.com" })
	client.Create(factories.User, func(u *models.User) { u.Email = "someone@example.com" })
	client.ActingAs(&learner).Get("/missions/" + missionID).AssertOK()

	client.ActingAs(&learner).Get("/admin").AssertForbidden()

	client.Get("/admin").AssertOK().AssertInertia("Admin/Overview").
		AssertProp("users", 3).
		AssertProp("recent.0.email", "grace@example.com").
		AssertProp("recent.0.phase", "brief")

	client.Get("/admin/learners?q=GRACE").AssertOK().AssertInertia("Admin/Learners").
		AssertProp("learners.total", 1).
		AssertProp("learners.data.0.name", "Grace Hopper").
		AssertProp("learners.data.0.started", 1)
	client.Get("/admin/learners?q=%25").AssertProp("learners.total", 0)

	client.Get("/admin/learners/"+itoa(learner.ID)).AssertOK().AssertInertia("Admin/Learner").
		AssertProp("learner.email", "grace@example.com").
		AssertProp("runs.0.mission", missionID)
	client.Get("/admin/learners/999999").AssertNotFound()
}

func TestValidatingAnUploadChangesNothingAndApplyingItPublishesIt(t *testing.T) {
	client, _ := asAdmin(t)
	before := client.Get("/admin/curriculum").AssertOK().AssertInertia("Admin/Curriculum").Prop[string]("version")

	checked := client.PostJSON("/admin/curriculum", map[string]any{"json": upload}).
		AssertRedirect("/admin/curriculum").
		AssertFlash("upload.applied", false).
		AssertFlash("upload.plan.tracks.added", []string{"security"}).
		AssertProp("version", before).
		Flash[course.Plan]("upload.plan")
	if checked.Version != before {
		t.Fatalf("validation reports version %q, want %q", checked.Version, before)
	}

	client.PostJSON("/admin/curriculum", map[string]any{"json": upload, "apply": true, "base": before}).
		AssertRedirect("/admin/curriculum").
		AssertFlash("upload.applied", true).
		AssertProp("history.0.by", "boss@example.com")

	c, err := services.From(client.Context()).Curriculum.Current(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	if c.Version == before || len(c.Missions) != 73 {
		t.Fatalf("after apply: version %q (was %q), %d missions", c.Version, before, len(c.Missions))
	}

	// The same upload checked against the old version is refused.
	client.PostJSON("/admin/curriculum", map[string]any{"json": upload, "apply": true, "base": before}).
		AssertFlash("upload.errors.0", "The curriculum changed after this upload was validated. Validate it again.")
}

func TestARejectedUploadListsItsProblems(t *testing.T) {
	client, _ := asAdmin(t)

	errs := client.PostJSON("/admin/curriculum", map[string]any{"json": `{"missions":[{"track":"nowhere"}]}`}).Flash[[]string]("upload.errors")
	if len(errs) == 0 {
		t.Fatal("an invalid upload must list its errors")
	}
	if n, err := model.Query[models.CurriculumUpload]().Count(client.Context()); err != nil || n != 1 {
		t.Errorf("uploads recorded: %d (%v), want only the seed", n, err)
	}
}

func TestTheCurriculumCanBeDownloaded(t *testing.T) {
	client, _ := asAdmin(t)

	res := client.Get("/admin/curriculum/export").AssertOK().AssertHeaderContains("Content-Disposition", "circuit-school-curriculum.json")
	var exported struct {
		Missions []course.MissionDoc `json:"missions"`
	}
	if err := json.Unmarshal([]byte(res.Body), &exported); err != nil || len(exported.Missions) != 72 {
		t.Fatalf("export: %d missions (%v)", len(exported.Missions), err)
	}
	client.Get("/admin/curriculum/example").AssertOK().AssertHeaderContains("Content-Disposition", "circuit-school-example.json")
}

func TestLearnersCannotUploadCurriculum(t *testing.T) {
	client := tests.New(t)
	learner := client.Create(factories.User)

	client.ActingAs(&learner).PostJSON("/admin/curriculum", map[string]any{"json": upload}).AssertForbidden()
	client.ActingAs(&learner).Get("/admin/curriculum/export").AssertForbidden()
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }
