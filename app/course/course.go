package course

import (
	"log/slog"
	"slices"
)

// Course is an immutable snapshot of the whole curriculum. A change builds a new one and swaps it in,
// so a request never sees a half-applied upload.
type Course struct {
	Version  string
	Modes    []string
	Tracks   []Track
	Docs     map[string]MissionDoc
	Missions map[string]Mission
	List     []Summary
	Catalog  Catalog
}

// Catalog is the public view of the curriculum: tracks, topics and mission summaries, never questions or answers.
type Catalog struct {
	Version  string         `json:"version"`
	Tracks   []CatalogTrack `json:"tracks"`
	Modes    []string       `json:"modes"`
	Missions []Summary      `json:"missions"`
}

type CatalogTrack struct {
	ID          string         `json:"id"`
	Name        string         `json:"name"`
	Description string         `json:"description"`
	Accent      string         `json:"accent,omitempty"`
	Topics      []CatalogTopic `json:"topics"`
}

type CatalogTopic struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

func Empty() *Course {
	return &Course{Docs: map[string]MissionDoc{}, Missions: map[string]Mission{}, List: []Summary{}}
}

// Build orders tracks and missions by position and drops missions whose track or topic no longer exists,
// rather than failing: one bad row must not take the whole catalog down.
func Build(version string, modes []string, tracks []Track, docs []MissionDoc) *Course {
	tracks = slices.Clone(tracks)
	docs = slices.Clone(docs)
	slices.SortStableFunc(tracks, func(a, b Track) int { return a.Order - b.Order })
	slices.SortStableFunc(docs, func(a, b MissionDoc) int { return a.Order - b.Order })
	c := &Course{Version: version, Modes: modes, Tracks: tracks, Docs: map[string]MissionDoc{}, Missions: map[string]Mission{}, List: []Summary{}}
	byTrack := map[string]Track{}
	for _, t := range tracks {
		byTrack[t.ID] = t
	}
	for _, d := range docs {
		t, ok := byTrack[d.Track]
		i := -1
		if ok {
			i = slices.IndexFunc(t.Topics, func(tp Topic) bool { return tp.ID == d.Topic })
		}
		if i < 0 {
			slog.Warn("curriculum: skipping mission with unknown track or topic", "mission", d.ID, "track", d.Track, "topic", d.Topic)
			continue
		}
		readings := d.Readings
		if len(readings) == 0 {
			readings = t.Topics[i].Readings
		}
		if readings == nil {
			readings = [][]string{}
		}
		m := Mission{
			Summary:   Summary{ID: d.ID, Title: d.Title, Track: d.Track, Topic: d.Topic, Mode: d.Mode, Brief: d.Brief, Readings: readings, CaseStudy: d.CaseStudy, Count: len(d.Questions)},
			Questions: d.Questions,
		}
		c.Docs[d.ID] = d
		c.Missions[d.ID] = m
		c.List = append(c.List, m.Summary)
	}
	c.Catalog = Catalog{Version: version, Modes: modes, Missions: c.List, Tracks: make([]CatalogTrack, 0, len(tracks))}
	if c.Catalog.Modes == nil {
		c.Catalog.Modes = []string{}
	}
	for _, t := range tracks {
		ct := CatalogTrack{ID: t.ID, Name: t.Name, Description: t.Description, Accent: t.Accent, Topics: []CatalogTopic{}}
		for _, tp := range t.Topics {
			ct.Topics = append(ct.Topics, CatalogTopic{tp.ID, tp.Label})
		}
		c.Catalog.Tracks = append(c.Catalog.Tracks, ct)
	}
	return c
}

// TrackProgress is completed and total missions for one track.
type TrackProgress struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Completed int    `json:"completed"`
	Total     int    `json:"total"`
}

// ProgressByTrack folds a learner's runs into completed/total per track. A run counts once it has a best score.
func (c *Course) ProgressByTrack(runs []Run) []TrackProgress {
	totals := map[string]int{}
	for _, m := range c.List {
		totals[m.Track]++
	}
	done := map[string]int{}
	for _, r := range runs {
		if m, ok := c.Missions[r.Mission]; ok && r.Best >= 0 {
			done[m.Track]++
		}
	}
	out := make([]TrackProgress, 0, len(c.Tracks))
	for _, t := range c.Tracks {
		out = append(out, TrackProgress{ID: t.ID, Name: t.Name, Completed: done[t.ID], Total: totals[t.ID]})
	}
	return out
}
