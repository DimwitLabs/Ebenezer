package store

import (
	"context"
	"time"
)

type APIToken struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	Tail       string     `json:"tail"`
	Portfolios []string   `json:"portfolios"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
	ExpiresAt  *time.Time `json:"expiresAt"`
}

const tokenColumns = `t.id::text, t.name, t.tail, t.portfolio_ids::text[], t.created_at, t.last_used_at, t.expires_at`

func (s *Store) APIEnabled(ctx context.Context, userID string) (bool, error) {
	var on bool
	err := s.pool.QueryRow(ctx, s.q(`SELECT api_enabled FROM {s}.users WHERE id = $1`), userID).Scan(&on)
	return on, notFound(err)
}

func (s *Store) SetAPIEnabled(ctx context.Context, userID string, on bool) error {
	_, err := s.pool.Exec(ctx, s.q(`UPDATE {s}.users SET api_enabled = $2 WHERE id = $1`), userID, on)
	return err
}

func (s *Store) APITokens(ctx context.Context, userID string) ([]APIToken, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT `+tokenColumns+` FROM {s}.api_tokens t WHERE t.user_id = $1 ORDER BY t.created_at`), userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []APIToken{}
	for rows.Next() {
		var t APIToken
		if err := rows.Scan(&t.ID, &t.Name, &t.Tail, &t.Portfolios, &t.CreatedAt, &t.LastUsedAt, &t.ExpiresAt); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Store) CreateAPIToken(ctx context.Context, userID string, t *APIToken, tokenHash []byte) error {
	return s.pool.QueryRow(ctx, s.q(`INSERT INTO {s}.api_tokens (id, user_id, name, token_hash, tail, portfolio_ids, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6::uuid[], $7) RETURNING created_at`),
		t.ID, userID, t.Name, tokenHash, t.Tail, t.Portfolios, t.ExpiresAt).Scan(&t.CreatedAt)
}

func (s *Store) DeleteAPIToken(ctx context.Context, userID, id string) error {
	tag, err := s.pool.Exec(ctx, s.q(`DELETE FROM {s}.api_tokens WHERE id = $1 AND user_id = $2`), id, userID)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// APITokenUser finds a token by its hash, with its owner and whether that owner has API access switched on.
func (s *Store) APITokenUser(ctx context.Context, tokenHash []byte) (*APIToken, *User, bool, error) {
	t, u := &APIToken{}, &User{}
	var on bool
	err := s.pool.QueryRow(ctx, s.q(`SELECT `+tokenColumns+`, u.api_enabled, u.id::text, u.email, u.name, u.is_owner, u.must_change_password
		FROM {s}.api_tokens t JOIN {s}.users u ON u.id = t.user_id WHERE t.token_hash = $1`), tokenHash).
		Scan(&t.ID, &t.Name, &t.Tail, &t.Portfolios, &t.CreatedAt, &t.LastUsedAt, &t.ExpiresAt, &on, &u.ID, &u.Email, &u.Name, &u.IsOwner, &u.MustChange)
	if err != nil {
		return nil, nil, false, notFound(err)
	}
	return t, u, on, nil
}

// TouchAPIToken notes a token's use at most once a minute, so a polling dashboard does not write on every read.
func (s *Store) TouchAPIToken(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, s.q(`UPDATE {s}.api_tokens SET last_used_at = now()
		WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`), id)
	return err
}
