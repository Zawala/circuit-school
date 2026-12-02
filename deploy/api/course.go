package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/redis/go-redis/v9"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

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

func (a *app) loadCourse(ctx context.Context) error {
	data, err := os.ReadFile("curriculum.json")
	if err != nil {
		return err
	}
	var c struct {
		Tracks        json.RawMessage
		Modes         []string
		Missions      []mission
		TopicReadings map[string][][]string
	}
	if err = json.Unmarshal(data, &c); err != nil {
		return err
	}
	if len(c.Missions) == 0 {
		return fmt.Errorf("curriculum is empty")
	}
	a.version = digest(data)
	a.missions = make(map[string]mission)
	entries := make([]summary, 0, len(c.Missions))
	for _, m := range c.Missions {
		m.Count = len(m.Questions)
		m.CaseStudy = len(m.Readings) > 0
		if !m.CaseStudy {
			m.Readings = c.TopicReadings[m.Topic]
		}
		a.missions[m.ID] = m
		entries = append(entries, m.summary)
	}
	public, err := json.Marshal(map[string]any{"tracks": c.Tracks, "modes": c.Modes, "missions": entries})
	if err != nil {
		return err
	}
	_, err = a.db.Collection("catalogs").UpdateOne(ctx, bson.M{"_id": a.version}, bson.M{"$setOnInsert": bson.M{"catalog": string(public)}}, options.UpdateOne().SetUpsert(true))
	return err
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

func (a *app) storedCatalog(ctx context.Context) (string, error) {
	var row struct{ Catalog string }
	err := a.db.Collection("catalogs").FindOne(ctx, bson.M{"_id": a.version}).Decode(&row)
	return row.Catalog, err
}

// catalogJSON is cache-aside: Redis first, MongoDB on a miss or a Redis outage.
func (a *app) catalogJSON(ctx context.Context) (string, error) {
	key := "catalog:" + a.version
	data, err := a.kv.Get(ctx, key)
	if err == nil {
		return data, nil
	}
	if !errors.Is(err, redis.Nil) {
		log.Printf("cache read failed, using MongoDB: %v", err)
	}
	if data, err = a.catalogs(ctx); err != nil {
		return "", err
	}
	if err := a.kv.Set(ctx, key, data, time.Hour); err != nil {
		log.Printf("cache write failed: %v", err)
	}
	return data, nil
}

func (a *app) catalog(w http.ResponseWriter, r *http.Request) {
	data, err := a.catalogJSON(r.Context())
	if err != nil {
		problem(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(data))
}
