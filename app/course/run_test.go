package course

import "testing"

func TestMissionLifecycle(t *testing.T) {
	m := Mission{Summary: Summary{ID: "latency", Count: 1}, Questions: []Question{{ID: "q", Options: []Option{{Label: "right"}, {Label: "wrong"}}}}}
	r := NewRun(m)
	if _, err := r.Apply(Command{Kind: "next"}, m); err != nil {
		t.Fatal(err)
	}
	step := r.Steps[0]
	right := 0
	if step.Order[0] != 0 {
		right = 1
	}
	wrong := 1 - right
	if _, ok := step.View(-1)["correct"]; ok {
		t.Fatal("unanswered question exposes answer key")
	}
	answer := Command{Kind: "answer", Question: "q", Choice: &wrong}
	if _, err := r.Apply(answer, m); err != nil {
		t.Fatal(err)
	}
	if r.Best != 0 || !r.Missed["q"] || r.Phase != "feedback" {
		t.Fatalf("wrong answer was not recorded: %+v", r)
	}
	if _, err := r.Apply(answer, m); err == nil {
		t.Fatal("duplicate answer accepted")
	}
	if review, err := r.Apply(Command{Kind: "checkReview", Question: "q", Choice: &right}, m); err != nil || r.Missed["q"] || review["correct"] != right {
		t.Fatalf("review failed: %v", err)
	}
	if _, err := r.Apply(Command{Kind: "next"}, m); err != nil || r.Phase != "result" {
		t.Fatal("missing result")
	}
	old := r.Attempt
	if _, err := r.Apply(Command{Kind: "replay"}, m); err != nil || old == r.Attempt || r.Best != 0 || r.Phase != "brief" {
		t.Fatal("replay lost progress")
	}
}

func twoMissions() map[string]Mission {
	q := func(id string) Question {
		return Question{ID: id, Options: []Option{{Label: "right"}, {Label: "wrong"}, {Label: "other"}}}
	}
	return map[string]Mission{
		"a": {Summary: Summary{ID: "a", Count: 2}, Questions: []Question{q("a-q1"), q("a-q2")}},
		"b": {Summary: Summary{ID: "b", Count: 1}, Questions: []Question{q("b-q1")}},
	}
}

func TestEmptyMissionIsRejectedNotPanicking(t *testing.T) {
	r := Run{Phase: "brief"}
	if _, err := r.Apply(Command{Kind: "next"}, Mission{}); err == nil {
		t.Fatal("empty mission accepted an action")
	}
	if r.View()["mission"] == nil {
		t.Fatal("view of empty run failed")
	}
}

func TestReviewRequiresAMissedQuestion(t *testing.T) {
	m := twoMissions()["a"]
	r := NewRun(m)
	if _, err := r.Apply(Command{Kind: "review", Question: "a-q1"}, m); err == nil {
		t.Fatal("review of a question that was never missed was allowed")
	}
}

func TestReplayKeepsMissedQuestions(t *testing.T) {
	m := twoMissions()["a"]
	r := NewRun(m)
	r.Phase, r.Best = "result", 1
	r.Missed["a-q2"] = true
	if _, err := r.Apply(Command{Kind: "replay"}, m); err != nil {
		t.Fatal(err)
	}
	if !r.Missed["a-q2"] || r.Best != 1 {
		t.Fatalf("replay dropped progress: %+v", r)
	}
}

func TestAnswerOutOfRangeRejected(t *testing.T) {
	m := twoMissions()["b"]
	r := NewRun(m)
	r.Phase = "question"
	bad := 9
	if _, err := r.Apply(Command{Kind: "answer", Question: "b-q1", Choice: &bad}, m); err == nil {
		t.Fatal("out-of-range choice accepted")
	}
}

func TestLegacyImportMapsAndValidates(t *testing.T) {
	save := LegacySave{
		Systems: LegacyTrack{Best: map[string]int{"a": 2, "b": 7, "ghost": 3}, Missed: []string{"a-q2", "nope"}},
		AI:      LegacyTrack{Best: map[string]int{"b": -1}, Missed: []string{"b-q1"}},
	}
	got := RunsFromLegacy(save, twoMissions())
	if len(got) != 2 {
		t.Fatalf("expected runs for a and b only, got %d", len(got))
	}
	a, b := got[0], got[1]
	if a.Mission != "a" || a.Best != 2 || !a.Missed["a-q2"] || len(a.Missed) != 1 {
		t.Fatalf("mission a imported wrongly: %+v", a)
	}
	// b's score 7 and -1 are out of range, so only the missed question survives.
	if b.Mission != "b" || b.Best != -1 || !b.Missed["b-q1"] {
		t.Fatalf("mission b imported wrongly: %+v", b)
	}
	if !a.Imported || !b.Imported {
		t.Fatal("imported runs must be flagged so they are not offered as sessions to resume")
	}
	if a.Phase != "brief" || len(a.Steps) != 2 {
		t.Fatalf("imported run is not a playable run: %+v", a)
	}
}

func TestLegacyImportCreatesNothingForInvalidEntries(t *testing.T) {
	save := LegacySave{Systems: LegacyTrack{Best: map[string]int{"a": 9, "ghost": 1, "b": -3}, Missed: []string{"nope"}}}
	if got := RunsFromLegacy(save, twoMissions()); len(got) != 0 {
		t.Fatalf("invalid entries created runs: %+v", got)
	}
}
