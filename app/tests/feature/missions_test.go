package feature_test

import (
	"slices"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	"app/course"
	"app/database/factories"
	"app/models"
	"app/tests"
)

const missionID = "systems-latency-0"

// play is a signed-in learner driving one mission through its pages.
type play struct {
	t      *testing.T
	client *laraveltest.Client
	user   models.User
}

func newPlay(t *testing.T) *play {
	client := tests.New(t)
	user := client.Create(factories.User)
	return &play{t: t, client: client.ActingAs(&user), user: user}
}

// runView is the run as the Mission page receives it.
type runView struct {
	Phase string `json:"phase"`
	Score int    `json:"score"`
	Best  int    `json:"best"`
}

func (p *play) view() runView {
	p.t.Helper()
	return p.client.Get("/missions/" + missionID).AssertOK().AssertInertia("Mission").Prop[runView]("run")
}

func (p *play) stored() models.Run {
	p.t.Helper()
	row, err := model.Query[models.Run]().WhereEq("user_id", p.user.ID).WhereEq("mission_id", missionID).First(p.client.Context())
	if err != nil {
		p.t.Fatal(err)
	}
	return row
}

func (p *play) act(cmd map[string]any) *webtest.Response {
	p.t.Helper()
	return p.client.PostJSON("/missions/"+missionID+"/action", cmd)
}

func (p *play) step(kind string, extra map[string]any) *webtest.Response {
	p.t.Helper()
	row := p.stored()
	cmd := map[string]any{"kind": kind, "attempt": row.Attempt, "revision": row.Revision}
	for k, v := range extra {
		cmd[k] = v
	}
	return p.act(cmd).AssertRedirect("/missions/" + missionID)
}

// choice returns the shuffled position of the correct (or, with wrong, an incorrect) option of the current step.
func (p *play) choice(wrong bool) (string, int) {
	row := p.stored()
	step := row.Steps.V[row.Index]
	correct := slices.Index(step.Order, 0)
	if wrong {
		return step.Question.ID, (correct + 1) % len(step.Order)
	}
	return step.Question.ID, correct
}

func TestGuestsBrowseTheLibraryButSignInToPlay(t *testing.T) {
	client := tests.New(t)

	client.Get("/").AssertOK().AssertInertia("Home").AssertProp("progress", []any{})
	if n := len(client.Get("/").Prop[course.Catalog]("catalog").Missions); n != 72 {
		t.Errorf("the library lists %d missions, want 72", n)
	}
	client.Get("/missions/" + missionID).AssertRedirect("/login")
	client.Get("/progress").AssertRedirect("/login")
}

func TestPlayingAMissionNeverRevealsAnswersEarly(t *testing.T) {
	p := newPlay(t)

	p.client.Get("/missions/"+missionID).AssertOK().AssertProp("run.phase", "brief").AssertPropMissing("run.question")
	p.step("next", nil)
	p.client.Get("/missions/"+missionID).
		AssertProp("run.phase", "question").
		AssertPropMissing("run.question.correct").
		AssertPropMissing("run.question.feedback").
		AssertPropMissing("run.question.example")

	count := len(p.stored().Steps.V)
	for i := range count {
		question, choice := p.choice(i == 0) // miss the first question, get the rest right
		p.step("answer", map[string]any{"question": question, "choice": choice})
		p.client.Get("/missions/"+missionID).AssertProp("run.phase", "feedback").AssertProp("run.question.selected", choice)
		p.step("next", nil)
	}

	run := p.view()
	if run.Phase != course.PhaseResult || run.Score != count-1 || run.Best != count-1 {
		t.Fatalf("result: phase %s, score %d, best %d; want result, %d, %d", run.Phase, run.Score, run.Best, count-1, count-1)
	}
	if len(p.stored().Missed.V) != 1 {
		t.Errorf("missed questions: %v, want the first one", p.stored().Missed.V)
	}
	p.client.Get("/progress").AssertOK().AssertInertia("Progress").AssertProp("progress.0.best", count-1)

	p.step("replay", nil)
	replayed := p.stored()
	if replayed.Phase != course.PhaseBrief || replayed.Best != count-1 || len(replayed.Missed.V) != 1 {
		t.Errorf("a replay starts over and keeps the best score and missed questions: %+v", replayed.State())
	}
}

func TestAStaleTabCannotActTwice(t *testing.T) {
	p := newPlay(t)
	p.view()
	row := p.stored()
	stale := map[string]any{"kind": "next", "attempt": row.Attempt, "revision": row.Revision}

	p.act(stale).AssertRedirect("/missions/" + missionID).AssertFlashMissing("notice")
	p.act(stale).AssertRedirect("/missions/"+missionID).
		AssertFlash("notice", "This mission moved on in another tab or window, so here is its latest step.")
	if got := p.stored().Revision; got != row.Revision+1 {
		t.Errorf("revision %d, want %d: the stale action must change nothing", got, row.Revision+1)
	}
}

func TestAnActionThatDoesNotFitTheStepChangesNothing(t *testing.T) {
	p := newPlay(t)
	p.view()
	question, choice := p.choice(false)

	p.step("answer", map[string]any{"question": question, "choice": choice}). // still on the briefing
											AssertFlash("notice", "That action doesn't match this step of the mission, so nothing was changed.")
	if row := p.stored(); row.Phase != course.PhaseBrief || row.Score != 0 || row.Revision != 0 {
		t.Errorf("run changed: %+v", row.State())
	}
}

func TestAnUnknownMissionIsNotFound(t *testing.T) {
	p := newPlay(t)

	p.client.Get("/missions/nope").AssertNotFound()
	p.client.PostJSON("/missions/nope/action", map[string]any{"kind": "next"}).AssertNotFound()
}

func TestAMissedQuestionCanBeReviewed(t *testing.T) {
	p := newPlay(t)
	p.view()
	p.step("next", nil)
	question, wrong := p.choice(true)
	p.step("answer", map[string]any{"question": question, "choice": wrong})

	review := "/missions/" + missionID + "?review=" + question
	p.client.Get(review).AssertOK().AssertProp("review.id", question).AssertPropMissing("review.correct")
	p.client.Get("/missions/"+missionID+"?review=not-missed").AssertProp("review", nil)

	_, right := p.choice(false)
	row := p.stored()
	p.act(map[string]any{"kind": "checkReview", "attempt": row.Attempt, "revision": row.Revision, "question": question, "choice": right}).
		AssertRedirect(review).
		AssertFlash("review.correct", right).
		AssertProp("review", nil) // answered correctly, so no longer on the missed list
	if p.stored().Missed.V[question] {
		t.Error("answering a review correctly must clear it from the missed list")
	}
}

func TestABrowserSaveIsImportedOnce(t *testing.T) {
	p := newPlay(t)
	save := map[string]any{
		"systems": map[string]any{"best": map[string]int{missionID: 2, "no-such-mission": 3}, "missed": []string{}},
		"ai":      map[string]any{"best": map[string]int{}, "missed": []string{}},
	}

	p.client.WithHeader("Referer", "/progress").PostJSON("/progress/import", save).
		AssertRedirect("/progress").
		AssertFlash("notice", "Imported your progress on 1 mission.").
		AssertProp("progress.0.mission", missionID).
		AssertProp("progress.0.best", 2).
		AssertProp("progress.0.imported", true)

	p.client.WithHeader("Referer", "/progress").PostJSON("/progress/import", save).
		AssertFlash("notice", "This account already has progress, so the browser save was not imported.")
}
