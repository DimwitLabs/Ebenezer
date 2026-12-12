package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/DimwitLabs/ebenezer/internal/app"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

func TestNewTokenKeepsOnlyAHashAndATail(t *testing.T) {
	token, hash, tail, err := newToken()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(token, "ebz_") || len(token) != 4+64 {
		t.Fatalf("token %q: want ebz_ and 32 bytes of hex", token)
	}
	if !bytes.Equal(hash, sha([]byte(token))) || len(hash) != 32 {
		t.Fatal("hash is not the SHA-256 of the token")
	}
	if tail != token[len(token)-4:] {
		t.Fatalf("tail %q is not the token's last four", tail)
	}
	if other, _, _, _ := newToken(); other == token {
		t.Fatal("two tokens came out the same")
	}
}

func TestBearerToken(t *testing.T) {
	for header, want := range map[string]string{
		"Bearer ebz_abc":  "ebz_abc",
		"bearer ebz_abc":  "ebz_abc",
		"Bearer  ebz_abc": "ebz_abc",
		"Bearer ebz_":     "",
		"Bearer abc":      "",
		"Basic ebz_abc":   "",
		"ebz_abc":         "",
		"":                "",
	} {
		if got, _ := bearerToken(header); got != want {
			t.Errorf("%q: got %q, want %q", header, got, want)
		}
	}
}

func TestExpired(t *testing.T) {
	now := time.Now()
	past, future := now.Add(-time.Second), now.Add(time.Hour)
	if expired(&store.APIToken{}, now) || expired(&store.APIToken{ExpiresAt: &future}, now) || !expired(&store.APIToken{ExpiresAt: &past}, now) {
		t.Fatal("a token ends only once its last moment has passed")
	}
}

func TestScope(t *testing.T) {
	mine := []store.Portfolio{{ID: "a", Slug: "family"}, {ID: "b", Slug: "parents"}}
	// "gone" is a portfolio the person has since left; the token still lists it.
	tok := &store.APIToken{Portfolios: []string{"a", "gone"}}
	status := func(err error) int {
		if ae, ok := err.(*apiError); ok {
			return ae.status
		}
		return 0
	}
	readable, p, err := scope(tok, mine, "")
	if err != nil || p != nil || len(readable) != 1 || readable[0].ID != "a" {
		t.Fatalf("list: %v %v %v", readable, p, err)
	}
	if _, p, err := scope(tok, mine, "family"); err != nil || p == nil || p.ID != "a" {
		t.Fatalf("in scope: %v %v", p, err)
	}
	if _, _, err := scope(tok, mine, "parents"); status(err) != http.StatusForbidden {
		t.Fatalf("outside the token's list: %v", err)
	}
	if _, _, err := scope(tok, mine, "gone"); status(err) != http.StatusNotFound {
		t.Fatalf("no longer theirs: %v", err)
	}
}

func TestCategoriesOfAMonth(t *testing.T) {
	day := func(s string) time.Time { d, _ := time.Parse(dayLayout, s); return d }
	cats, total, count := v1CategoriesOf([]store.Spend{
		{Day: day("2026-12-01"), Amount: 100, Category: "Food"},
		{Day: day("2026-12-09"), Amount: 900, Category: "Rent"},
		{Day: day("2026-12-31"), Amount: 50, Category: "Food"},
		{Day: day("2026-11-30"), Amount: 7, Category: "Food"},
	}, day("2026-12-01"))
	if total != 1050 || count != 3 || len(cats) != 2 || cats[0] != (v1Category{"Rent", 900, 1}) || cats[1] != (v1Category{"Food", 150, 2}) {
		t.Fatalf("got %v, total %v, count %d", cats, total, count)
	}
}

// These are refused before the database is asked anything, so they need none.
func TestV1RefusesWritesAndTokenlessReads(t *testing.T) {
	ts := httptest.NewServer(New(&app.App{}, Config{}, fstest.MapFS{}).Handler())
	defer ts.Close()
	for _, method := range []string{"POST", "PUT", "PATCH", "DELETE"} {
		if got, body := bearer(t, ts, method, "/api/v1/portfolios/family/summary", "ebz_abc"); got != http.StatusMethodNotAllowed || body["error"] == nil {
			t.Fatalf("%s: %d %v", method, got, body)
		}
	}
	for _, path := range []string{"/api/v1/portfolios", "/api/v1/portfolios/family/holdings"} {
		req, _ := http.NewRequest("GET", ts.URL+path, nil)
		req.AddCookie(&http.Cookie{Name: sessionCookie, Value: "a-session"})
		req.Header.Set("Authorization", "Basic abc")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != http.StatusUnauthorized {
			t.Fatalf("GET %s without a token: %d", path, res.StatusCode)
		}
	}
	if got, _ := bearer(t, ts, "GET", "/api/v1/nothing", "ebz_abc"); got != http.StatusNotFound {
		t.Fatalf("unknown endpoint: %d", got)
	}
}

// bearer calls /api/v1 with a token and no cookie, and returns the status and the decoded body.
func bearer(t *testing.T, ts *httptest.Server, method, path, token string) (int, map[string]any) {
	t.Helper()
	req, _ := http.NewRequest(method, ts.URL+path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body := map[string]any{}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		t.Fatalf("%s %s: body is not JSON: %v", method, path, err)
	}
	return res.StatusCode, body
}

type madeToken struct {
	ID    string `json:"id"`
	Token string `json:"token"`
	Tail  string `json:"tail"`
}

func TestAPITokens(t *testing.T) {
	ts := newTestServer(t)
	c, pid, secs := setUp(t, ts)
	var other portfolio
	c.must(http.StatusCreated, "POST", "/api/portfolios", map[string]any{"name": "Parents"}, &other)
	c.must(http.StatusCreated, "POST", "/api/sections/"+secs["savings"]+"/rows", map[string]any{"account": "HDFC", "balance": 5000}, nil)

	c.must(http.StatusBadRequest, "POST", "/api/me/api/tokens", map[string]any{"name": "No scope", "portfolios": []string{}}, nil)
	c.must(http.StatusBadRequest, "POST", "/api/me/api/tokens", map[string]any{"name": "Not mine", "portfolios": []string{store.NewID()}}, nil)
	c.must(http.StatusBadRequest, "POST", "/api/me/api/tokens", map[string]any{"name": "Past", "portfolios": []string{pid}, "expires": "2020-01-01"}, nil)
	var tok madeToken
	c.must(http.StatusCreated, "POST", "/api/me/api/tokens", map[string]any{"name": "Dashboard", "portfolios": []string{pid}}, &tok)
	if !strings.HasPrefix(tok.Token, "ebz_") || !strings.HasSuffix(tok.Token, tok.Tail) {
		t.Fatalf("made %+v", tok)
	}

	want := func(status int, method, path, token string) map[string]any {
		t.Helper()
		got, body := bearer(t, ts, method, path, token)
		if got != status {
			t.Fatalf("%s %s: status %d, want %d (%v)", method, path, got, status, body)
		}
		if status >= 400 && body["error"] == nil {
			t.Fatalf("%s %s: no error in %v", method, path, body)
		}
		return body
	}

	// Off by default: a good token is refused until its owner turns API access on.
	want(http.StatusUnauthorized, "GET", "/api/v1/portfolios", tok.Token)
	c.must(http.StatusOK, "PUT", "/api/me/api", map[string]bool{"enabled": true}, nil)

	list := want(http.StatusOK, "GET", "/api/v1/portfolios", tok.Token)
	if ps := list["portfolios"].([]any); len(ps) != 1 || ps[0].(map[string]any)["slug"] != "family" {
		t.Fatalf("portfolios: %v", list)
	}
	sum := want(http.StatusOK, "GET", "/api/v1/portfolios/family/summary", tok.Token)
	if sum["netWorth"] != 5000.0 || len(sum["sections"].([]any)) != 3 {
		t.Fatalf("summary: %v", sum)
	}
	if hs := want(http.StatusOK, "GET", "/api/v1/portfolios/family/holdings", tok.Token)["holdings"].([]any); len(hs) != 1 || hs[0].(map[string]any)["value"] != 5000.0 {
		t.Fatalf("holdings: %v", hs)
	}
	if e := want(http.StatusOK, "GET", "/api/v1/portfolios/family/expenses?month=2026-12", tok.Token); e["month"] != "2026-12" || e["categories"] == nil || e["cards"] == nil {
		t.Fatalf("expenses: %v", e)
	}
	want(http.StatusBadRequest, "GET", "/api/v1/portfolios/family/expenses?month=December", tok.Token)
	if n := want(http.StatusOK, "GET", "/api/v1/portfolios/family/news?verdict=signal", tok.Token); n["items"] == nil {
		t.Fatalf("news: %v", n)
	}
	if n := want(http.StatusOK, "GET", "/api/v1/portfolios/family/note", tok.Token); len(n["lines"].([]any)) == 0 {
		t.Fatalf("note: %v", n)
	}

	want(http.StatusUnauthorized, "GET", "/api/v1/portfolios", "")
	want(http.StatusUnauthorized, "GET", "/api/v1/portfolios", "ebz_"+strings.Repeat("0", 64))
	want(http.StatusForbidden, "GET", "/api/v1/portfolios/parents/summary", tok.Token)
	want(http.StatusNotFound, "GET", "/api/v1/portfolios/nobody/summary", tok.Token)
	want(http.StatusNotFound, "GET", "/api/v1/users", tok.Token)
	for _, method := range []string{"POST", "PUT", "PATCH", "DELETE"} {
		want(http.StatusMethodNotAllowed, method, "/api/v1/portfolios/family/summary", tok.Token)
	}

	// A token opens nothing outside /api/v1, and a signed-in session opens nothing inside it.
	want(http.StatusUnauthorized, "GET", "/api/portfolios", tok.Token)
	if got := c.do("GET", "/api/v1/portfolios", nil, nil); got != http.StatusUnauthorized {
		t.Fatalf("a session cookie opened /api/v1: %d", got)
	}

	var access struct {
		Enabled bool `json:"enabled"`
		Tokens  []struct {
			ID         string     `json:"id"`
			Tail       string     `json:"tail"`
			LastUsedAt *time.Time `json:"lastUsedAt"`
		} `json:"tokens"`
	}
	c.must(http.StatusOK, "GET", "/api/me/api", nil, &access)
	if !access.Enabled || len(access.Tokens) != 1 || access.Tokens[0].Tail != tok.Tail || access.Tokens[0].LastUsedAt == nil {
		t.Fatalf("access: %+v", access)
	}

	// Leaving the portfolio closes it to the token, whatever the token was made to read.
	var beeUser struct {
		ID string `json:"id"`
	}
	c.must(http.StatusCreated, "POST", "/api/users", map[string]any{"email": "b@example.com", "name": "Bee", "password": "another horse battery"}, &beeUser)
	bee := newClient(t, ts)
	bee.firstSignIn("b@example.com", "another horse battery")
	c.must(http.StatusOK, "PUT", "/api/portfolios/"+pid+"/members/"+beeUser.ID, nil, nil)
	var hers madeToken
	bee.must(http.StatusCreated, "POST", "/api/me/api/tokens", map[string]any{"name": "Hers", "portfolios": []string{pid}}, &hers)
	bee.must(http.StatusOK, "PUT", "/api/me/api", map[string]bool{"enabled": true}, nil)
	want(http.StatusOK, "GET", "/api/v1/portfolios/family/summary", hers.Token)
	// One person's token is not another's to revoke.
	bee.must(http.StatusNotFound, "DELETE", "/api/me/api/tokens/"+tok.ID, nil, nil)
	c.must(http.StatusOK, "DELETE", "/api/portfolios/"+pid+"/members/"+beeUser.ID, nil, nil)
	want(http.StatusNotFound, "GET", "/api/v1/portfolios/family/summary", hers.Token)

	var short madeToken
	c.must(http.StatusCreated, "POST", "/api/me/api/tokens", map[string]any{"name": "Short", "portfolios": []string{pid}, "expires": time.Now().AddDate(0, 0, 2).Format(dayLayout)}, &short)
	want(http.StatusOK, "GET", "/api/v1/portfolios", short.Token)

	c.must(http.StatusOK, "PUT", "/api/me/api", map[string]bool{"enabled": false}, nil)
	want(http.StatusUnauthorized, "GET", "/api/v1/portfolios/family/summary", tok.Token)
	c.must(http.StatusOK, "PUT", "/api/me/api", map[string]bool{"enabled": true}, nil)
	want(http.StatusOK, "GET", "/api/v1/portfolios", tok.Token)
	c.must(http.StatusOK, "DELETE", "/api/me/api/tokens/"+tok.ID, nil, nil)
	want(http.StatusUnauthorized, "GET", "/api/v1/portfolios", tok.Token)
}

func TestAnEndedTokenIsRefused(t *testing.T) {
	ts := newTestServer(t)
	c, pid, _ := setUp(t, ts)
	c.must(http.StatusOK, "PUT", "/api/me/api", map[string]bool{"enabled": true}, nil)
	var tok madeToken
	c.must(http.StatusCreated, "POST", "/api/me/api/tokens", map[string]any{"name": "Short", "portfolios": []string{pid}, "expires": time.Now().AddDate(0, 0, 1).Format(dayLayout)}, &tok)
	if got, _ := bearer(t, ts, "GET", "/api/v1/portfolios", tok.Token); got != http.StatusOK {
		t.Fatalf("before its last day: %d", got)
	}
	endToken(t, tok.Token)
	if got, body := bearer(t, ts, "GET", "/api/v1/portfolios", tok.Token); got != http.StatusUnauthorized {
		t.Fatalf("after its last day: %d %v", got, body)
	}
}

// endToken moves a token's last moment into the past; the API itself refuses to make one that has already ended.
// The test server keeps its schema's name to itself, so the token is found by its hash in whichever test schema holds it.
func endToken(t *testing.T, token string) {
	t.Helper()
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, os.Getenv("EBENEZER_TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	rows, err := conn.Query(ctx, `SELECT table_schema FROM information_schema.tables WHERE table_name = 'api_tokens' AND table_schema LIKE 'ebenezer_test_%'`)
	if err != nil {
		t.Fatal(err)
	}
	schemas, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	var ended int64
	for _, schema := range schemas {
		tag, err := conn.Exec(ctx, `UPDATE `+pgx.Identifier{schema}.Sanitize()+`.api_tokens SET expires_at = now() - interval '1 second' WHERE token_hash = $1`, sha([]byte(token)))
		if err != nil {
			t.Fatal(err)
		}
		ended += tag.RowsAffected()
	}
	if ended != 1 {
		t.Fatalf("ended %d tokens, want 1", ended)
	}
}
