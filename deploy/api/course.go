package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"slices"
	"time"

	"github.com/redis/go-redis/v9"
	"go.mongodb.org/mongo-driver/v2/bson"
)

// option and question keep their stored shape: runs snapshot them, so renaming a field would orphan live runs.
type option struct {
	Label    string `json:"label"`
	Feedback string `json:"feedback"`
}
type question struct {
	ID      string   `json:"id"`
	Prompt  string   `json:"prompt"`
	Options []option `json:"options"`
	Example string   `json:"example"`
}
type summary struct {
	ID        string     `json:"id"`
	Title     string     `json:"title"`
	Track     string     `json:"track"`
	Topic     string     `json:"topic"`
	Mode      int        `json:"mode"`
	Brief     string     `json:"brief"`
	Readings  [][]string `json:"readings"`
	CaseStudy bool       `json:"caseStudy"`
	Count     int        `json:"count"`
}
type mission struct {
	summary
	Questions []question `json:"questions"`
}

// topicDoc, trackDoc and missionDoc are what MongoDB stores and what the admin export/upload format uses.
type topicDoc struct {
	ID       string     `json:"id" bson:"id"`
	Label    string     `json:"label" bson:"label"`
	Readings [][]string `json:"readings,omitempty" bson:"readings,omitempty"`
}
type trackDoc struct {
	ID          string     `json:"id" bson:"_id"`
	Name        string     `json:"name" bson:"name"`
	Description string     `json:"description" bson:"description"`
	Accent      string     `json:"accent,omitempty" bson:"accent,omitempty"`
	Order       int        `json:"-" bson:"order"`
	Topics      []topicDoc `json:"topics" bson:"topics"`
}
type missionDoc struct {
	ID        string     `json:"id" bson:"_id"`
	Track     string     `json:"track" bson:"track"`
	Topic     string     `json:"topic" bson:"topic"`
	Mode      int        `json:"mode" bson:"mode"`
	Title     string     `json:"title" bson:"title"`
	Brief     string     `json:"brief" bson:"brief"`
	Readings  [][]string `json:"readings,omitempty" bson:"readings,omitempty"`
	CaseStudy bool       `json:"caseStudy,omitempty" bson:"caseStudy,omitempty"`
	Order     int        `json:"-" bson:"order"`
	Questions []question `json:"questions" bson:"questions"`
}
type metaDoc struct {
	ID      string    `bson:"_id"`
	Version string    `bson:"version"`
	Modes   []string  `bson:"modes"`
	Updated time.Time `bson:"updated"`
}

const metaID = "curriculum"

// course is an immutable snapshot of the whole curriculum. Handlers read it through app.course();
// an upload builds a new one and swaps the pointer, so requests never see a half-applied change.
type course struct {
	Version  string
	Modes    []string
	Tracks   []trackDoc
	Docs     map[string]missionDoc
	Missions map[string]mission
	List     []summary
	Catalog  string
}

func emptyCourse() *course {
	return &course{Docs: map[string]missionDoc{}, Missions: map[string]mission{}}
}

func buildCourse(version string, modes []string, tracks []trackDoc, docs []missionDoc) (*course, error) {
	tracks = slices.Clone(tracks)
	docs = slices.Clone(docs)
	slices.SortStableFunc(tracks, func(a, b trackDoc) int { return a.Order - b.Order })
	slices.SortStableFunc(docs, func(a, b missionDoc) int { return a.Order - b.Order })
	c := &course{Version: version, Modes: modes, Tracks: tracks, Docs: map[string]missionDoc{}, Missions: map[string]mission{}}
	byTrack := map[string]trackDoc{}
	for _, t := range tracks {
		byTrack[t.ID] = t
	}
	for _, d := range docs {
		t, ok := byTrack[d.Track]
		i := -1
		if ok {
			i = slices.IndexFunc(t.Topics, func(tp topicDoc) bool { return tp.ID == d.Topic })
		}
		if i < 0 {
			log.Printf("curriculum: skipping mission %q, unknown track/topic %q/%q", d.ID, d.Track, d.Topic)
			continue
		}
		readings := d.Readings
		if len(readings) == 0 {
			readings = t.Topics[i].Readings
		}
		if readings == nil {
			readings = [][]string{}
		}
		m := mission{
			summary:   summary{ID: d.ID, Title: d.Title, Track: d.Track, Topic: d.Topic, Mode: d.Mode, Brief: d.Brief, Readings: readings, CaseStudy: d.CaseStudy, Count: len(d.Questions)},
			Questions: d.Questions,
		}
		c.Docs[d.ID] = d
		c.Missions[d.ID] = m
		c.List = append(c.List, m.summary)
	}
	type catalogTopic struct {
		ID    string `json:"id"`
		Label string `json:"label"`
	}
	type catalogTrack struct {
		ID          string         `json:"id"`
		Name        string         `json:"name"`
		Description string         `json:"description"`
		Accent      string         `json:"accent,omitempty"`
		Topics      []catalogTopic `json:"topics"`
	}
	public := make([]catalogTrack, 0, len(tracks))
	for _, t := range tracks {
		ct := catalogTrack{ID: t.ID, Name: t.Name, Description: t.Description, Accent: t.Accent, Topics: []catalogTopic{}}
		for _, tp := range t.Topics {
			ct.Topics = append(ct.Topics, catalogTopic{tp.ID, tp.Label})
		}
		public = append(public, ct)
	}
	if c.List == nil {
		c.List = []summary{}
	}
	raw, err := json.Marshal(map[string]any{"version": version, "tracks": public, "modes": modes, "missions": c.List})
	if err != nil {
		return nil, err
	}
	c.Catalog = string(raw)
	return c, nil
}

func (a *app) course() *course { return a.cur.Load() }

// reload rebuilds the snapshot from MongoDB.
func (a *app) reload(ctx context.Context) error {
	var meta metaDoc
	if err := a.db.Collection("meta").FindOne(ctx, bson.M{"_id": metaID}).Decode(&meta); err != nil {
		return err
	}
	var tracks []trackDoc
	cur, err := a.db.Collection("tracks").Find(ctx, bson.M{})
	if err == nil {
		err = cur.All(ctx, &tracks)
	}
	if err != nil {
		return err
	}
	var docs []missionDoc
	cur, err = a.db.Collection("missions").Find(ctx, bson.M{})
	if err == nil {
		err = cur.All(ctx, &docs)
	}
	if err != nil {
		return err
	}
	c, err := buildCourse(meta.Version, meta.Modes, tracks, docs)
	if err != nil {
		return err
	}
	a.cur.Store(c)
	return nil
}

// watchCourse picks up curriculum changes made elsewhere (a restore, or a second API instance).
func (a *app) watchCourse(ctx context.Context) {
	tick := time.NewTicker(15 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			var meta metaDoc
			err := a.db.Collection("meta").FindOne(ctx, bson.M{"_id": metaID}).Decode(&meta)
			if err != nil {
				log.Printf("curriculum check failed: %v", err)
				continue
			}
			if meta.Version != a.course().Version {
				if err := a.reload(ctx); err != nil {
					log.Printf("curriculum reload failed: %v", err)
				}
			}
		}
	}
}

// ensureCurriculum loads the curriculum, seeding MongoDB from the bundled file on first start only.
// Later starts never overwrite what an administrator uploaded.
func (a *app) ensureCurriculum(ctx context.Context) error {
	n, err := a.db.Collection("meta").CountDocuments(ctx, bson.M{"_id": metaID})
	if err != nil {
		return err
	}
	if n > 0 {
		return a.reload(ctx)
	}
	data, err := os.ReadFile("curriculum.json")
	if err != nil {
		return err
	}
	up, err := parseUpload(data)
	if err != nil {
		return fmt.Errorf("bundled curriculum: %w", err)
	}
	p := planUpload(emptyCourse(), up)
	if len(p.Errors) > 0 {
		return fmt.Errorf("bundled curriculum is invalid: %v", p.Errors)
	}
	if len(p.Missions.Added) == 0 {
		return errors.New("bundled curriculum is empty")
	}
	if err := a.applyPlan(ctx, p, "seed", digest(data)); err != nil {
		return err
	}
	log.Printf("seeded curriculum: %d tracks, %d missions", len(p.Tracks.Added), len(p.Missions.Added))
	return nil
}

// kvStore is the shared cache. Redis in production, a fake in tests.
type kvStore interface {
	Get(ctx context.Context, key string) (string, error)
	Set(ctx context.Context, key, value string, ttl time.Duration) error
}

type redisKV struct{ c *redis.Client }

func (r redisKV) Get(ctx context.Context, key string) (string, error) {
	return r.c.Get(ctx, key).Result()
}
func (r redisKV) Set(ctx context.Context, key, value string, ttl time.Duration) error {
	return r.c.Set(ctx, key, value, ttl).Err()
}

// catalogJSON is cache-aside on the curriculum version: a new version is a new key, so an upload
// invalidates the cache without deleting anything. A Redis outage falls back to the in-memory snapshot.
func (a *app) catalogJSON(ctx context.Context) string {
	c := a.course()
	key := "catalog:" + c.Version
	data, err := a.kv.Get(ctx, key)
	if err == nil {
		return data
	}
	if !errors.Is(err, redis.Nil) {
		log.Printf("cache read failed, using in-memory catalog: %v", err)
	}
	if err := a.kv.Set(ctx, key, c.Catalog, time.Hour); err != nil {
		log.Printf("cache write failed: %v", err)
	}
	return c.Catalog
}

func (a *app) catalog(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(a.catalogJSON(r.Context())))
}
