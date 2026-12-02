package main

import (
	"slices"
	"strings"
	"testing"
)

var testModes = []string{"Foundations", "Engineering practice", "Interview challenge"}

func q(id string) question {
	return question{ID: id, Prompt: "Which?", Example: "Like a door.", Options: []option{{"right", "because"}, {"wrong", "no"}, {"other", "no"}}}
}

// fixture is a course with one track (two topics) and one mission, as it would be loaded from MongoDB.
func fixture(t *testing.T) *course {
	t.Helper()
	tracks := []trackDoc{{ID: "systems", Name: "Systems", Description: "d", Order: 1, Topics: []topicDoc{
		{ID: "latency", Label: "Latency", Readings: [][]string{{"Tail at Scale", "https://example.com/tail"}}},
		{ID: "caching", Label: "Caching"},
	}}}
	docs := []missionDoc{{ID: "systems-latency-0", Track: "systems", Topic: "latency", Mode: 0, Title: "Trace", Brief: "Brief", Order: 1,
		Questions: []question{q("systems-latency-0-q1")}}}
	c, err := buildCourse("v1", testModes, tracks, docs)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func plan1(t *testing.T, cur *course, js string) plan {
	t.Helper()
	up, err := parseUpload([]byte(js))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	return planUpload(cur, up)
}

// after returns the course that would exist once p is applied.
func after(t *testing.T, cur *course, p plan) *course {
	t.Helper()
	tracks := slices.Clone(cur.Tracks)
	for _, nt := range p.tracks {
		if i := slices.IndexFunc(tracks, func(x trackDoc) bool { return x.ID == nt.ID }); i >= 0 {
			tracks[i] = nt
		} else {
			tracks = append(tracks, nt)
		}
	}
	docs := map[string]missionDoc{}
	for k, d := range cur.Docs {
		docs[k] = d
	}
	for _, d := range p.missions {
		docs[d.ID] = d
	}
	var list []missionDoc
	for _, d := range docs {
		list = append(list, d)
	}
	c, err := buildCourse("v2", cur.Modes, tracks, list)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func wantErr(t *testing.T, p plan, substr string) {
	t.Helper()
	if len(p.Errors) == 0 {
		t.Fatalf("expected an error containing %q, got none", substr)
	}
	if !strings.Contains(strings.Join(p.Errors, "\n"), substr) {
		t.Fatalf("expected an error containing %q, got %v", substr, p.Errors)
	}
}

const mission3 = `{"prompt":"P","example":"E","options":[{"label":"a","feedback":"f"},{"label":"b","feedback":"f"},{"label":"c","feedback":"f"}]}`

func TestNewTrackWithTopicAndMission(t *testing.T) {
	p := plan1(t, fixture(t), `{"tracks":[{"id":"security","name":"Security","accent":"#F2B84B","topics":[{"id":"authn","label":"Authn"}]}],
	  "missions":[{"track":"security","topic":"authn","mode":1,"title":"T","brief":"B","questions":[`+mission3+`]}]}`)
	if len(p.Errors) > 0 {
		t.Fatal(p.Errors)
	}
	if !slices.Equal(p.Tracks.Added, []string{"security"}) || !slices.Equal(p.Topics.Added, []string{"security/authn"}) || !slices.Equal(p.Missions.Added, []string{"security-authn-1"}) {
		t.Fatalf("unexpected plan: %+v", p)
	}
	if p.tracks[0].Order != 2 || p.tracks[0].Accent != "#f2b84b" {
		t.Fatalf("new track should sort after existing ones with a normalised accent: %+v", p.tracks[0])
	}
	if p.missions[0].Questions[0].ID != "security-authn-1-q1" || p.missions[0].Order != 2 {
		t.Fatalf("derived ids/order wrong: %+v", p.missions[0])
	}
}

func TestAddTopicToExistingTrackKeepsEverythingElse(t *testing.T) {
	cur := fixture(t)
	p := plan1(t, cur, `{"tracks":[{"id":"systems","topics":[{"id":"queues","label":"Queues"}]}]}`)
	if len(p.Errors) > 0 {
		t.Fatal(p.Errors)
	}
	if !slices.Equal(p.Topics.Added, []string{"systems/queues"}) || !slices.Equal(p.Tracks.Updated, []string{"systems"}) {
		t.Fatalf("unexpected plan: %+v", p)
	}
	got := p.tracks[0]
	if got.Name != "Systems" || got.Order != 1 || len(got.Topics) != 3 || got.Topics[0].Readings == nil {
		t.Fatalf("existing track data was damaged: %+v", got)
	}
	if len(cur.Tracks[0].Topics) != 2 {
		t.Fatal("planning must not mutate the live snapshot")
	}
}

func TestAddMissionToExistingTopic(t *testing.T) {
	p := plan1(t, fixture(t), `{"missions":[{"id":"systems-latency-1","track":"systems","topic":"latency","mode":1,"title":"T","brief":"B","questions":[`+mission3+`]}]}`)
	if len(p.Errors) > 0 || !slices.Equal(p.Missions.Added, []string{"systems-latency-1"}) || len(p.tracks) != 0 {
		t.Fatalf("unexpected plan: %+v", p)
	}
}

func TestUpdateKeepsOrderAndReapplyingIsIdempotent(t *testing.T) {
	cur := fixture(t)
	js := `{"missions":[{"id":"systems-latency-0","track":"systems","topic":"latency","mode":0,"title":"New title","brief":"Brief","questions":[` + mission3 + `]}]}`
	p := plan1(t, cur, js)
	if len(p.Errors) > 0 || !slices.Equal(p.Missions.Updated, []string{"systems-latency-0"}) || p.missions[0].Order != 1 {
		t.Fatalf("unexpected plan: %+v", p)
	}
	next := after(t, cur, p)
	if next.Missions["systems-latency-0"].Title != "New title" {
		t.Fatal("update not reflected")
	}
	again := plan1(t, next, js)
	if len(again.Missions.Updated)+len(again.Missions.Added) != 0 || again.Missions.Unchanged != 1 {
		t.Fatalf("re-applying the same upload must change nothing: %+v", again)
	}
}

func TestRejectedUploads(t *testing.T) {
	cur := fixture(t)
	m := func(extra string) string {
		return `{"missions":[{"id":"x-1","track":"systems","topic":"latency","mode":0,"title":"T","brief":"B",` + extra + `}]}`
	}
	cases := []struct{ name, js, want string }{
		{"unknown track", `{"missions":[{"id":"a","track":"nope","topic":"t","mode":0,"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "unknown track"},
		{"unknown topic", `{"missions":[{"id":"a","track":"systems","topic":"nope","mode":0,"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "unknown topic"},
		{"mode out of range", `{"missions":[{"id":"a","track":"systems","topic":"latency","mode":7,"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "not a level"},
		{"mode missing", `{"missions":[{"id":"a","track":"systems","topic":"latency","title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "mode: is required"},
		{"no id derivable", `{"missions":[{"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "id: is required"},
		{"bad id", `{"missions":[{"id":"Bad Id!","track":"systems","topic":"latency","mode":0,"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "not a valid id"},
		{"too few options", m(`"questions":[{"prompt":"P","example":"E","options":[{"label":"a","feedback":"f"}]}]`), "needs 2-5 options"},
		{"too many options", m(`"questions":[{"prompt":"P","example":"E","options":[` + strings.TrimSuffix(strings.Repeat(`{"label":"a","feedback":"f"},`, 6), ",") + `]}]`), "needs 2-5 options"},
		{"no questions", m(`"questions":[]`), "needs 1-10 questions"},
		{"missing feedback", m(`"questions":[{"prompt":"P","example":"E","options":[{"label":"a","feedback":""},{"label":"b","feedback":"f"}]}]`), "feedback: is required"},
		{"non-http reading", m(`"readings":[["x","javascript:alert(1)"]],"questions":[` + mission3 + `]`), "http(s) link"},
		{"malformed reading", m(`"readings":[["only a label"]],"questions":[` + mission3 + `]`), "must be"},
		{"moving a mission", `{"missions":[{"id":"systems-latency-0","track":"systems","topic":"caching","mode":0,"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "cannot be moved"},
		{"duplicate mission ids", `{"missions":[` + strings.Repeat(`{"id":"d","track":"systems","topic":"latency","mode":0,"title":"T","brief":"B","questions":[`+mission3+`]},`, 2)[:0] + `{"id":"d","track":"systems","topic":"latency","mode":0,"title":"T","brief":"B","questions":[` + mission3 + `]},{"id":"d","track":"systems","topic":"latency","mode":0,"title":"T","brief":"B","questions":[` + mission3 + `]}]}`, "appears twice"},
		{"question id owned by another mission", m(`"questions":[{"id":"systems-latency-0-q1","prompt":"P","example":"E","options":[{"label":"a","feedback":"f"},{"label":"b","feedback":"f"}]}]`), "already used"},
		{"new track without a name", `{"tracks":[{"id":"fresh","topics":[]}]}`, "name: is required"},
		{"bad accent", `{"tracks":[{"id":"fresh","name":"F","accent":"red"}]}`, "color like"},
		{"duplicate topic", `{"tracks":[{"id":"systems","topics":[{"id":"a","label":"A"},{"id":"a","label":"A"}]}]}`, "appears twice"},
		{"new topic without a label", `{"tracks":[{"id":"systems","topics":[{"id":"fresh"}]}]}`, "label: is required"},
		{"levels cannot change", `{"modes":["Only"],"tracks":[]}`, "cannot be changed"},
		{"overlong title", m(`"questions":[` + mission3 + `]`)[:0] + `{"missions":[{"id":"a","track":"systems","topic":"latency","mode":0,"title":"` + strings.Repeat("x", 121) + `","brief":"B","questions":[` + mission3 + `]}]}`, "too long"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			wantErr(t, plan1(t, cur, c.js), c.want)
		})
	}
}

func TestUnknownFieldsAreReportedNotIgnored(t *testing.T) {
	if _, err := parseUpload([]byte(`{"tracks":[{"id":"a","topic":[]}]}`)); err == nil || !strings.Contains(err.Error(), "unknown field") {
		t.Fatalf("a typo must not be silently ignored, got %v", err)
	}
	if _, err := parseUpload([]byte(`{"tracks":[]} {"x":1}`)); err == nil {
		t.Fatal("trailing data accepted")
	}
	if _, err := parseUpload([]byte(`not json`)); err == nil {
		t.Fatal("garbage accepted")
	}
}

func TestErrorListIsCapped(t *testing.T) {
	var b strings.Builder
	b.WriteString(`{"missions":[`)
	for i := 0; i < 200; i++ {
		if i > 0 {
			b.WriteString(",")
		}
		b.WriteString(`{"id":"BAD"}`)
	}
	b.WriteString(`]}`)
	p := plan1(t, fixture(t), b.String())
	if len(p.Errors) > maxErrors+1 {
		t.Fatalf("error list not capped: %d", len(p.Errors))
	}
}

func TestEmptyTrackWarns(t *testing.T) {
	p := plan1(t, fixture(t), `{"tracks":[{"id":"fresh","name":"Fresh","topics":[{"id":"a","label":"A"}]}]}`)
	if len(p.Errors) > 0 || len(p.Warnings) != 1 || !strings.Contains(p.Warnings[0], "fresh") {
		t.Fatalf("expected an empty-track warning: %+v", p)
	}
}

func TestFirstLoadNeedsLevelsAndBundledExampleIsValid(t *testing.T) {
	p := plan1(t, emptyCourse(), `{"tracks":[{"id":"a","name":"A"}]}`)
	wantErr(t, p, "required on the first load")

	// the downloadable example must itself be a valid upload, on top of any curriculum that has the usual levels
	cur, err := buildCourse("v1", testModes, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	up, err := parseUpload(exampleUpload)
	if err != nil {
		t.Fatalf("example.json does not parse: %v", err)
	}
	ex := planUpload(cur, up)
	if len(ex.Errors) > 0 {
		t.Fatalf("example.json is not a valid upload: %v", ex.Errors)
	}
	if len(ex.Missions.Added) != 2 || len(ex.Tracks.Added) != 1 {
		t.Fatalf("unexpected example plan: %+v", ex)
	}
}

func TestBuildCourseCatalog(t *testing.T) {
	c := fixture(t)
	m := c.Missions["systems-latency-0"]
	if len(m.Readings) != 1 || m.CaseStudy || m.Count != 1 {
		t.Fatalf("a mission without its own readings must fall back to its topic's: %+v", m.summary)
	}
	for _, want := range []string{`"version":"v1"`, `"tracks":[{"id":"systems"`, `"missions":[{"id":"systems-latency-0"`} {
		if !strings.Contains(c.Catalog, want) {
			t.Fatalf("catalog missing %s: %s", want, c.Catalog)
		}
	}
	if strings.Contains(c.Catalog, "because") || strings.Contains(c.Catalog, `"questions"`) {
		t.Fatal("the public catalog must not contain questions or answers")
	}
}

func TestMissionsWithUnknownTopicAreSkippedNotFatal(t *testing.T) {
	c, err := buildCourse("v", testModes, []trackDoc{{ID: "a", Name: "A", Topics: []topicDoc{{ID: "t", Label: "T"}}}},
		[]missionDoc{{ID: "ok", Track: "a", Topic: "t", Questions: []question{q("ok-q1")}}, {ID: "orphan", Track: "a", Topic: "gone"}})
	if err != nil || len(c.Missions) != 1 {
		t.Fatalf("got %d missions, %v", len(c.Missions), err)
	}
}

func TestProgressByTrack(t *testing.T) {
	c := fixture(t)
	runs := []run{{Mission: "systems-latency-0", Best: 2}, {Mission: "ghost", Best: 3}}
	got := progressByTrack(c, runs)
	if len(got) != 1 || got[0].Completed != 1 || got[0].Total != 1 || got[0].Name != "Systems" {
		t.Fatalf("unexpected progress: %+v", got)
	}
	if got := progressByTrack(c, []run{{Mission: "systems-latency-0", Best: -1}}); got[0].Completed != 0 {
		t.Fatal("an unfinished run must not count as completed")
	}
}
