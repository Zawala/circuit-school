// Package accounts decides who may sign in and who is an administrator.
package accounts

import (
	"net/http"
	"slices"
	"strings"

	"go.laravel.com/web"

	"app/models"
)

// Policy comes from ADMIN_EMAIL and GOOGLE_WORKSPACE_DOMAINS.
type Policy struct {
	AdminEmail string
	Domains    []string
}

func NewPolicy(adminEmail, domains string) Policy {
	return Policy{
		AdminEmail: strings.ToLower(strings.TrimSpace(adminEmail)),
		Domains:    strings.FieldsFunc(strings.ToLower(domains), func(r rune) bool { return r == ',' || r == ' ' }),
	}
}

// RoleFor is the role a new account gets. Only the exact configured address becomes an administrator,
// and with no ADMIN_EMAIL nobody does.
func (p Policy) RoleFor(email string) string {
	if p.AdminEmail != "" && strings.EqualFold(strings.TrimSpace(email), p.AdminEmail) {
		return models.RoleAdmin
	}
	return models.RoleLearner
}

// Allows applies the optional Workspace domain allowlist to a verified Google account. hostedDomain is
// Google's "hd" claim, which personal accounts don't have. The configured administrator is always let in.
func (p Policy) Allows(email, hostedDomain string) bool {
	if len(p.Domains) == 0 || p.RoleFor(email) == models.RoleAdmin {
		return true
	}
	return slices.Contains(p.Domains, strings.ToLower(hostedDomain))
}

// Admin lets only administrators through. It must run behind auth.Authenticate.
type Admin struct{}

func (Admin) Handle(r *web.Request, next web.Next) *web.Response {
	if user := models.CurrentUser(r); user == nil || !user.IsAdmin() {
		return web.Abort(http.StatusForbidden)
	}
	return next(r)
}
