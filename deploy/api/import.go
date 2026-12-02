package main

import (
	"encoding/json"
	"net/http"
	"slices"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// legacyTrack is the per-track part of the browser-only save (localStorage "circuit-school.v1").
type legacyTrack struct {
	Best   map[string]int `json:"best"`
	Missed []string       `json:"missed"`
}
type legacySave struct {
	Systems legacyTrack `json:"systems"`
	AI      legacyTrack `json:"ai"`
}

// runsFromLegacy turns an old browser save into fresh runs. Unknown missions, out-of-range
// scores and unknown question ids are dropped, so a hand-edited file cannot create anything
// the curriculum does not contain.
func runsFromLegacy(owner string, save legacySave, missions map[string]mission) []run {
	byID := map[string]*run{}
	get := func(id string) *run {
		if r, ok := byID[id]; ok {
			return r
		}
		m, ok := missions[id]
		if !ok {
			return nil
		}
		r := newRun(owner, m)
		r.Imported = true
		byID[id] = &r
		return &r
	}
	for _, t := range []legacyTrack{save.Systems, save.AI} {
		for id, best := range t.Best {
			if m, ok := missions[id]; ok && best >= 0 && best <= len(m.Questions) {
				get(id).Best = max(get(id).Best, best)
			}
		}
		for _, qid := range t.Missed {
			for id, m := range missions {
				if !slices.ContainsFunc(m.Questions, func(q question) bool { return q.ID == qid }) {
					continue
				}
				if r := get(id); r != nil {
					r.Missed[qid] = true
				}
			}
		}
	}
	out := make([]run, 0, len(byID))
	for _, r := range byID {
		out = append(out, *r)
	}
	slices.SortFunc(out, func(a, b run) int {
		switch {
		case a.Mission < b.Mission:
			return -1
		case a.Mission > b.Mission:
			return 1
		}
		return 0
	})
	return out
}

// importProgress is a one-time upload of a browser save. It does nothing if the account already has progress.
func (a *app) importProgress(w http.ResponseWriter, r *http.Request, user string) {
	var save legacySave
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&save); err != nil {
		http.Error(w, "Invalid save file", 400)
		return
	}
	col := a.db.Collection("runs")
	existing, err := col.CountDocuments(r.Context(), bson.M{"user": user})
	if err != nil {
		problem(w, err)
		return
	}
	if existing > 0 {
		respond(w, map[string]any{"imported": 0, "skipped": "account already has progress"})
		return
	}
	runs := runsFromLegacy(user, save, a.course().Missions)
	if len(runs) > 0 {
		docs := make([]any, len(runs))
		for i, s := range runs {
			docs[i] = s
		}
		if _, err := col.InsertMany(r.Context(), docs, options.InsertMany().SetOrdered(false)); err != nil && !mongo.IsDuplicateKeyError(err) {
			problem(w, err)
			return
		}
	}
	respond(w, map[string]any{"imported": len(runs)})
}
