package app

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/openrouter"
	"github.com/DimwitLabs/ebenezer/internal/seal"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

const perkPage = `<div>Menu: Another Card with 99% off</div><h2>About Summit Credit Card</h2><h2>Benefits</h2><ul><li>5% cashback, up to Rs. 1,000 a month<sup>7</sup></li><li>8 lounge visits</li></ul>`

func TestTidyPerksKeepsOnlyWhatThePageSays(t *testing.T) {
	var asked string
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		asked = string(b)
		reply := "```json\n" + `{"perks": [{"kind": "cashback", "text": "5% cashback, up to ₹1,000 a month"}, {"kind": "lounge", "text": "12 lounge visits a year"}, {"kind": "lounge", "text": "8 lounge visits"}, {"kind": "welcome", "text": "7 free nights"}, {"kind": "dining", "text": "Discounts at Zomato"}, {"kind": "other", "text": " "}]}` + "\n```"
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"role": "assistant", "content": reply}}}})
	}))
	defer ts.Close()
	got, err := tidyPerks(context.Background(), openrouter.Client{HTTP: ts.Client(), URL: ts.URL, Key: "k"}, "m", []byte(perkPage))
	if err != nil {
		t.Fatal(err)
	}
	want := []store.Perk{{Kind: "cashback", Text: "5% cashback, up to ₹1,000 a month"}, {Kind: "lounge", Text: "8 lounge visits"}}
	if !slices.Equal(got, want) {
		t.Errorf("got %+v", got)
	}
	if strings.Contains(asked, "Another Card") || !strings.Contains(asked, "5% cashback") {
		t.Errorf("the model was sent %s", asked)
	}
}

func TestPerksFromRefusesAReplyWithNothingToUse(t *testing.T) {
	for _, reply := range []string{"", "I could not read it", `{"perks": []}`, `{"perks": [{"text": "99 lounge visits"}]}`, `{"perks": "none"}`} {
		if got, err := perksFrom(reply, "8 lounge visits"); err == nil {
			t.Errorf("%q gave %+v", reply, got)
		}
	}
}

type fakeWeb func(*http.Request) (int, string)

func (f fakeWeb) RoundTrip(r *http.Request) (*http.Response, error) {
	code, body := f(r)
	return &http.Response{StatusCode: code, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
}

func TestOnlyAModelsPerksAreKeptAndOnlyWhereItMayBeUsed(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	box, _ := seal.New(strings.Repeat("k", seal.MinKey))
	a := New(st, Config{Seal: box})
	modelWorks, asked := false, 0
	real := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = real })
	http.DefaultTransport = fakeWeb(func(r *http.Request) (int, string) {
		switch {
		case r.URL.Host != "openrouter.ai" && strings.HasSuffix(r.URL.Path, "/summit-credit-card/"):
			return 200, perkPage
		case r.URL.Host != "openrouter.ai":
			return 200, `<a href="/first-bank/credit-card/"><a href="/first-bank/summit-credit-card/">`
		case modelWorks:
			return 200, `{"choices": [{"message": {"role": "assistant", "content": "{\"perks\": [{\"kind\": \"lounge\", \"text\": \"8 lounge visits\"}]}"}}]}`
		}
		return 402, `{"error": {"message": "no credit"}}`
	})
	p := &store.Portfolio{Settings: store.DefaultPortfolioSettings()}
	look := func(again, may bool) store.CardPerks {
		t.Helper()
		c, err := a.CardPerks(ctx, p, "First Bank", "Summit", again, func() bool { asked++; return may })
		if err != nil || len(c.Perks) == 0 {
			t.Fatalf("%+v, %v", c, err)
		}
		return c
	}

	if c := look(false, true); c.ByAI || asked != 0 {
		t.Fatalf("without a key: %+v, limit used %d times", c, asked)
	}
	if err := a.SetSecret(ctx, OpenRouterKey, "k"); err != nil {
		t.Fatal(err)
	}
	if c := look(false, true); c.ByAI {
		t.Fatalf("a failed model is credited: %+v", c)
	}
	if c := look(false, false); c.ByAI {
		t.Fatalf("past the limit with nothing kept: %+v", c)
	}
	modelWorks = true
	if c := look(false, true); !c.ByAI || len(c.Perks) != 1 {
		t.Fatalf("a working model: %+v", c)
	}
	asked = 0
	if c := look(false, false); !c.ByAI || asked != 0 {
		t.Fatalf("kept perks were read again: %+v", c)
	}
	modelWorks = false
	if c := look(true, true); !c.ByAI {
		t.Fatalf("a failed second look lost the model's perks: %+v", c)
	}
	if c := look(true, false); !c.ByAI {
		t.Fatalf("past the limit, the model's perks were lost: %+v", c)
	}
	p.Settings.AI = "none"
	if c := look(false, true); c.ByAI {
		t.Fatalf("AI is off here, yet: %+v", c)
	}
	p.Settings.AI = store.AIAll
	if c := look(false, true); !c.ByAI {
		t.Fatalf("a portfolio without AI replaced the model's perks: %+v", c)
	}
}
