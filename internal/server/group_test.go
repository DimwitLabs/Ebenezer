package server

import "testing"

func TestGroupedPortfolioRoutes(t *testing.T) {
	const id = "0b7a6a3e-2f4d-4c1e-9a7b-1d2e3f4a5b6c"
	for sid, want := range map[string]bool{"group:" + id + ":" + id: true, "group:abc:" + id: false, "group:" + id: false, id: false} {
		if groupSectionID(sid) != want {
			t.Errorf("groupSectionID(%q) = %v", sid, !want)
		}
	}
	for path, want := range map[string]bool{"/spends": true, "/spends/x/paid": true, "/cards/import": true, "/categories/tidy": true, "/expenses/chat": true, "/ask": false, "/moves": false} {
		if groupedWrite(path) != want {
			t.Errorf("groupedWrite(%q) = %v", path, !want)
		}
	}
}
