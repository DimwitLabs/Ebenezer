package server

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/app"
	"github.com/DimwitLabs/ebenezer/internal/kinds"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

const (
	tokenPrefix = "ebz_"
	maxTokens   = 20
	dayLayout   = "2006-01-02"
)

func newToken() (token string, hash []byte, tail string, err error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", nil, "", err
	}
	token = tokenPrefix + hex.EncodeToString(raw)
	return token, sha([]byte(token)), token[len(token)-4:], nil
}

// bearerToken reads the token from an Authorization header; anything that is not a Bearer ebz_ token is no token at all.
func bearerToken(header string) (string, bool) {
	scheme, token, ok := strings.Cut(header, " ")
	token = strings.TrimSpace(token)
	if !ok || !strings.EqualFold(scheme, "Bearer") || !strings.HasPrefix(token, tokenPrefix) || len(token) == len(tokenPrefix) {
		return "", false
	}
	return token, true
}

func expired(t *store.APIToken, now time.Time) bool {
	return t.ExpiresAt != nil && !t.ExpiresAt.After(now)
}

func (s *Server) apiAccess(w http.ResponseWriter, r *http.Request) error {
	u, err := s.user(r)
	if err != nil {
		return err
	}
	on, err := s.store.APIEnabled(r.Context(), u.ID)
	if err != nil {
		return err
	}
	tokens, err := s.store.APITokens(r.Context(), u.ID)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"enabled": on, "tokens": tokens})
	return nil
}

func (s *Server) setAPIAccess(w http.ResponseWriter, r *http.Request) error {
	u, err := s.user(r)
	if err != nil {
		return err
	}
	var body struct {
		Enabled bool `json:"enabled"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if err := s.store.SetAPIEnabled(r.Context(), u.ID, body.Enabled); err != nil {
		return err
	}
	slog.Info("[api/access]: switched", "user", u.ID, "enabled", body.Enabled)
	return ok(w)
}

func (s *Server) createAPIToken(w http.ResponseWriter, r *http.Request) error {
	u, err := s.user(r)
	if err != nil {
		return err
	}
	var body struct {
		Name       string   `json:"name"`
		Portfolios []string `json:"portfolios"`
		Expires    string   `json:"expires"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	t := store.APIToken{ID: store.NewID(), Name: strings.TrimSpace(body.Name), Portfolios: body.Portfolios}
	if t.Name == "" || len(t.Name) > 80 {
		return fail(http.StatusBadRequest, "give the token a name of up to 80 characters")
	}
	if len(t.Portfolios) == 0 {
		return fail(http.StatusBadRequest, "pick at least one portfolio the token may read")
	}
	mine, err := s.store.ListPortfolios(r.Context(), u.ID)
	if err != nil {
		return err
	}
	seen := map[string]bool{}
	for _, id := range t.Portfolios {
		if seen[id] || !slices.ContainsFunc(mine, func(p store.Portfolio) bool { return p.ID == id }) {
			return fail(http.StatusBadRequest, "a token can only read portfolios you are on, each picked once")
		}
		seen[id] = true
	}
	if body.Expires != "" {
		day, err := time.ParseInLocation(dayLayout, body.Expires, app.Zone)
		if err != nil {
			return fail(http.StatusBadRequest, "write the last day as YYYY-MM-DD")
		}
		// The token works through its last day.
		end := day.AddDate(0, 0, 1).Add(-time.Second)
		if !end.After(time.Now()) {
			return fail(http.StatusBadRequest, "pick a last day that hasn't passed")
		}
		t.ExpiresAt = &end
	}
	have, err := s.store.APITokens(r.Context(), u.ID)
	if err != nil {
		return err
	}
	if len(have) >= maxTokens {
		return fail(http.StatusConflict, "that's %d tokens already; revoke one you no longer use", maxTokens)
	}
	token, hash, tail, err := newToken()
	if err != nil {
		return err
	}
	t.Tail = tail
	if err := s.store.CreateAPIToken(r.Context(), u.ID, &t, hash); err != nil {
		return err
	}
	slog.Info("[api/tokens]: created", "user", u.ID, "token", t.ID)
	writeJSON(w, http.StatusCreated, struct {
		store.APIToken
		Token string `json:"token"`
	}{t, token})
	return nil
}

func (s *Server) revokeAPIToken(w http.ResponseWriter, r *http.Request) error {
	u, err := s.user(r)
	if err != nil {
		return err
	}
	id := r.PathValue("id")
	if !uuidPattern.MatchString(id) {
		return fail(http.StatusNotFound, "no such token")
	}
	if err := s.store.DeleteAPIToken(r.Context(), u.ID, id); errors.Is(err, store.ErrNotFound) {
		return fail(http.StatusNotFound, "no such token")
	} else if err != nil {
		return err
	}
	slog.Info("[api/tokens]: revoked", "user", u.ID, "token", id)
	return ok(w)
}

// The v1 shapes are the public contract, kept apart from what the app's own screens are sent.

type v1Portfolio struct {
	ID       string `json:"id"`
	Slug     string `json:"slug"`
	Name     string `json:"name"`
	Currency string `json:"currency"`
}

type v1Section struct {
	Name     string   `json:"name"`
	Kind     string   `json:"kind"`
	Value    float64  `json:"value"`
	Invested float64  `json:"invested"`
	Gain     *float64 `json:"gain"`
	XIRR     *float64 `json:"xirr"`
	Counted  bool     `json:"counted"`
}

type v1Summary struct {
	Portfolio     string      `json:"portfolio"`
	Currency      string      `json:"currency"`
	AsOf          time.Time   `json:"asOf"`
	PricedOn      *string     `json:"pricedOn"`
	NetWorth      float64     `json:"netWorth"`
	Assets        float64     `json:"assets"`
	Owed          float64     `json:"owed"`
	Invested      float64     `json:"invested"`
	Gain          float64     `json:"gain"`
	XIRR          *float64    `json:"xirr"`
	Benchmark     string      `json:"benchmark"`
	BenchmarkXIRR *float64    `json:"benchmarkXirr"`
	Sections      []v1Section `json:"sections"`
}

type v1Holding struct {
	Section  string   `json:"section"`
	Kind     string   `json:"kind"`
	Name     string   `json:"name"`
	ISIN     string   `json:"isin,omitempty"`
	Quantity float64  `json:"quantity,omitempty"`
	Price    *float64 `json:"price"`
	Value    float64  `json:"value"`
	Cost     *float64 `json:"cost"`
	Gain     *float64 `json:"gain"`
	Return   *float64 `json:"return"`
	XIRR     *float64 `json:"xirr"`
}

type v1Category struct {
	Name  string  `json:"name"`
	Total float64 `json:"total"`
	Count int     `json:"count"`
}

type v1Card struct {
	Name        string   `json:"name"`
	Bank        string   `json:"bank"`
	Outstanding float64  `json:"outstanding"`
	Billed      float64  `json:"billed"`
	Due         string   `json:"due"`
	Limit       *float64 `json:"limit"`
}

type v1News struct {
	Title       string     `json:"title"`
	Link        string     `json:"link"`
	Source      string     `json:"source"`
	PublishedAt *time.Time `json:"publishedAt"`
	About       []string   `json:"about"`
	Verdict     string     `json:"verdict"`
	Category    string     `json:"category"`
	Reason      string     `json:"reason"`
}

type v1Handler func(w http.ResponseWriter, r *http.Request, readable []store.Portfolio, p *store.Portfolio) error

// bearer refuses a token that is unknown, past its last day, or whose owner has API access off or has yet to choose a password.
func (s *Server) bearer(r *http.Request) (*store.APIToken, *store.User, error) {
	token, found := bearerToken(r.Header.Get("Authorization"))
	if !found {
		return nil, nil, fail(http.StatusUnauthorized, "send a token as Authorization: Bearer ebz_...")
	}
	t, u, on, err := s.store.APITokenUser(r.Context(), sha([]byte(token)))
	switch {
	case errors.Is(err, store.ErrNotFound):
		return nil, nil, fail(http.StatusUnauthorized, "that token isn't one of mine, or it was revoked")
	case err != nil:
		return nil, nil, err
	case expired(t, time.Now()):
		return nil, nil, fail(http.StatusUnauthorized, "that token has ended; make a new one")
	case !on || u.MustChange:
		return nil, nil, fail(http.StatusUnauthorized, "API access is turned off for this account")
	}
	return t, u, nil
}

// scope picks the portfolio a path names from those the token's owner can open today: unknown is 404, outside the token's list is 403.
func scope(t *store.APIToken, mine []store.Portfolio, slug string) ([]store.Portfolio, *store.Portfolio, error) {
	readable := []store.Portfolio{}
	for _, p := range mine {
		if slices.Contains(t.Portfolios, p.ID) {
			readable = append(readable, p)
		}
	}
	if slug == "" {
		return readable, nil, nil
	}
	for i := range mine {
		if mine[i].Slug != slug {
			continue
		}
		if !slices.Contains(t.Portfolios, mine[i].ID) {
			return nil, nil, fail(http.StatusForbidden, "this token can't read that portfolio")
		}
		return readable, &mine[i], nil
	}
	return nil, nil, fail(http.StatusNotFound, "no such portfolio")
}

// v1 is the only way into /api/v1: a token and nothing else, so a session cookie opens none of it and a token opens nothing outside it.
func (s *Server) v1(h v1Handler) http.HandlerFunc {
	return s.wrap(func(w http.ResponseWriter, r *http.Request) error {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			return fail(http.StatusMethodNotAllowed, "the API only reads; use GET")
		}
		t, u, err := s.bearer(r)
		if err != nil {
			return err
		}
		if !s.apiByToken.allow(t.ID) {
			return fail(http.StatusTooManyRequests, "too many requests; wait a minute")
		}
		mine, err := s.store.ListPortfolios(r.Context(), u.ID)
		if err != nil {
			return err
		}
		readable, p, err := scope(t, mine, r.PathValue("slug"))
		if err != nil {
			return err
		}
		if err := s.store.TouchAPIToken(r.Context(), t.ID); err != nil {
			slog.Error("[api/tokens]: noting last use failed", "token", t.ID, "err", err)
		}
		return h(w, r, readable, p)
	})
}

func (s *Server) v1Portfolios(w http.ResponseWriter, r *http.Request, readable []store.Portfolio, _ *store.Portfolio) error {
	out := []v1Portfolio{}
	for _, p := range readable {
		out = append(out, v1Portfolio{ID: p.ID, Slug: p.Slug, Name: p.Name, Currency: p.Currency})
	}
	writeJSON(w, http.StatusOK, map[string]any{"portfolios": out})
	return nil
}

func v1Day(t time.Time) string { return t.Format(dayLayout) }

func v1SummaryOf(p *store.Portfolio, sum *app.PortfolioSummary, now time.Time) v1Summary {
	out := v1Summary{Portfolio: p.Slug, Currency: p.Currency, AsOf: now, NetWorth: sum.NetWorth, Assets: sum.Assets, Owed: sum.Liabilities,
		Invested: sum.Invested, Gain: sum.Assets - sum.Unknown - sum.Invested, XIRR: sum.Wealth.XIRR, Benchmark: sum.Benchmark,
		BenchmarkXIRR: sum.Wealth.Benchmark, Sections: []v1Section{}}
	if sum.PricedOn != nil {
		d := v1Day(*sum.PricedOn)
		out.PricedOn = &d
	}
	for i, sec := range sum.Sections {
		if i >= len(sum.Summary.Sections) {
			break
		}
		r := sum.Summary.Sections[i]
		vs := v1Section{Name: sec.Name, Kind: sec.Kind, Value: r.Value, Invested: r.Invested, XIRR: r.Returns.XIRR, Counted: sec.Counts}
		// What is owed has no cost to gain on, and a holding of unknown cost stays out of both sides.
		if sec.Valuation != kinds.Liability && r.Invested > 0 {
			g := r.Value - r.Unknown - r.Invested
			vs.Gain = &g
		}
		out.Sections = append(out.Sections, vs)
	}
	return out
}

func v1HoldingsOf(sum *app.PortfolioSummary) []v1Holding {
	out := []v1Holding{}
	for i, sec := range sum.Sections {
		if i >= len(sum.Summary.Sections) {
			break
		}
		for _, pos := range sum.Summary.Sections[i].Positions {
			h := v1Holding{Section: sec.Name, Kind: sec.Kind, Name: pos.Name, ISIN: pos.ISIN, Quantity: pos.Quantity, Price: pos.Price, Value: pos.Value, XIRR: pos.XIRR}
			if !pos.CostUnknown && sec.Valuation != kinds.Liability {
				cost := pos.Invested
				h.Cost = &cost
				if cost > 0 {
					gain := pos.Value - cost
					ret := gain / cost
					h.Gain, h.Return = &gain, &ret
				}
			}
			out = append(out, h)
		}
	}
	return out
}

func (s *Server) v1Summary(w http.ResponseWriter, r *http.Request, _ []store.Portfolio, p *store.Portfolio) error {
	sum, err := s.app.Summary(r.Context(), p)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, v1SummaryOf(p, sum, time.Now()))
	return nil
}

func (s *Server) v1Holdings(w http.ResponseWriter, r *http.Request, _ []store.Portfolio, p *store.Portfolio) error {
	sum, err := s.app.Summary(r.Context(), p)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"portfolio": p.Slug, "currency": p.Currency, "asOf": time.Now(), "holdings": v1HoldingsOf(sum)})
	return nil
}

// v1CategoriesOf totals a month's spends by category, largest first; a spend with no category is counted under an empty name.
func v1CategoriesOf(spends []store.Spend, month time.Time) (cats []v1Category, total float64, count int) {
	at := map[string]int{}
	cats = []v1Category{}
	for _, sp := range spends {
		if sp.Day.Year() != month.Year() || sp.Day.Month() != month.Month() {
			continue
		}
		i, seen := at[sp.Category]
		if !seen {
			i = len(cats)
			at[sp.Category] = i
			cats = append(cats, v1Category{Name: sp.Category})
		}
		cats[i].Total += sp.Amount
		cats[i].Count++
		total += sp.Amount
		count++
	}
	sort.SliceStable(cats, func(i, j int) bool { return cats[i].Total > cats[j].Total })
	return cats, total, count
}

func (s *Server) v1Expenses(w http.ResponseWriter, r *http.Request, _ []store.Portfolio, p *store.Portfolio) error {
	month := app.Today()
	if q := r.URL.Query().Get("month"); q != "" {
		m, err := time.Parse("2006-01", q)
		if err != nil {
			return fail(http.StatusBadRequest, "say which month, as month=YYYY-MM")
		}
		month = m
	}
	e, err := s.app.Expenses(r.Context(), p)
	if err != nil {
		return err
	}
	cats, total, count := v1CategoriesOf(e.Spends, month)
	cards := []v1Card{}
	for _, c := range e.Cards {
		name := c.Nickname
		if name == "" {
			name = c.Name
		}
		cards = append(cards, v1Card{Name: name, Bank: c.Bank, Outstanding: c.Owed, Billed: c.Unpaid, Due: v1Day(c.Due), Limit: c.Limit})
	}
	writeJSON(w, http.StatusOK, map[string]any{"portfolio": p.Slug, "currency": p.Currency, "month": month.Format("2006-01"),
		"total": total, "count": count, "categories": cats, "cards": cards})
	return nil
}

func (s *Server) v1News(w http.ResponseWriter, r *http.Request, _ []store.Portfolio, p *store.Portfolio) error {
	want := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("verdict")))
	items, err := s.store.News(r.Context(), p.ID, time.Now().AddDate(0, 0, -max(p.Settings.News.WindowDays, 7)), 300)
	if err != nil {
		return err
	}
	out := []v1News{}
	for _, it := range items {
		if it.Verdict == "" || (want != "" && it.Verdict != want) {
			continue
		}
		out = append(out, v1News{Title: it.Title, Link: it.Link, Source: it.Source, PublishedAt: it.PublishedAt, About: it.About,
			Verdict: it.Verdict, Category: it.Category, Reason: it.Reason})
	}
	writeJSON(w, http.StatusOK, map[string]any{"portfolio": p.Slug, "items": out})
	return nil
}

func (s *Server) v1Note(w http.ResponseWriter, r *http.Request, _ []store.Portfolio, p *store.Portfolio) error {
	sum, err := s.app.Summary(r.Context(), p)
	if err != nil {
		return err
	}
	items, err := s.app.NoteNews(r.Context(), p)
	if err != nil {
		return err
	}
	note, _, _ := s.app.VoicedNotes(r.Context(), p, sum, items)
	lines := []string{}
	if note.Lead != "" {
		lines = append(lines, note.Lead)
	}
	for _, l := range note.Lines {
		lines = append(lines, l.Text)
	}
	writeJSON(w, http.StatusOK, map[string]any{"portfolio": p.Slug, "asOf": time.Now(), "lines": lines, "signoff": note.Signoff})
	return nil
}
