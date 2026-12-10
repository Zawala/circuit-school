package feature_test

import (
	"errors"
	"testing"
	"time"

	"go.laravel.com/auth/social"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/course"
	"app/database/factories"
	"app/models"
	"app/mongoimport"
	"app/services"
	"app/tests"
)

var (
	joined  = time.Date(2025, 9, 1, 8, 0, 0, 0, time.UTC)
	played  = time.Date(2026, 3, 2, 9, 30, 0, 0, time.UTC)
	applied = time.Date(2026, 1, 5, 10, 0, 0, 0, time.UTC)
)

func oldDump() mongoimport.Dump {
	mission := course.MissionDoc{ID: "sec-0", Track: "security", Topic: "authn", Title: "Sessions", Brief: "Remember who signed in.",
		Questions: []course.Question{{ID: "q1", Prompt: "Where should a session id live?", Example: "A coat check ticket.",
			Options: []course.Option{{Label: "An HttpOnly cookie", Feedback: "Scripts can't read it."}, {Label: "localStorage", Feedback: "Any script can."}}}}}
	state := course.NewRun(course.Mission{Summary: course.Summary{ID: "sec-0", Title: "Sessions", Track: "security", Count: 1}, Questions: mission.Questions})
	state.Best, state.Phase, state.Missed = 1, course.PhaseResult, map[string]bool{"q1": true}
	older := state
	older.Best = 0

	return mongoimport.Dump{
		Users: []mongoimport.User{
			{ID: "google:111", Email: "Boss@Example.com", Name: "Boss", Role: "admin", Created: joined},
			{ID: "google:222", Email: "ada@example.com", Name: "Ada", Role: "learner", Created: joined},
			{ID: "local:333", Email: "x@example.com"},
			{ID: "google:444", Email: "ADA@example.com", Name: "Ada again"},
		},
		Runs: []mongoimport.Run{
			{User: "google:222", State: older, Updated: played.Add(-time.Hour)},
			{User: "google:222", State: state, Updated: played},
			{User: "local:333", State: state, Updated: played},
		},
		Curriculum: &mongoimport.Curriculum{Version: "OLDVERSION", Modes: []string{"Foundations"},
			Tracks:   []course.Track{{ID: "security", Name: "Security", Description: "Keep systems safe.", Topics: []course.Topic{{ID: "authn", Label: "Authentication"}}}},
			Missions: []course.MissionDoc{mission}},
		Uploads: []mongoimport.Upload{{At: applied, By: "boss@example.com", SHA256: "abc", Version: "OLDVERSION",
			Changes: map[string]course.ChangeCount{"missions": {Added: 1}}}},
	}
}

func TestMongoDataIsImported(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()

	report, err := mongoimport.Load(ctx, oldDump())
	if err != nil {
		t.Fatal(err)
	}
	if report.Users != 2 || report.Runs != 1 || report.Missions != 1 || report.Uploads != 1 || len(report.Skipped) != 4 {
		t.Fatalf("report: %+v", report)
	}

	client.AssertDatabaseHas("users", db.Values{"email": "boss@example.com", "role": "admin", "provider": "google", "provider_id": "111"})
	client.AssertDatabaseHas("users", db.Values{"email": "ada@example.com", "role": "learner", "provider_id": "222"})
	client.AssertDatabaseMissing("users", db.Values{"provider_id": "444"})

	ada, err := model.Query[models.User]().WhereEq("email", "ada@example.com").First(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !ada.CreatedAt.Equal(joined) {
		t.Errorf("created_at %v, want the original %v", ada.CreatedAt, joined)
	}
	run, err := model.Query[models.Run]().WhereEq("user_id", ada.ID).First(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if run.Best != 1 || !run.UpdatedAt.Equal(played) || !run.Missed.V["q1"] {
		t.Errorf("the newest run must arrive intact: best %d, updated %v, missed %v", run.Best, run.UpdatedAt, run.Missed.V)
	}
	client.AssertDatabaseHas("curriculum_uploads", db.Values{"version": "OLDVERSION", "by_email": "boss@example.com"})
	client.AssertDatabaseCount("curriculum_uploads", 1)

	store := services.From(ctx).Curriculum
	if err := store.Sync(ctx); err != nil {
		t.Fatal(err)
	}
	c, err := store.Current(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if c.Version != "OLDVERSION" || len(c.Missions) != 1 || c.Missions["sec-0"].Title != "Sessions" {
		t.Errorf("curriculum after import: version %q, %d missions", c.Version, len(c.Missions))
	}
}

func TestAnImportedLearnerSignsInToTheirProgress(t *testing.T) {
	client := tests.New(t)
	if _, err := mongoimport.Load(client.Context(), oldDump()); err != nil {
		t.Fatal(err)
	}

	google := client.FakeSocial(social.Google, &social.Profile{ID: "111", Name: "Boss", Email: "boss@example.com", EmailVerified: true})
	google.Get("/auth/google/callback").AssertAuthenticated()
	client.Get("/admin").AssertOK()

	client.Post("/logout", nil)
	ada := client.FakeSocial(social.Google, &social.Profile{ID: "222", Name: "Ada", Email: "ada@example.com", EmailVerified: true})
	ada.Get("/auth/google/callback").AssertAuthenticated()
	client.Get("/progress").AssertOK().AssertProp("progress.0.mission", "sec-0").AssertProp("progress.0.best", 1)
	client.AssertDatabaseCount("users", 2)
}

func TestTheImportRefusesADatabaseWithLearners(t *testing.T) {
	client := tests.New(t)
	client.Create(factories.User)

	_, err := mongoimport.Load(client.Context(), oldDump())
	if !errors.Is(err, mongoimport.ErrNotEmpty) {
		t.Fatalf("got %v, want ErrNotEmpty", err)
	}
	client.AssertDatabaseCount("users", 1)
	client.AssertDatabaseCount("runs", 0)
}

func TestTheImportCommandNeedsAConnectionString(t *testing.T) {
	client := tests.New(t)

	client.Command("mongo:import").AssertFailed().AssertErrorOutputContains("pass --uri")
}
