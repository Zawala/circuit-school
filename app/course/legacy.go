package course

import (
	"slices"
	"strings"
)

// LegacyTrack is the per-track part of the standalone edition's browser save (localStorage "circuit-school.v1").
type LegacyTrack struct {
	Best   map[string]int `json:"best"`
	Missed []string       `json:"missed"`
}

type LegacySave struct {
	Systems LegacyTrack `json:"systems"`
	AI      LegacyTrack `json:"ai"`
}

// RunsFromLegacy turns a browser save into fresh runs. Unknown missions, out-of-range scores and unknown
// question ids are dropped, so a hand-edited file cannot create anything the curriculum does not contain.
func RunsFromLegacy(save LegacySave, missions map[string]Mission) []Run {
	byID := map[string]*Run{}
	get := func(id string) *Run {
		if r, ok := byID[id]; ok {
			return r
		}
		m, ok := missions[id]
		if !ok {
			return nil
		}
		r := NewRun(m)
		r.Imported = true
		byID[id] = &r
		return &r
	}
	for _, t := range []LegacyTrack{save.Systems, save.AI} {
		for id, best := range t.Best {
			if m, ok := missions[id]; ok && best >= 0 && best <= len(m.Questions) {
				get(id).Best = max(get(id).Best, best)
			}
		}
		for _, qid := range t.Missed {
			for id, m := range missions {
				if !slices.ContainsFunc(m.Questions, func(q Question) bool { return q.ID == qid }) {
					continue
				}
				if r := get(id); r != nil {
					r.Missed[qid] = true
				}
			}
		}
	}
	out := make([]Run, 0, len(byID))
	for _, r := range byID {
		out = append(out, *r)
	}
	slices.SortFunc(out, func(a, b Run) int { return strings.Compare(a.Mission, b.Mission) })
	return out
}
