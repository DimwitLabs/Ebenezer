package server

import "testing"

func TestWeakPasswordsAreTurnedAway(t *testing.T) {
	for _, c := range []struct {
		password string
		ok       bool
	}{
		{"short1!", false},
		{"onlyletterslong", false},
		{"1234567890123", false},
		{"!!!!!!!!!!!!", false},
		{"ledger-keeper", true},
		{"slow and steady", true},
		{"counting4coins", true},
		{"Ab3d-efGh5-jkm", true},
		{"priya2024!xyz", false},
		{"Sharma-books", false},
		{"psharma88xx", false},
	} {
		got := weak(c.password, "psharma88@example.com", "Priya Sharma") == ""
		if got != c.ok {
			t.Errorf("%q: allowed %v, want %v (%s)", c.password, got, c.ok, weak(c.password, "psharma88@example.com", "Priya Sharma"))
		}
	}
}
