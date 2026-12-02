package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/redis/go-redis/v9"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

type app struct {
	db         *mongo.Database
	kv         kvStore
	cur        atomic.Pointer[course]
	origin     string
	adminEmail string
	secure     bool
	oauth      oauth2.Config
	verifier   *oidc.IDTokenVerifier
	domains    []string
}

func required(key string) string {
	value := os.Getenv(key)
	if value == "" {
		log.Fatalf("missing %s", key)
	}
	return value
}

func randomToken() string {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(raw[:])
}

func digest(input []byte) string {
	sum := sha256.Sum256(input)
	return hex.EncodeToString(sum[:])
}

func respond(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Print(err)
	}
}

func problem(w http.ResponseWriter, err error) {
	log.Printf("request failed: %v", err)
	http.Error(w, "Service temporarily unavailable", 503)
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "healthcheck" {
		client := http.Client{Timeout: 3 * time.Second}
		resp, err := client.Get("http://127.0.0.1:8080/healthz")
		if err != nil || resp.StatusCode != 200 {
			os.Exit(1)
		}
		resp.Body.Close()
		return
	}
	origin := required("PUBLIC_ORIGIN")
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || u.User != nil || origin != u.Scheme+"://"+u.Host ||
		(u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1"))) {
		log.Fatal("PUBLIC_ORIGIN must be an HTTPS origin (HTTP allowed for localhost)")
	}
	root, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	dbUser := options.Credential{AuthSource: "circuit_school", Username: "circuit_app", Password: required("MONGO_APP_PASSWORD")}
	client, err := mongo.Connect(options.Client().ApplyURI("mongodb://mongo:27017").SetAuth(dbUser).SetServerSelectionTimeout(3 * time.Second))
	if err != nil {
		log.Fatal(err)
	}
	defer client.Disconnect(context.Background())
	cache := redis.NewClient(&redis.Options{Addr: "redis:6379", Password: required("REDIS_PASSWORD"), DialTimeout: 250 * time.Millisecond, ReadTimeout: 250 * time.Millisecond, WriteTimeout: 250 * time.Millisecond, MaxRetries: -1})
	defer cache.Close()
	clientID := required("GOOGLE_CLIENT_ID")
	const issuer = "https://accounts.google.com"
	a := &app{
		db: client.Database("circuit_school"), kv: redisKV{cache}, origin: origin, secure: u.Scheme == "https",
		adminEmail: strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_EMAIL"))),
		domains:    strings.FieldsFunc(strings.ToLower(os.Getenv("GOOGLE_WORKSPACE_DOMAINS")), func(r rune) bool { return r == ',' || r == ' ' }),
		oauth:      oauth2.Config{ClientID: clientID, ClientSecret: required("GOOGLE_CLIENT_SECRET"), RedirectURL: origin + "/auth/callback", Scopes: []string{"openid", "email", "profile"}, Endpoint: google.Endpoint},
		verifier:   oidc.NewVerifier(issuer, oidc.NewRemoteKeySet(root, "https://www.googleapis.com/oauth2/v3/certs"), &oidc.Config{ClientID: clientID}),
	}
	if err := a.initialize(root); err != nil {
		log.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		if err := client.Ping(r.Context(), nil); err != nil {
			http.Error(w, "Database unavailable", 503)
			return
		}
		w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("GET /auth/login", a.login)
	mux.HandleFunc("GET /auth/callback", a.callback)
	mux.HandleFunc("GET /api/catalog", a.catalog)
	mux.HandleFunc("GET /api/me", a.me)
	mux.HandleFunc("POST /api/logout", a.logout)
	mux.HandleFunc("GET /api/progress", a.auth(a.progress))
	mux.HandleFunc("POST /api/import", a.auth(a.importProgress))
	mux.HandleFunc("GET /api/admin/stats", a.auth(a.adminOnly(a.stats)))
	mux.HandleFunc("GET /api/admin/users", a.auth(a.adminOnly(a.adminUsers)))
	mux.HandleFunc("GET /api/admin/users/{id}", a.auth(a.adminOnly(a.adminUser)))
	mux.HandleFunc("POST /api/admin/curriculum", a.auth(a.adminOnly(a.uploadCurriculum)))
	mux.HandleFunc("GET /api/admin/curriculum/export", a.auth(a.adminOnly(a.exportCurriculum)))
	mux.HandleFunc("GET /api/admin/curriculum/example", a.auth(a.adminOnly(a.exampleCurriculum)))
	mux.HandleFunc("GET /api/admin/uploads", a.auth(a.adminOnly(a.uploadHistory)))
	mux.HandleFunc("POST /api/missions/{mission}/open", a.auth(a.open))
	mux.HandleFunc("POST /api/missions/{mission}/action", a.auth(a.action))
	server := &http.Server{Addr: ":8080", Handler: a.guard(mux), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		<-root.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		server.Shutdown(ctx)
	}()
	log.Print("Go API listening on :8080")
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

// guard applies headers, the same-origin rule for state-changing requests, and a request deadline.
func (a *app) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("Origin") != a.origin {
			http.Error(w, "Invalid request origin", 403)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (a *app) initialize(ctx context.Context) error {
	for _, name := range []string{"sessions", "logins"} {
		_, err := a.db.Collection(name).Indexes().CreateOne(ctx, mongo.IndexModel{Keys: bson.D{{Key: "expires", Value: 1}}, Options: options.Index().SetExpireAfterSeconds(0)})
		if err != nil {
			return err
		}
	}
	_, err := a.db.Collection("runs").Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{{Key: "user", Value: 1}, {Key: "mission", Value: 1}}, Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return err
	}
	if err := a.ensureCurriculum(ctx); err != nil {
		return err
	}
	go a.watchCourse(ctx)
	return nil
}
