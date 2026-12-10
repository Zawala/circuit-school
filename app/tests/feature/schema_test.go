package feature_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/course"
	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestRunsKeepTheirMissionSnapshot(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	user := client.Create(factories.User)

	question := course.Question{
		ID: "ai-moe-0-q1", Prompt: "How is the work assigned?", Example: "A triage nurse.",
		Options: []course.Option{{Label: "Per token", Feedback: "Right."}, {Label: "Per sentence", Feedback: "No."}},
	}
	track := models.Track{ID: "ai", Name: "AI Engineering", Description: "Models in production.",
		Topics: db.JSON[[]course.Topic]{V: []course.Topic{{ID: "moe", Label: "Mixture of experts"}}}}
	mustCreate(t, ctx, &track)
	mission := models.Mission{ID: "ai-moe-0", TrackID: "ai", Topic: "moe", Title: "Meet the experts", Brief: "Experts.",
		Readings: db.JSON[[][]string]{V: [][]string{}}, Questions: db.JSON[[]course.Question]{V: []course.Question{question}}}
	mustCreate(t, ctx, &mission)

	run := models.Run{UserID: user.ID, MissionID: mission.ID, Attempt: "a1", Phase: "brief",
		Info:   db.JSON[course.Summary]{V: course.Summary{ID: mission.ID, Title: mission.Title, Count: 1}},
		Steps:  db.JSON[[]course.Step]{V: []course.Step{{Question: question, Order: []int{1, 0}, Selected: -1}}},
		Missed: db.JSON[map[string]bool]{V: map[string]bool{}}}
	mustCreate(t, ctx, &run)

	stored, err := model.Find[models.Run](ctx, run.ID)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(run.Steps.V, stored.Steps.V); diff != "" {
		t.Errorf("steps changed in storage (-want +got):\n%s", diff)
	}
	if stored.Best != -1 || stored.Index != 0 {
		t.Errorf("defaults: best=%d index=%d, want -1 and 0", stored.Best, stored.Index)
	}

	encoded, err := json.Marshal(stored)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(encoded), `"feedback"`) || strings.Contains(string(encoded), "Right.") {
		t.Errorf("a serialized run must not reveal option feedback: %s", encoded)
	}
}

func TestALearnerHasOneRunPerMission(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	user := client.Create(factories.User)

	newRun := func() *models.Run {
		return &models.Run{UserID: user.ID, MissionID: "systems-mmo-0", Attempt: "a", Phase: "brief",
			Steps: db.JSON[[]course.Step]{V: []course.Step{}}, Missed: db.JSON[map[string]bool]{V: map[string]bool{}}}
	}
	mustCreate(t, ctx, newRun())

	err := db.Transaction(ctx, func(ctx context.Context) error { return model.Create(ctx, newRun()) })
	if !db.IsUniqueViolation(err) {
		t.Fatalf("second run for the same mission: got %v, want a unique violation", err)
	}
}

func mustCreate[T any](t *testing.T, ctx context.Context, m *T) {
	t.Helper()
	if err := model.Create(ctx, m); err != nil {
		t.Fatal(err)
	}
}
