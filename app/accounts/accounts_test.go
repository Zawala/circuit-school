package accounts

import "testing"

func TestOnlyTheConfiguredAdminBecomesAdmin(t *testing.T) {
	p := NewPolicy(" Boss@Example.com ", "")
	for email, want := range map[string]string{
		"boss@example.com":         "admin",
		" Boss@Example.com ":       "admin",
		"intern@example.com":       "learner",
		"boss@example.com.evil.io": "learner",
		"":                         "learner",
	} {
		if got := p.RoleFor(email); got != want {
			t.Errorf("%q: got %s want %s", email, got, want)
		}
	}
	if NewPolicy("", "").RoleFor("boss@example.com") != "learner" {
		t.Error("no ADMIN_EMAIL configured must never create an admin")
	}
}

func TestDomainAllowlist(t *testing.T) {
	p := NewPolicy("boss@gmail.com", "school.org, other.edu")
	cases := []struct {
		email, hd string
		want      bool
	}{
		{"x@school.org", "school.org", true},
		{"x@SCHOOL.org", "SCHOOL.org", true},
		{"x@other.edu", "other.edu", true},
		{"x@gmail.com", "", false},
		{"x@evil.org", "evil.org", false},
		{"boss@gmail.com", "", true}, // the admin is always allowed in
	}
	for _, c := range cases {
		if got := p.Allows(c.email, c.hd); got != c.want {
			t.Errorf("%s (hd %q): got %v want %v", c.email, c.hd, got, c.want)
		}
	}
	if !NewPolicy("", "").Allows("anyone@gmail.com", "") {
		t.Error("an empty allowlist must allow every verified account")
	}
}
