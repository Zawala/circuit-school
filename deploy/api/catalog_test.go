package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

type fakeKV struct {
	data map[string]string
	down bool
	gets int
	sets int
}

func (f *fakeKV) Get(_ context.Context, key string) (string, error) {
	f.gets++
	if f.down {
		return "", errors.New("connection refused")
	}
	v, ok := f.data[key]
	if !ok {
		return "", redis.Nil
	}
	return v, nil
}
func (f *fakeKV) Set(_ context.Context, key, value string, _ time.Duration) error {
	f.sets++
	if f.down {
		return errors.New("connection refused")
	}
	f.data[key] = value
	return nil
}

func catalogApp(kv *fakeKV, reads *int) *app {
	return &app{version: "v1", kv: kv, catalogs: func(context.Context) (string, error) {
		*reads++
		return `{"missions":[]}`, nil
	}}
}

func TestCatalogIsReadFromMongoOnceThenCached(t *testing.T) {
	kv, reads := &fakeKV{data: map[string]string{}}, 0
	a := catalogApp(kv, &reads)
	for i := 0; i < 3; i++ {
		if got, err := a.catalogJSON(context.Background()); err != nil || got != `{"missions":[]}` {
			t.Fatalf("got %q, %v", got, err)
		}
	}
	if reads != 1 || kv.sets != 1 {
		t.Fatalf("expected one Mongo read and one cache write, got %d and %d", reads, kv.sets)
	}
}

func TestCatalogKeyIncludesCurriculumVersion(t *testing.T) {
	kv, reads := &fakeKV{data: map[string]string{}}, 0
	a := catalogApp(kv, &reads)
	a.catalogJSON(context.Background())
	a.version = "v2"
	a.catalogJSON(context.Background())
	if reads != 2 {
		t.Fatalf("a new curriculum version must not reuse the old cache entry (reads=%d)", reads)
	}
}

func TestCatalogStillServedWhenRedisIsDown(t *testing.T) {
	kv, reads := &fakeKV{data: map[string]string{}, down: true}, 0
	a := catalogApp(kv, &reads)
	for i := 0; i < 2; i++ {
		if got, err := a.catalogJSON(context.Background()); err != nil || got == "" {
			t.Fatalf("Redis outage broke the catalog: %q, %v", got, err)
		}
	}
	if reads != 2 {
		t.Fatalf("expected a Mongo read per request while Redis is down, got %d", reads)
	}
}

func TestCatalogFailsWhenBothStoresFail(t *testing.T) {
	kv := &fakeKV{data: map[string]string{}, down: true}
	a := &app{version: "v1", kv: kv, catalogs: func(context.Context) (string, error) { return "", errors.New("mongo down") }}
	if _, err := a.catalogJSON(context.Background()); err == nil {
		t.Fatal("expected an error")
	}
}
