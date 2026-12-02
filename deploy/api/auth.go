package main

import (
	"context"
	"crypto/subtle"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"golang.org/x/oauth2"
)

type identity struct {
	Subject  string `json:"sub"`
	Email    string `json:"email"`
	Name     string `json:"name"`
	Verified bool   `json:"email_verified"`
	Domain   string `json:"hd"`
}

type session struct{ User, Email, Name string }

func (a *app) cookieName(name string) string {
	if a.secure {
		return "__Host-" + name
	}
	return name
}
func (a *app) cookie(w http.ResponseWriter, name, value string, age int) {
	http.SetCookie(w, &http.Cookie{Name: a.cookieName(name), Value: value, Path: "/", HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteLaxMode, MaxAge: age})
}

// registrationRole is only consulted when an account is first created, so existing users are never promoted.
func (a *app) registrationRole(email string) string {
	if a.adminEmail != "" && strings.EqualFold(strings.TrimSpace(email), a.adminEmail) {
		return "admin"
	}
	return "learner"
}

// allowed applies the optional Workspace domain allowlist. The configured admin account is always let in.
func (a *app) allowed(u identity) bool {
	if len(a.domains) == 0 || a.registrationRole(u.Email) == "admin" {
		return true
	}
	return slices.Contains(a.domains, strings.ToLower(u.Domain))
}

func (a *app) isAdmin(ctx context.Context, user string) (bool, error) {
	var u struct{ Role string }
	err := a.db.Collection("users").FindOne(ctx, bson.M{"_id": user}).Decode(&u)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return false, nil
	}
	return u.Role == "admin", err
}

func (a *app) adminOnly(next func(http.ResponseWriter, *http.Request, string)) func(http.ResponseWriter, *http.Request, string) {
	return func(w http.ResponseWriter, r *http.Request, user string) {
		ok, err := a.isAdmin(r.Context(), user)
		if err != nil {
			problem(w, err)
			return
		}
		if !ok {
			http.Error(w, "Administrator access required", 403)
			return
		}
		next(w, r, user)
	}
}

func (a *app) login(w http.ResponseWriter, r *http.Request) {
	state, nonce, verifier := randomToken(), randomToken(), oauth2.GenerateVerifier()
	_, err := a.db.Collection("logins").InsertOne(r.Context(), bson.M{"_id": digest([]byte(state)), "nonce": nonce, "verifier": verifier, "expires": time.Now().Add(10 * time.Minute)})
	if err != nil {
		problem(w, err)
		return
	}
	a.cookie(w, "login", state, 600)
	http.Redirect(w, r, a.oauth.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier), oauth2.SetAuthURLParam("nonce", nonce)), http.StatusFound)
}
func (a *app) callback(w http.ResponseWriter, r *http.Request) {
	state := r.URL.Query().Get("state")
	cookie, err := r.Cookie(a.cookieName("login"))
	if err != nil || state == "" || subtle.ConstantTimeCompare([]byte(state), []byte(cookie.Value)) != 1 {
		http.Error(w, "Invalid sign-in state", 400)
		return
	}
	a.cookie(w, "login", "", -1)
	var pending struct{ Nonce, Verifier string }
	err = a.db.Collection("logins").FindOneAndDelete(r.Context(), bson.M{"_id": digest([]byte(state)), "expires": bson.M{"$gt": time.Now()}}).Decode(&pending)
	if errors.Is(err, mongo.ErrNoDocuments) {
		http.Error(w, "Sign-in expired", 400)
		return
	}
	if err != nil {
		problem(w, err)
		return
	}
	token, err := a.oauth.Exchange(r.Context(), r.URL.Query().Get("code"), oauth2.VerifierOption(pending.Verifier))
	if err != nil {
		http.Error(w, "Google sign-in failed", 401)
		return
	}
	raw, _ := token.Extra("id_token").(string)
	id, err := a.verifier.Verify(r.Context(), raw)
	if err != nil || id.Nonce != pending.Nonce {
		http.Error(w, "Invalid Google identity", 401)
		return
	}
	var user identity
	if err := id.Claims(&user); err != nil || !user.Verified || user.Subject == "" || user.Email == "" {
		http.Error(w, "Verified Google account required", 403)
		return
	}
	if !a.allowed(user) {
		http.Error(w, "Workspace domain is not allowed", 403)
		return
	}
	key := "google:" + user.Subject
	_, err = a.db.Collection("users").UpdateOne(r.Context(), bson.M{"_id": key}, bson.M{
		"$set":         bson.M{"email": user.Email, "name": user.Name},
		"$setOnInsert": bson.M{"role": a.registrationRole(user.Email), "created": time.Now()},
	}, options.UpdateOne().SetUpsert(true))
	if err != nil {
		problem(w, err)
		return
	}
	const age = 30 * 24 * time.Hour
	sid := randomToken()
	_, err = a.db.Collection("sessions").InsertOne(r.Context(), bson.M{"_id": digest([]byte(sid)), "user": key, "name": user.Name, "email": user.Email, "expires": time.Now().Add(age)})
	if err != nil {
		problem(w, err)
		return
	}
	a.cookie(w, "session", sid, int(age.Seconds()))
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func (a *app) current(r *http.Request) (session, error) {
	var s session
	c, err := r.Cookie(a.cookieName("session"))
	if err != nil {
		return s, mongo.ErrNoDocuments
	}
	err = a.db.Collection("sessions").FindOne(r.Context(), bson.M{"_id": digest([]byte(c.Value)), "expires": bson.M{"$gt": time.Now()}}).Decode(&s)
	return s, err
}
func (a *app) me(w http.ResponseWriter, r *http.Request) {
	s, err := a.current(r)
	if errors.Is(err, mongo.ErrNoDocuments) {
		respond(w, nil)
		return
	}
	if err != nil {
		problem(w, err)
		return
	}
	admin, err := a.isAdmin(r.Context(), s.User)
	if err != nil {
		problem(w, err)
		return
	}
	respond(w, map[string]any{"name": s.Name, "email": s.Email, "isAdmin": admin})
}
func (a *app) auth(next func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s, err := a.current(r)
		if errors.Is(err, mongo.ErrNoDocuments) {
			http.Error(w, "Sign in to continue", 401)
			return
		}
		if err != nil {
			problem(w, err)
			return
		}
		next(w, r, s.User)
	}
}
func (a *app) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(a.cookieName("session")); err == nil {
		_, err = a.db.Collection("sessions").DeleteOne(r.Context(), bson.M{"_id": digest([]byte(c.Value))})
		if err != nil {
			problem(w, err)
			return
		}
	}
	a.cookie(w, "session", "", -1)
	w.WriteHeader(http.StatusNoContent)
}
