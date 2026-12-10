package course

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

// ExampleUpload is the sample an administrator can download: one track with two missions.
//
//go:embed example.json
var ExampleUpload []byte

const (
	MaxUploadBytes   = 5 << 20
	maxErrors        = 50
	maxUploadTracks  = 50
	maxUploadMission = 1000
	maxTopics        = 100
)

var (
	idPattern     = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	accentPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
)

// Upload is the JSON an administrator sends. It is also the shape of the bundled curriculum and of the export.
type Upload struct {
	Modes    []string    `json:"modes"`
	Tracks   []TrackIn   `json:"tracks"`
	Missions []MissionIn `json:"missions"`
}
type TrackIn struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Accent      string  `json:"accent"`
	Topics      []Topic `json:"topics"`
}
type MissionIn struct {
	ID        string     `json:"id"`
	Track     string     `json:"track"`
	Topic     string     `json:"topic"`
	Mode      *int       `json:"mode"`
	Title     string     `json:"title"`
	Brief     string     `json:"brief"`
	Readings  [][]string `json:"readings"`
	CaseStudy bool       `json:"caseStudy"`
	Questions []Question `json:"questions"`
}

// ParseUpload is strict: unknown fields are errors, so a typo such as "topic" for "topics" is reported, not ignored.
func ParseUpload(data []byte) (Upload, error) {
	var up Upload
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&up); err != nil {
		return up, fmt.Errorf("invalid JSON: %w", err)
	}
	if dec.More() {
		return up, errors.New("invalid JSON: unexpected data after the document")
	}
	return up, nil
}

type Changes struct {
	Added     []string `json:"added"`
	Updated   []string `json:"updated"`
	Unchanged int      `json:"unchanged"`
}

// Plan is the outcome of validating an Upload against the current curriculum. Nothing is written until it is applied.
type Plan struct {
	Tracks   Changes  `json:"tracks"`
	Topics   Changes  `json:"topics"`
	Missions Changes  `json:"missions"`
	Errors   []string `json:"errors"`
	Warnings []string `json:"warnings"`
	Version  string   `json:"version,omitempty"`

	// What applying the plan writes: the levels, and every added or updated track and mission.
	Modes       []string     `json:"-"`
	NewTracks   []Track      `json:"-"`
	NewMissions []MissionDoc `json:"-"`
}

type validator struct{ errs []string }

func (v *validator) add(path, format string, args ...any) {
	switch {
	case len(v.errs) < maxErrors:
		v.errs = append(v.errs, path+": "+fmt.Sprintf(format, args...))
	case len(v.errs) == maxErrors:
		v.errs = append(v.errs, "too many errors, fix these first")
	}
}

func (v *validator) text(path, s string, minLen, maxLen int) string {
	s = strings.TrimSpace(s)
	n := utf8.RuneCountInString(s)
	switch {
	case n < minLen && minLen > 0:
		v.add(path, "is required")
	case n > maxLen:
		v.add(path, "is too long (%d characters, limit %d)", n, maxLen)
	}
	return s
}

func (v *validator) id(path, s string) string {
	s = strings.TrimSpace(s)
	if !idPattern.MatchString(s) {
		v.add(path, "%q is not a valid id: use 1-64 lowercase letters, digits or dashes, starting with a letter or digit", s)
	}
	return s
}

func (v *validator) readings(path string, in [][]string) [][]string {
	var out [][]string
	if len(in) > 20 {
		v.add(path, "too many readings (%d, limit 20)", len(in))
		return nil
	}
	for i, r := range in {
		p := fmt.Sprintf("%s[%d]", path, i)
		if len(r) != 2 {
			v.add(p, `must be ["label", "https://link"]`)
			continue
		}
		label := v.text(p+"[0]", r[0], 1, 200)
		link := strings.TrimSpace(r[1])
		u, err := url.Parse(link)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || len(link) > 500 {
			v.add(p+"[1]", "must be an http(s) link of at most 500 characters")
			continue
		}
		out = append(out, []string{label, link})
	}
	return out
}

// PlanUpload validates an Upload and works out what applying it would change. Uploads only add or update:
// nothing is removed and an existing mission can never move, so saved learner progress stays valid.
func PlanUpload(cur *Course, up Upload) Plan {
	p := Plan{Tracks: newChanges(), Topics: newChanges(), Missions: newChanges(), Errors: []string{}, Warnings: []string{}}
	v := &validator{}

	modes := cur.Modes
	if len(modes) == 0 {
		if len(up.Modes) == 0 || len(up.Modes) > 6 {
			v.add("modes", "required on the first load: 1-6 level names")
		}
		for i, m := range up.Modes {
			modes = append(modes, v.text(fmt.Sprintf("modes[%d]", i), m, 1, 60))
		}
	} else if len(up.Modes) > 0 && !slices.Equal(up.Modes, cur.Modes) {
		v.add("modes", "levels cannot be changed by an Upload (current: %s)", strings.Join(cur.Modes, ", "))
	}
	p.Modes = modes

	if len(up.Tracks) > maxUploadTracks {
		v.add("tracks", "too many tracks in one Upload (%d, limit %d)", len(up.Tracks), maxUploadTracks)
	}
	if len(up.Missions) > maxUploadMission {
		v.add("missions", "too many missions in one Upload (%d, limit %d)", len(up.Missions), maxUploadMission)
	}
	if len(v.errs) > 0 && (len(up.Tracks) > maxUploadTracks || len(up.Missions) > maxUploadMission) {
		p.Errors = v.errs
		return p
	}

	// --- tracks and topics -------------------------------------------------
	tracks := map[string]*Track{}
	order := 0
	for _, t := range cur.Tracks {
		t.Topics = slices.Clone(t.Topics)
		tracks[t.ID] = &t
		order = max(order, t.Order)
	}
	touched := map[string]bool{}
	seenTrack := map[string]bool{}
	for i, in := range up.Tracks {
		path := fmt.Sprintf("tracks[%d]", i)
		id := v.id(path+".id", in.ID)
		if seenTrack[id] {
			v.add(path+".id", "%q appears twice in this Upload", id)
			continue
		}
		seenTrack[id] = true
		before, existed := tracks[id]
		var beforeCopy Track
		t := tracks[id]
		if existed {
			beforeCopy = *before
			beforeCopy.Topics = slices.Clone(before.Topics)
		} else {
			order++
			t = &Track{ID: id, Order: order, Topics: []Topic{}}
			tracks[id] = t
		}
		if name := v.text(path+".name", in.Name, ifThen(existed, 0, 1), 80); name != "" {
			t.Name = name
		}
		if desc := v.text(path+".description", in.Description, 0, 300); desc != "" {
			t.Description = desc
		}
		if in.Accent != "" {
			if accentPattern.MatchString(in.Accent) {
				t.Accent = strings.ToLower(in.Accent)
			} else {
				v.add(path+".accent", "must be a color like #65d8cb")
			}
		}
		seenTopic := map[string]bool{}
		for j, tin := range in.Topics {
			tp := fmt.Sprintf("%s.topics[%d]", path, j)
			tid := v.id(tp+".id", tin.ID)
			if seenTopic[tid] {
				v.add(tp+".id", "%q appears twice in this track", tid)
				continue
			}
			seenTopic[tid] = true
			k := slices.IndexFunc(t.Topics, func(x Topic) bool { return x.ID == tid })
			var tcur Topic
			if k >= 0 {
				tcur = t.Topics[k]
			}
			next := Topic{ID: tid, Label: tcur.Label, Readings: tcur.Readings}
			if label := v.text(tp+".label", tin.Label, ifThen(k >= 0, 0, 1), 80); label != "" {
				next.Label = label
			}
			if tin.Readings != nil {
				next.Readings = v.readings(tp+".readings", tin.Readings)
			}
			key := id + "/" + tid
			switch {
			case k < 0:
				t.Topics = append(t.Topics, next)
				p.Topics.Added = append(p.Topics.Added, key)
			case !reflect.DeepEqual(tcur, next):
				t.Topics[k] = next
				p.Topics.Updated = append(p.Topics.Updated, key)
			default:
				p.Topics.Unchanged++
			}
		}
		if len(t.Topics) > maxTopics {
			v.add(path+".topics", "a track can have at most %d topics", maxTopics)
		}
		switch {
		case !existed:
			p.Tracks.Added = append(p.Tracks.Added, id)
			touched[id] = true
		case !reflect.DeepEqual(beforeCopy, *t):
			p.Tracks.Updated = append(p.Tracks.Updated, id)
			touched[id] = true
		default:
			p.Tracks.Unchanged++
		}
	}

	// --- missions ----------------------------------------------------------
	questionOwner := map[string]string{}
	for _, d := range cur.Docs {
		for _, q := range d.Questions {
			questionOwner[q.ID] = d.ID
		}
	}
	nextOrder := 0
	for _, d := range cur.Docs {
		nextOrder = max(nextOrder, d.Order)
	}
	seenMission := map[string]bool{}
	for i, in := range up.Missions {
		path := fmt.Sprintf("missions[%d]", i)
		if in.Mode == nil {
			v.add(path+".mode", "is required (0-%d)", len(modes)-1)
		}
		id := strings.TrimSpace(in.ID)
		if id == "" && in.Mode != nil && in.Track != "" && in.Topic != "" {
			id = fmt.Sprintf("%s-%s-%d", strings.TrimSpace(in.Track), strings.TrimSpace(in.Topic), *in.Mode)
		}
		if id == "" {
			v.add(path+".id", "is required unless track, topic and mode are all given")
			continue
		}
		v.id(path+".id", id)
		if seenMission[id] {
			v.add(path+".id", "%q appears twice in this Upload", id)
			continue
		}
		seenMission[id] = true
		doc := MissionDoc{ID: id, Track: strings.TrimSpace(in.Track), Topic: strings.TrimSpace(in.Topic), CaseStudy: in.CaseStudy}
		if in.Mode != nil {
			doc.Mode = *in.Mode
			if doc.Mode < 0 || doc.Mode >= len(modes) {
				v.add(path+".mode", "%d is not a level (0-%d)", doc.Mode, len(modes)-1)
			}
		}
		t := tracks[doc.Track]
		switch {
		case t == nil:
			v.add(path+".track", "unknown track %q: add it under \"tracks\" or use an existing one", doc.Track)
		case !slices.ContainsFunc(t.Topics, func(x Topic) bool { return x.ID == doc.Topic }):
			v.add(path+".topic", "unknown topic %q in track %q: add it under that track's \"topics\"", doc.Topic, doc.Track)
		}
		doc.Title = v.text(path+".title", in.Title, 1, 120)
		doc.Brief = v.text(path+".brief", in.Brief, 1, 2000)
		doc.Readings = v.readings(path+".readings", in.Readings)
		existing, existed := cur.Docs[id]
		if existed && (existing.Track != doc.Track || existing.Topic != doc.Topic) {
			v.add(path, "mission %q already exists in %s/%s and cannot be moved: learner progress is tied to it", id, existing.Track, existing.Topic)
		}
		if n := len(in.Questions); n < 1 || n > 10 {
			v.add(path+".questions", "needs 1-10 questions, got %d", n)
		}
		seenQuestion := map[string]bool{}
		for j, q := range in.Questions {
			qp := fmt.Sprintf("%s.questions[%d]", path, j)
			qid := strings.TrimSpace(q.ID)
			if qid == "" {
				qid = fmt.Sprintf("%s-q%d", id, j+1)
			}
			v.id(qp+".id", qid)
			if seenQuestion[qid] || (questionOwner[qid] != "" && questionOwner[qid] != id) {
				v.add(qp+".id", "question id %q is already used by another question", qid)
			}
			seenQuestion[qid] = true
			questionOwner[qid] = id
			nq := Question{ID: qid, Prompt: v.text(qp+".prompt", q.Prompt, 1, 300), Example: v.text(qp+".example", q.Example, 1, 600)}
			if n := len(q.Options); n < 2 || n > 5 {
				v.add(qp+".options", "needs 2-5 options (the first is the correct one), got %d", n)
			}
			for k, o := range q.Options {
				op := fmt.Sprintf("%s.options[%d]", qp, k)
				nq.Options = append(nq.Options, Option{Label: v.text(op+".label", o.Label, 1, 200), Feedback: v.text(op+".feedback", o.Feedback, 1, 1000)})
			}
			doc.Questions = append(doc.Questions, nq)
		}
		if existed {
			doc.Order = existing.Order
		} else {
			nextOrder++
			doc.Order = nextOrder
		}
		if existed && sameMission(existing, doc) {
			p.Missions.Unchanged++
		} else if existed {
			p.Missions.Updated = append(p.Missions.Updated, id)
		} else {
			p.Missions.Added = append(p.Missions.Added, id)
		}
		p.NewMissions = append(p.NewMissions, doc)
		touched[doc.Track] = true
	}

	// --- result ------------------------------------------------------------
	have := map[string]bool{}
	for _, d := range cur.Docs {
		have[d.Track] = true
	}
	for _, d := range p.NewMissions {
		have[d.Track] = true
	}
	for id := range touched {
		if !have[id] {
			p.Warnings = append(p.Warnings, fmt.Sprintf("track %q has no missions yet, so learners will see an empty path", id))
		}
	}
	slices.Sort(p.Warnings)
	for id, t := range tracks {
		if slices.Contains(p.Tracks.Added, id) || slices.Contains(p.Tracks.Updated, id) {
			p.NewTracks = append(p.NewTracks, *t)
		}
	}
	slices.SortFunc(p.NewTracks, func(a, b Track) int { return a.Order - b.Order })
	p.Errors = v.errs
	if p.Errors == nil {
		p.Errors = []string{}
	}
	return p
}

func newChanges() Changes { return Changes{Added: []string{}, Updated: []string{}} }

func ifThen(cond bool, a, b int) int {
	if cond {
		return a
	}
	return b
}

func sameMission(a, b MissionDoc) bool {
	norm := func(d MissionDoc) MissionDoc {
		if len(d.Readings) == 0 {
			d.Readings = nil
		}
		return d
	}
	return reflect.DeepEqual(norm(a), norm(b))
}
