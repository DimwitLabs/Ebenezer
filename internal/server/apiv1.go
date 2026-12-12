package server

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/app"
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
