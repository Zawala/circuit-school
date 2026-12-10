// Package sociallogin signs learners in with Google, the only way to sign in.
package sociallogin

import (
	"cmp"
	"context"
	"errors"
	"net/http"
	"net/url"

	"go.laravel.com/auth"
	"go.laravel.com/auth/social"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/accounts"
	"app/models"
	"app/services"
)

func Redirect(r *web.Request) *web.Response {
	params := url.Values{"prompt": {"select_account"}}
	if domains := services.From(r).Accounts.Domains; len(domains) == 1 {
		// Only a hint for Google's account chooser; Callback enforces the allowlist.
		params.Set("hd", domains[0])
	}
	return social.RedirectWith(r, social.Google, social.Options{Params: params})
}

func Callback(r *web.Request) *web.Response {
	profile, err := social.User(r, social.Google)
	if errors.Is(err, social.ErrDenied) {
		inertia.Flash(r, "notice", "Sign-in was cancelled.")
		return web.Redirect("/")
	}
	if err != nil {
		return web.Fail(err)
	}

	email := profile.VerifiedEmail()
	if email == "" {
		inertia.Flash(r, "notice", "Google couldn't confirm your email address, so you can't sign in with that account.")
		return web.Redirect("/")
	}
	policy := services.From(r).Accounts
	hostedDomain, _ := profile.Raw["hd"].(string)
	if !policy.Allows(email, hostedDomain) {
		return web.Abortf(http.StatusForbidden, "This Google account's organization is not allowed to sign in.")
	}

	user, err := findOrCreateUser(r, profile, email, policy)
	if err != nil {
		return web.Fail(err)
	}
	if err := auth.Login(r, user, true); err != nil {
		return web.Fail(err)
	}
	return auth.RedirectIntended("/")
}

// findOrCreateUser matches a returning learner by their Google ID, which survives an email change, and keeps
// their name and email current. The role is only set when the account is created.
func findOrCreateUser(ctx context.Context, profile *social.Profile, email string, policy accounts.Policy) (*models.User, error) {
	name := cmp.Or(profile.Name, email)
	user, err := model.Query[models.User]().
		Where("provider", "=", profile.Provider).
		Where("provider_id", "=", profile.ID).
		First(ctx)
	if err == nil {
		if user.Name != name || user.Email != email {
			err = model.Update(ctx, &user, db.Values{"name": name, "email": email})
		}
		return &user, err
	}
	if !db.IsNotFound(err) {
		return nil, err
	}

	// No passwords exist, so an account found by its verified email can be linked safely.
	user, err = model.Query[models.User]().Where("email", "=", email).First(ctx)
	if err == nil {
		err = model.Update(ctx, &user, db.Values{"provider": profile.Provider, "provider_id": profile.ID, "name": name})
		return &user, err
	}
	if !db.IsNotFound(err) {
		return nil, err
	}

	now := date.Now(ctx)
	user = models.User{
		Name:            name,
		Email:           email,
		Role:            policy.RoleFor(email),
		EmailVerifiedAt: &now,
		Provider:        &profile.Provider,
		ProviderID:      &profile.ID,
	}
	return &user, model.Create(ctx, &user)
}
