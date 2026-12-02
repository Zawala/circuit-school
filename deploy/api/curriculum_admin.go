package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

//go:embed example.json
var exampleUpload []byte

const (
	maxUploadBytes   = 5 << 20
	maxErrors        = 50
	maxUploadTracks  = 50
	maxUploadMission = 1000
	maxTopics        = 100
)

var (
	idPattern     = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	accentPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
)

// upload is the JSON an administrator sends. It is also the shape of the bundled curriculum and of the export.
type upload struct {
	Modes    []string    `json:"modes"`
	Tracks   []trackIn   `json:"tracks"`
	Missions []missionIn `json:"missions"`
}
type trackIn struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Accent      string     `json:"accent"`
	Topics      []topicDoc `json:"topics"`
}
type missionIn struct {
	ID        string     `json:"id"`
	Track     string     `json:"track"`
	Topic     string     `json:"topic"`
	Mode      *int       `json:"mode"`
	Title     string     `json:"title"`
	Brief     string     `json:"brief"`
	Readings  [][]string `json:"readings"`
	CaseStudy bool       `json:"caseStudy"`
	Questions []question `json:"questions"`
}

// parseUpload is strict: unknown fields are errors, so a typo such as "topic" for "topics" is reported, not ignored.
func parseUpload(data []byte) (upload, error) {
	var up upload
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

type changes struct {
	Added     []string `json:"added"`
	Updated   []string `json:"updated"`
	Unchanged int      `json:"unchanged"`
}

// plan is the outcome of validating an upload against the current curriculum. Nothing is written until it is applied.
type plan struct {
	Tracks   changes  `json:"tracks"`
	Topics   changes  `json:"topics"`
	Missions changes  `json:"missions"`
	Errors   []string `json:"errors"`
	Warnings []string `json:"warnings"`
	Version  string   `json:"version,omitempty"`

	modes    []string
	tracks   []trackDoc
	missions []missionDoc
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

// planUpload validates an upload and works out what applying it would change. Uploads only add or update:
// nothing is removed and an existing mission can never move, so saved learner progress stays valid.
func planUpload(cur *course, up upload) plan {
	p := plan{Tracks: newChanges(), Topics: newChanges(), Missions: newChanges(), Errors: []string{}, Warnings: []string{}}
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
		v.add("modes", "levels cannot be changed by an upload (current: %s)", strings.Join(cur.Modes, ", "))
	}
	p.modes = modes

	if len(up.Tracks) > maxUploadTracks {
		v.add("tracks", "too many tracks in one upload (%d, limit %d)", len(up.Tracks), maxUploadTracks)
	}
	if len(up.Missions) > maxUploadMission {
		v.add("missions", "too many missions in one upload (%d, limit %d)", len(up.Missions), maxUploadMission)
	}
	if len(v.errs) > 0 && (len(up.Tracks) > maxUploadTracks || len(up.Missions) > maxUploadMission) {
		p.Errors = v.errs
		return p
	}

	// --- tracks and topics -------------------------------------------------
	tracks := map[string]*trackDoc{}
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
			v.add(path+".id", "%q appears twice in this upload", id)
			continue
		}
		seenTrack[id] = true
		before, existed := tracks[id]
		var beforeCopy trackDoc
		t := tracks[id]
		if existed {
			beforeCopy = *before
			beforeCopy.Topics = slices.Clone(before.Topics)
		} else {
			order++
			t = &trackDoc{ID: id, Order: order, Topics: []topicDoc{}}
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
			k := slices.IndexFunc(t.Topics, func(x topicDoc) bool { return x.ID == tid })
			var tcur topicDoc
			if k >= 0 {
				tcur = t.Topics[k]
			}
			next := topicDoc{ID: tid, Label: tcur.Label, Readings: tcur.Readings}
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
			v.add(path+".id", "%q appears twice in this upload", id)
			continue
		}
		seenMission[id] = true
		doc := missionDoc{ID: id, Track: strings.TrimSpace(in.Track), Topic: strings.TrimSpace(in.Topic), CaseStudy: in.CaseStudy}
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
		case !slices.ContainsFunc(t.Topics, func(x topicDoc) bool { return x.ID == doc.Topic }):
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
			nq := question{ID: qid, Prompt: v.text(qp+".prompt", q.Prompt, 1, 300), Example: v.text(qp+".example", q.Example, 1, 600)}
			if n := len(q.Options); n < 2 || n > 5 {
				v.add(qp+".options", "needs 2-5 options (the first is the correct one), got %d", n)
			}
			for k, o := range q.Options {
				op := fmt.Sprintf("%s.options[%d]", qp, k)
				nq.Options = append(nq.Options, option{Label: v.text(op+".label", o.Label, 1, 200), Feedback: v.text(op+".feedback", o.Feedback, 1, 1000)})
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
		p.missions = append(p.missions, doc)
		touched[doc.Track] = true
	}

	// --- result ------------------------------------------------------------
	have := map[string]bool{}
	for _, d := range cur.Docs {
		have[d.Track] = true
	}
	for _, d := range p.missions {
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
			p.tracks = append(p.tracks, *t)
		}
	}
	slices.SortFunc(p.tracks, func(a, b trackDoc) int { return a.Order - b.Order })
	p.Errors = v.errs
	if p.Errors == nil {
		p.Errors = []string{}
	}
	return p
}

func newChanges() changes { return changes{Added: []string{}, Updated: []string{}} }

func ifThen(cond bool, a, b int) int {
	if cond {
		return a
	}
	return b
}

func sameMission(a, b missionDoc) bool {
	norm := func(d missionDoc) missionDoc {
		if len(d.Readings) == 0 {
			d.Readings = nil
		}
		return d
	}
	return reflect.DeepEqual(norm(a), norm(b))
}

var uploadMu sync.Mutex

// applyPlan writes a validated plan, then bumps the curriculum version and swaps the snapshot.
// Every write is an idempotent upsert, so repeating an interrupted upload is safe.
func (a *app) applyPlan(ctx context.Context, p plan, by, sha string) error {
	if len(p.tracks) > 0 {
		models := make([]mongo.WriteModel, len(p.tracks))
		for i, t := range p.tracks {
			models[i] = mongo.NewReplaceOneModel().SetFilter(bson.M{"_id": t.ID}).SetReplacement(t).SetUpsert(true)
		}
		if _, err := a.db.Collection("tracks").BulkWrite(ctx, models); err != nil {
			return err
		}
	}
	if len(p.missions) > 0 {
		models := make([]mongo.WriteModel, len(p.missions))
		for i, m := range p.missions {
			models[i] = mongo.NewReplaceOneModel().SetFilter(bson.M{"_id": m.ID}).SetReplacement(m).SetUpsert(true)
		}
		if _, err := a.db.Collection("missions").BulkWrite(ctx, models); err != nil {
			return err
		}
	}
	version := digest([]byte(randomToken()))[:16]
	_, err := a.db.Collection("meta").UpdateOne(ctx, bson.M{"_id": metaID},
		bson.M{"$set": bson.M{"version": version, "modes": p.modes, "updated": time.Now()}}, options.UpdateOne().SetUpsert(true))
	if err != nil {
		return err
	}
	_, err = a.db.Collection("curriculum_uploads").InsertOne(ctx, bson.M{
		"at": time.Now(), "by": by, "sha256": sha, "version": version,
		"tracks":   bson.M{"added": len(p.Tracks.Added), "updated": len(p.Tracks.Updated)},
		"topics":   bson.M{"added": len(p.Topics.Added), "updated": len(p.Topics.Updated)},
		"missions": bson.M{"added": len(p.Missions.Added), "updated": len(p.Missions.Updated)},
	})
	if err != nil {
		return err
	}
	return a.reload(ctx)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Print(err)
	}
}

// uploadCurriculum validates (?dry=1) or applies an uploaded curriculum.
func (a *app) uploadCurriculum(w http.ResponseWriter, r *http.Request, user string) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxUploadBytes))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, plan{Errors: []string{fmt.Sprintf("the upload is larger than %d MB or unreadable", maxUploadBytes>>20)}})
		return
	}
	up, err := parseUpload(data)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, plan{Tracks: newChanges(), Topics: newChanges(), Missions: newChanges(), Warnings: []string{}, Errors: []string{err.Error()}})
		return
	}
	uploadMu.Lock()
	defer uploadMu.Unlock()
	p := planUpload(a.course(), up)
	if len(p.Errors) > 0 {
		writeJSON(w, http.StatusUnprocessableEntity, p)
		return
	}
	if r.URL.Query().Get("dry") == "" {
		if len(p.tracks) == 0 && len(p.missions) == 0 {
			writeJSON(w, http.StatusUnprocessableEntity, plan{Tracks: newChanges(), Topics: newChanges(), Missions: newChanges(), Warnings: []string{}, Errors: []string{"the upload contains no tracks or missions"}})
			return
		}
		if err := a.applyPlan(r.Context(), p, a.emailOf(r, user), digest(data)); err != nil {
			problem(w, err)
			return
		}
		p.Version = a.course().Version
	}
	writeJSON(w, http.StatusOK, p)
}

func (a *app) emailOf(r *http.Request, user string) string {
	var u struct{ Email string }
	if err := a.db.Collection("users").FindOne(r.Context(), bson.M{"_id": user}).Decode(&u); err != nil {
		return user
	}
	return u.Email
}

// exportCurriculum returns the live curriculum in the upload format: a backup, and the starting
// point for adding to an existing path (download, edit, upload).
func (a *app) exportCurriculum(w http.ResponseWriter, r *http.Request, _ string) {
	c := a.course()
	docs := make([]missionDoc, 0, len(c.List))
	for _, s := range c.List {
		docs = append(docs, c.Docs[s.ID])
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", `attachment; filename="circuit-school-curriculum.json"`)
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	enc.Encode(map[string]any{"modes": c.Modes, "tracks": c.Tracks, "missions": docs})
}

func (a *app) exampleCurriculum(w http.ResponseWriter, _ *http.Request, _ string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", `attachment; filename="circuit-school-example.json"`)
	w.Write(exampleUpload)
}

func (a *app) uploadHistory(w http.ResponseWriter, r *http.Request, _ string) {
	cur, err := a.db.Collection("curriculum_uploads").Find(r.Context(), bson.M{}, options.Find().SetSort(bson.D{{Key: "at", Value: -1}}).SetLimit(20))
	if err != nil {
		problem(w, err)
		return
	}
	var rows []bson.M
	if err := cur.All(r.Context(), &rows); err != nil {
		problem(w, err)
		return
	}
	out := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		item := map[string]any{"by": row["by"], "version": row["version"], "tracks": row["tracks"], "topics": row["topics"], "missions": row["missions"]}
		if at, ok := row["at"].(bson.DateTime); ok {
			item["at"] = at.Time().Format(time.RFC3339)
		}
		out = append(out, item)
	}
	respond(w, out)
}
