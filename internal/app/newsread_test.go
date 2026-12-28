package app

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/openrouter"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

func TestReadPromptSendsOnlySignalStories(t *testing.T) {
	items := []store.NewsItem{
		{Title: "HDFC Bank approves 1:1 bonus", Scrips: []string{"HDFCBANK"}, Verdict: "signal", Reason: "Changes your share count.", Snippet: "snippet stays home", Link: "https://example.com/a"},
		{Title: "3 stocks to buy now", Scrips: []string{"ITC"}, Verdict: "humbug", Reason: "A shopping list."},
		{Title: "AGM held last month", Scrips: []string{"TCS"}, Verdict: "stale"},
		{Title: "Not judged yet", Scrips: []string{"INFY"}},
	}
	system, user, signal, noise := readPrompt("You are Ebenezer.", "Keep it short.", items)
	if signal != 1 || noise != 2 {
		t.Fatalf("signal, noise = %d, %d; want 1, 2", signal, noise)
	}
	if !strings.Contains(user, "  HDFC Bank approves 1:1 bonus (HDFCBANK): Changes your share count.\n") || !strings.Contains(user, "2 other stories were judged noise") {
		t.Fatalf("user message = %q", user)
	}
	for _, kept := range []string{"3 stocks to buy", "AGM held", "Not judged", "snippet stays home", "example.com"} {
		if strings.Contains(user, kept) || strings.Contains(system, kept) {
			t.Errorf("%q was sent to the model", kept)
		}
	}
	if !strings.HasPrefix(system, "You are Ebenezer.\n") || !strings.Contains(system, "Keep it short.") || !strings.Contains(system, "** **") || !strings.Contains(system, "Never advise buying or selling") {
		t.Fatalf("system message = %q", system)
	}
	if _, _, signal, _ := readPrompt("p", "", make([]store.NewsItem, 3)); signal != 0 {
		t.Fatalf("unjudged stories counted as signal: %d", signal)
	}
}

func TestReadPromptCapsTheStories(t *testing.T) {
	items := make([]store.NewsItem, readStories+5)
	for i := range items {
		items[i] = store.NewsItem{Title: "Story", Verdict: "signal"}
	}
	_, user, signal, _ := readPrompt("p", "", items)
	if signal != readStories || strings.Count(user, "  Story") != readStories {
		t.Fatalf("signal = %d, lines = %d", signal, strings.Count(user, "  Story"))
	}
}

func TestWriteReadIsOneParagraph(t *testing.T) {
	reply := "**HDFC Bank**'s bonus doubles your shares.\n\nThe rest is noise.\n"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []map[string]any{{"message": map[string]any{"content": reply}}}})
	}))
	t.Cleanup(srv.Close)
	c := openrouter.Client{HTTP: srv.Client(), URL: srv.URL, Key: "test"}
	got, err := writeRead(context.Background(), c, "m", "system", "user")
	if err != nil || got != "**HDFC Bank**'s bonus doubles your shares. The rest is noise." {
		t.Fatalf("read = %q, %v", got, err)
	}
	reply = "Your holding in [COMPANY_NAME] is fine."
	if got, err := writeRead(context.Background(), c, "m", "system", "user"); err == nil {
		t.Fatalf("a redacted read was kept: %q", got)
	}
}

// An App with no store panics the moment it reads a key or a story, so returning quietly shows the level stopped it first.
func TestNoNewsReadBelowTheAllLevel(t *testing.T) {
	a := &App{}
	for _, level := range []string{store.AIOff, store.AIAsk} {
		p := &store.Portfolio{Settings: store.PortfolioSettings{AI: level}}
		if err := a.writeNewsRead(context.Background(), p); err != nil {
			t.Fatalf("level %q: %v", level, err)
		}
		if d, err := a.NewsRead(context.Background(), p); d != nil || err != nil {
			t.Fatalf("level %q showed a read: %+v, %v", level, d, err)
		}
	}
}

func TestAReadNeverStopsMidSentence(t *testing.T) {
	for in, want := range map[string]string{
		"**NMDC** paid less dividend than in 2024. **L&T**'s AI comp": "**NMDC** paid less dividend than in 2024.",
		"One whole sentence. And another one.":                        "One whole sentence. And another one.",
		"12 other stories were noise (mostly filings)":                "12 other stories were noise (mostly filings)",
		"No sentence end at all":                                      "No sentence end at all",
		"":                                                            "",
	} {
		if got := wholeSentences(in); got != want {
			t.Errorf("wholeSentences(%q) = %q, want %q", in, got, want)
		}
	}
}
