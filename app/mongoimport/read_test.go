package mongoimport

import (
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	"go.mongodb.org/mongo-driver/v2/bson"

	"app/course"
)

// These mirror the old API's untagged types, so the driver names their keys as it did in production.
type oldOption struct{ Label, Feedback string }
type oldQuestion struct {
	ID, Prompt string
	Options    []oldOption
	Example    string
}
type oldSummary struct {
	ID, Title, Track, Topic string
	Mode                    int
	Brief                   string
	Readings                [][]string
	CaseStudy               bool
	Count                   int
}
type oldStep struct {
	Question oldQuestion
	Order    []int
	Selected int
}
type oldRun struct {
	User, Mission, Attempt, Phase string
	Revision, Index, Score, Best  int
	Info                          oldSummary
	Steps                         []oldStep
	Missed                        map[string]bool
	Updated                       time.Time
	Imported                      bool
}

func TestRunsDecodeFromTheOldAPIsDocuments(t *testing.T) {
	updated := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	raw, err := bson.Marshal(oldRun{
		User: "google:42", Mission: "m1", Attempt: "a", Phase: "feedback", Revision: 3, Index: 1, Score: 1, Best: -1,
		Info: oldSummary{ID: "m1", Title: "T", Track: "systems", Topic: "latency", Mode: 2, Brief: "B",
			Readings: [][]string{{"Doc", "https://example.com"}}, CaseStudy: true, Count: 2},
		Steps: []oldStep{{Question: oldQuestion{ID: "q1", Prompt: "P", Options: []oldOption{{"right", "yes"}, {"wrong", "no"}}, Example: "E"},
			Order: []int{1, 0}, Selected: 1}},
		Missed: map[string]bool{"q2": true}, Updated: updated, Imported: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	var doc mongoRun
	if err := bson.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}

	want := Run{User: "google:42", Updated: updated, State: course.Run{
		Mission: "m1", Attempt: "a", Phase: "feedback", Revision: 3, Index: 1, Score: 1, Best: -1, Imported: true,
		Info: course.Summary{ID: "m1", Title: "T", Track: "systems", Topic: "latency", Mode: 2, Brief: "B",
			Readings: [][]string{{"Doc", "https://example.com"}}, CaseStudy: true, Count: 2},
		Steps: []course.Step{{Question: course.Question{ID: "q1", Prompt: "P", Example: "E",
			Options: []course.Option{{Label: "right", Feedback: "yes"}, {Label: "wrong", Feedback: "no"}}}, Order: []int{1, 0}, Selected: 1}},
		Missed: map[string]bool{"q2": true},
	}}
	got := doc.run()
	got.Updated = got.Updated.UTC()
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("decoded run (-want +got):\n%s", diff)
	}
}
