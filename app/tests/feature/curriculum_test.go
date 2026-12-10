package feature_test

import (
	"errors"
	"testing"

	"github.com/google/go-cmp/cmp"
	"go.laravel.com/model"

	"app/course"
	"app/curriculum"
	"app/database/factories"
	"app/models"
	"app/services"
	"app/tests"
)

func TestTheBundledCurriculumIsSeededOnce(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	store := services.From(ctx).Curriculum

	c, err := store.Current(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if c.Version == "" || len(c.Missions) != 72 || len(c.Tracks) != 2 {
		t.Fatalf("seeded course: version %q, %d missions, %d tracks", c.Version, len(c.Missions), len(c.Tracks))
	}
	for _, id := range []string{"ai-moe-0", "systems-mmo2-2", "systems-latency-0"} {
		if _, ok := c.Missions[id]; !ok {
			t.Errorf("mission %s missing from the seed", id)
		}
	}
	if c.Tracks[0].ID != "systems" {
		t.Errorf("tracks must keep their order, got %s first", c.Tracks[0].ID)
	}

	if err := store.Sync(ctx); err != nil {
		t.Fatal(err)
	}
	again, _ := store.Current(ctx)
	if again.Version != c.Version {
		t.Fatal("syncing an unchanged curriculum must not reseed or bump the version")
	}
	uploads, err := model.Query[models.CurriculumUpload]().Get(ctx)
	if err != nil || len(uploads) != 1 || uploads[0].ByEmail != "seed" {
		t.Fatalf("expected one seed upload record, got %+v (%v)", uploads, err)
	}
}

func TestAnUploadIsAppliedAndRecorded(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	store := services.From(ctx).Curriculum
	admin := client.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })

	before, err := store.Current(ctx)
	if err != nil {
		t.Fatal(err)
	}
	up, err := course.ParseUpload(course.ExampleUpload)
	if err != nil {
		t.Fatal(err)
	}
	plan := course.PlanUpload(before, up)
	version, err := store.Apply(ctx, before.Version, plan, &admin, curriculum.Digest(course.ExampleUpload))
	if err != nil {
		t.Fatal(err)
	}

	after, _ := store.Current(ctx)
	if after.Version != version || version == before.Version {
		t.Fatalf("version: before %q, applied %q, now %q", before.Version, version, after.Version)
	}
	if len(after.Missions) != len(before.Missions)+2 {
		t.Fatalf("expected the example's 2 missions to be added: %d -> %d", len(before.Missions), len(after.Missions))
	}
	if _, ok := after.Missions["security-authn-0"]; !ok {
		t.Fatal("the example mission is not in the reloaded course")
	}

	upload, err := model.Query[models.CurriculumUpload]().WhereEq("version", version).First(ctx)
	if err != nil || upload.UserID == nil || *upload.UserID != admin.ID || upload.Changes.V["missions"].Added != 2 {
		t.Fatalf("upload record: %+v (%v)", upload, err)
	}

	if _, err := store.Apply(ctx, before.Version, plan, &admin, "sha"); !errors.Is(err, curriculum.ErrStale) {
		t.Fatalf("a plan validated against an older version must be refused, got %v", err)
	}
}

func TestARunSurvivesStorage(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	user := client.Create(factories.User)
	c, err := services.From(ctx).Curriculum.Current(ctx)
	if err != nil {
		t.Fatal(err)
	}

	state := course.NewRun(c.Missions["ai-moe-1"])
	choice := 0
	if _, err := state.Apply(course.Command{Kind: "next"}, c.Missions["ai-moe-1"]); err != nil {
		t.Fatal(err)
	}
	if _, err := state.Apply(course.Command{Kind: "answer", Question: "ai-moe-1-q1", Choice: &choice}, c.Missions["ai-moe-1"]); err != nil {
		t.Fatal(err)
	}
	row := models.Run{UserID: user.ID}
	row.SetState(state)
	mustCreate(t, ctx, &row)

	stored, err := model.Find[models.Run](ctx, row.ID)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(state, stored.State()); diff != "" {
		t.Fatalf("run changed in storage (-want +got):\n%s", diff)
	}
}
