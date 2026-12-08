package app

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/openrouter"
)

func TestTidyAsksAgainAfterBrokenJSON(t *testing.T) {
	replies := []string{`{"summary": "Fills it”, "code": "return rows"}`, `{"summary": "Fills it.", "steps": [], "code": "return rows"}`}
	asked := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []map[string]any{{"message": map[string]any{"content": replies[min(asked, 1)]}}}})
		asked++
	}))
	t.Cleanup(srv.Close)
	c := openrouter.Client{HTTP: srv.Client(), URL: srv.URL, Key: "test"}
	got, err := tidyReply(context.Background(), c, "m", 2500, []openrouter.Message{{Role: "user", Content: "tidy"}})
	if err != nil || got.Code != "return rows" || asked != 2 {
		t.Fatalf("got %+v, %v after %d asks", got, err, asked)
	}
}
