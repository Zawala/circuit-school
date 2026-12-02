package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRegistrationRoleOnlyForConfiguredAdmin(t *testing.T) {
	a := &app{adminEmail: "boss@example.com"}
	for email, want := range map[string]string{
		"boss@example.com":         "admin",
		" Boss@Example.com ":       "admin",
		"intern@example.com":       "learner",
		"boss@example.com.evil.io": "learner",
		"":                         "learner",
	} {
		if got := a.registrationRole(email); got != want {
			t.Errorf("%q: got %s want %s", email, got, want)
		}
	}
	if (&app{}).registrationRole("boss@example.com") != "learner" {
		t.Error("no ADMIN_EMAIL configured must never create an admin")
	}
}

func TestDomainAllowlist(t *testing.T) {
	a := &app{adminEmail: "boss@gmail.com", domains: []string{"school.org"}}
	cases := []struct {
		id   identity
		want bool
	}{
		{identity{Email: "x@school.org", Domain: "school.org"}, true},
		{identity{Email: "x@SCHOOL.org", Domain: "SCHOOL.org"}, true},
		{identity{Email: "x@gmail.com"}, false},
		{identity{Email: "x@evil.org", Domain: "evil.org"}, false},
		{identity{Email: "boss@gmail.com"}, true}, // the admin is always allowed in
	}
	for _, c := range cases {
		if got := a.allowed(c.id); got != c.want {
			t.Errorf("%+v: got %v want %v", c.id, got, c.want)
		}
	}
	if !(&app{}).allowed(identity{Email: "anyone@gmail.com"}) {
		t.Error("an empty allowlist must allow every verified account")
	}
}

func TestGuardRequiresSameOriginForWrites(t *testing.T) {
	a := &app{origin: "https://school.example.com"}
	ok := a.guard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	for _, c := range []struct {
		method, origin string
		want           int
	}{
		{"GET", "", 204},
		{"POST", "https://school.example.com", 204},
		{"POST", "", 403},
		{"POST", "https://evil.example", 403},
		{"POST", "https://school.example.com.evil.example", 403},
		{"DELETE", "https://evil.example", 403},
	} {
		req := httptest.NewRequest(c.method, "/api/x", nil)
		if c.origin != "" {
			req.Header.Set("Origin", c.origin)
		}
		rec := httptest.NewRecorder()
		ok.ServeHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("%s origin=%q: got %d want %d", c.method, c.origin, rec.Code, c.want)
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s: responses must not be cached", c.method)
		}
	}
}
