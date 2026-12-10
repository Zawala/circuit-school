package feature_test

import (
	"testing"

	"go.laravel.com/auth/social"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func googleProfile(id, email string) *social.Profile {
	return &social.Profile{ID: id, Name: "Ada Lovelace", Email: email, EmailVerified: true}
}

func TestANewLearnerSignsUpWithGoogle(t *testing.T) {
	client := tests.New(t)
	google := client.FakeSocial(social.Google, googleProfile("g-1", "ada@example.com"))

	google.Get("/login").AssertRedirect("https://social.fake/google/authorize")
	google.Get("/auth/google/callback").AssertRedirect("/").AssertAuthenticated()

	client.AssertDatabaseHas("users", db.Values{"email": "ada@example.com", "provider": "google", "provider_id": "g-1", "role": "learner"})
	client.Get("/").AssertOK().AssertProp("auth.user.email", "ada@example.com")
}

func TestTheConfiguredAdminBecomesAdmin(t *testing.T) {
	client := tests.New(t, laraveltest.Env(map[string]string{"ADMIN_EMAIL": "Boss@Example.com"}))
	client.FakeSocial(social.Google, googleProfile("g-boss", "boss@example.com")).
		Get("/auth/google/callback").AssertRedirect("/")

	client.AssertDatabaseHas("users", db.Values{"email": "boss@example.com", "role": "admin"})
	client.Get("/admin").AssertOK().AssertInertia("Admin/Overview")
}

func TestOnlyAdminsOpenTheAdminArea(t *testing.T) {
	client := tests.New(t)
	learner := client.Create(factories.User)

	client.Get("/admin").AssertRedirect("/login")
	client.ActingAs(&learner).Get("/admin").AssertStatus(403)
}

func TestAReturningLearnerIsMatchedByGoogleID(t *testing.T) {
	client := tests.New(t, laraveltest.Env(map[string]string{"ADMIN_EMAIL": "new@example.com"}))
	google := social.Google
	providerID := "g-7"
	existing := client.Create(factories.User, func(u *models.User) {
		u.Email, u.Provider, u.ProviderID = "old@example.com", &google, &providerID
	})

	client.FakeSocial(social.Google, googleProfile("g-7", "new@example.com")).
		Get("/auth/google/callback").AssertAuthenticatedAs(&existing)

	user, err := model.Find[models.User](client.Context(), existing.ID)
	if err != nil {
		t.Fatal(err)
	}
	if user.Email != "new@example.com" || user.Name != "Ada Lovelace" {
		t.Errorf("profile not refreshed: %+v", user)
	}
	if user.Role != models.RoleLearner {
		t.Error("an existing account must keep its role; ADMIN_EMAIL only applies when an account is created")
	}
}

func TestAnUnverifiedGoogleEmailCannotSignIn(t *testing.T) {
	client := tests.New(t)
	profile := googleProfile("g-2", "maybe@example.com")
	profile.EmailVerified = false

	client.FakeSocial(social.Google, profile).Get("/auth/google/callback").AssertRedirect("/").AssertGuest()
	client.AssertDatabaseMissing("users", db.Values{"email": "maybe@example.com"})
}

func TestTheWorkspaceAllowlistIsEnforced(t *testing.T) {
	client := tests.New(t, laraveltest.Env(map[string]string{"GOOGLE_WORKSPACE_DOMAINS": "school.org"}))

	outsider := googleProfile("g-3", "x@evil.org")
	outsider.Raw = map[string]any{"hd": "evil.org"}
	client.FakeSocial(social.Google, outsider).Get("/auth/google/callback").AssertStatus(403).AssertGuest()

	personal := googleProfile("g-4", "x@gmail.com")
	client.FakeSocial(social.Google, personal).Get("/auth/google/callback").AssertStatus(403)

	member := googleProfile("g-5", "x@school.org")
	member.Raw = map[string]any{"hd": "school.org"}
	client.FakeSocial(social.Google, member).Get("/auth/google/callback").AssertRedirect("/").AssertAuthenticated()
}

func TestACancelledSignInReturnsHome(t *testing.T) {
	client := tests.New(t)

	client.FakeSocialDenied(social.Google).Get("/auth/google/callback").AssertRedirect("/").AssertGuest()
}

func TestSigningOut(t *testing.T) {
	client := tests.New(t)
	google := client.FakeSocial(social.Google, googleProfile("g-6", "out@example.com"))
	google.Get("/auth/google/callback").AssertAuthenticated()

	client.Post("/logout", nil).AssertRedirect("/").AssertGuest()
	client.Get("/admin").AssertRedirect("/login")
}

func TestCrossSiteWritesAreRefused(t *testing.T) {
	client := tests.New(t)
	learner := client.Create(factories.User)

	client.ActingAs(&learner).WithHeader("Sec-Fetch-Site", "cross-site").Post("/logout", nil).AssertStatus(403).AssertSee("CSRF token mismatch")
}
