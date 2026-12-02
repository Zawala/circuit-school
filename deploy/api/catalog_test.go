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

func catalogApp(kv *fakeKV, version, catalog string) *app {
	a := &app{kv: kv}
	a.cur.Store(&course{Version: version, Catalog: catalog})
	return a
}

func TestCatalogIsCachedPerCurriculumVersion(t *testing.T) {
	kv := &fakeKV{data: map[string]string{}}
	a := catalogApp(kv, "v1", `{"missions":["old"]}`)
	for i := 0; i < 3; i++ {
		if got := a.catalogJSON(context.Background()); got != `{"missions":["old"]}` {
			t.Fatalf("got %q", got)
		}
	}
	if kv.sets != 1 {
		t.Fatalf("expected one cache write for three reads, got %d", kv.sets)
	}
}

func TestNewVersionBypassesStaleCache(t *testing.T) {
	kv := &fakeKV{data: map[string]string{}}
	a := catalogApp(kv, "v1", `{"missions":["old"]}`)
	a.catalogJSON(context.Background())
	a.cur.Store(&course{Version: "v2", Catalog: `{"missions":["new"]}`})
	if got := a.catalogJSON(context.Background()); got != `{"missions":["new"]}` {
		t.Fatalf("an upload must show immediately, but the stale cache entry was served: %q", got)
	}
}

func TestCatalogStillServedWhenRedisIsDown(t *testing.T) {
	kv := &fakeKV{data: map[string]string{}, down: true}
	a := catalogApp(kv, "v1", `{"missions":[]}`)
	for i := 0; i < 2; i++ {
		if got := a.catalogJSON(context.Background()); got != `{"missions":[]}` {
			t.Fatalf("Redis outage broke the catalog: %q", got)
		}
	}
}
