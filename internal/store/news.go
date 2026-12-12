package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type NewsItem struct {
	ID          int64      `json:"id"`
	Link        string     `json:"link"`
	Title       string     `json:"title"`
	Source      string     `json:"source"`
	Snippet     string     `json:"snippet"`
	PublishedAt *time.Time `json:"publishedAt"`
	Scrips      []string   `json:"scrips"`
	About       []string   `json:"about"`
	Verdict     string     `json:"verdict"`
	Category    string     `json:"category"`
	Reason      string     `json:"reason"`
	Also        int        `json:"also"`
	// Read and Saved are one person's own marks, filled by MarkedNews and false everywhere else.
	Read  bool `json:"read"`
	Saved bool `json:"saved"`
}

// NewsDigest is Ebenezer's read of a portfolio's signal stories; Sees is what the model was sent to write it.
type NewsDigest struct {
	Text        string    `json:"text"`
	Sees        string    `json:"sees"`
	Signal      int       `json:"signal"`
	Noise       int       `json:"noise"`
	GeneratedAt time.Time `json:"generatedAt"`
}

// MarkedNews sets Read and Saved on items in place, from one person's marks.
func (s *Store) MarkedNews(ctx context.Context, userID string, items []NewsItem) error {
	at := map[int64]int{}
	ids := make([]int64, len(items))
	for i, it := range items {
		at[it.ID], ids[i] = i, it.ID
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT news_id, read_at IS NOT NULL, saved_at IS NOT NULL FROM {s}.news_marks WHERE user_id = $1 AND news_id = ANY($2)`), userID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var read, saved bool
		if err := rows.Scan(&id, &read, &saved); err != nil {
			return err
		}
		items[at[id]].Read, items[at[id]].Saved = read, saved
	}
	return rows.Err()
}

// MarkNews sets one person's read or saved mark on stories of this portfolio; a nil mark is left as it was, and a story of another portfolio is passed over.
func (s *Store) MarkNews(ctx context.Context, userID, portfolioID string, ids []int64, read, saved *bool) error {
	_, err := s.pool.Exec(ctx, s.q(`INSERT INTO {s}.news_marks AS m (user_id, news_id, read_at, saved_at)
		SELECT $1, id, CASE WHEN $4::boolean THEN now() END, CASE WHEN $5::boolean THEN now() END FROM {s}.news WHERE portfolio_id = $2 AND id = ANY($3)
		ON CONFLICT (user_id, news_id) DO UPDATE SET
			read_at = CASE WHEN $4::boolean IS NULL THEN m.read_at WHEN $4::boolean THEN coalesce(m.read_at, now()) END,
			saved_at = CASE WHEN $5::boolean IS NULL THEN m.saved_at WHEN $5::boolean THEN coalesce(m.saved_at, now()) END`),
		userID, portfolioID, ids, read, saved)
	return err
}

// NewsDigest returns the portfolio's stored read, or nil when none has been written.
func (s *Store) NewsDigest(ctx context.Context, portfolioID string) (*NewsDigest, error) {
	var d NewsDigest
	err := s.pool.QueryRow(ctx, s.q(`SELECT body, sees, signal, noise, generated_at FROM {s}.news_digests WHERE portfolio_id = $1`), portfolioID).
		Scan(&d.Text, &d.Sees, &d.Signal, &d.Noise, &d.GeneratedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &d, err
}

func (s *Store) SaveNewsDigest(ctx context.Context, portfolioID string, d NewsDigest) error {
	_, err := s.pool.Exec(ctx, s.q(`INSERT INTO {s}.news_digests (portfolio_id, body, sees, signal, noise) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (portfolio_id) DO UPDATE SET body = EXCLUDED.body, sees = EXCLUDED.sees, signal = EXCLUDED.signal, noise = EXCLUDED.noise, generated_at = now()`),
		portfolioID, d.Text, d.Sees, d.Signal, d.Noise)
	return err
}

// SaveNews stores stories; one already judged keeps its first verdict, so a later run never flips what the reader saw.
func (s *Store) SaveNews(ctx context.Context, portfolioID string, items []NewsItem) error {
	batch := &pgx.Batch{}
	for _, it := range items {
		batch.Queue(s.q(`INSERT INTO {s}.news (portfolio_id, link, title, source, snippet, published_at, scrips, about, verdict, category, reason, also)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT (portfolio_id, link) DO NOTHING`),
			portfolioID, it.Link, it.Title, it.Source, it.Snippet, it.PublishedAt, it.Scrips, it.About, it.Verdict, it.Category, it.Reason, it.Also)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

func (s *Store) NewsLink(ctx context.Context, portfolioID string, id int64) (link, title string, err error) {
	err = s.pool.QueryRow(ctx, s.q(`SELECT link, title FROM {s}.news WHERE portfolio_id = $1 AND id = $2`), portfolioID, id).Scan(&link, &title)
	return link, title, notFound(err)
}

func (s *Store) NewsItem(ctx context.Context, portfolioID string, id int64) (NewsItem, error) {
	var it NewsItem
	err := s.pool.QueryRow(ctx, s.q(`SELECT id, link, title, source, snippet, published_at, scrips, about, verdict, category, reason, also
		FROM {s}.news WHERE portfolio_id = $1 AND id = $2`), portfolioID, id).Scan(&it.ID, &it.Link, &it.Title, &it.Source, &it.Snippet,
		&it.PublishedAt, &it.Scrips, &it.About, &it.Verdict, &it.Category, &it.Reason, &it.Also)
	return it, notFound(err)
}

func (s *Store) JudgeNews(ctx context.Context, portfolioID string, it NewsItem) error {
	_, err := s.pool.Exec(ctx, s.q(`UPDATE {s}.news SET verdict = $3, about = $4, category = $5, reason = $6
		WHERE portfolio_id = $1 AND id = $2 AND verdict = ''`), portfolioID, it.ID, it.Verdict, it.About, it.Category, it.Reason)
	return err
}

func (s *Store) NewsLinks(ctx context.Context, portfolioID string, since time.Time) (map[string]bool, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT link FROM {s}.news WHERE portfolio_id = $1 AND fetched_at >= $2`), portfolioID, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var l string
		if err := rows.Scan(&l); err != nil {
			return nil, err
		}
		out[l] = true
	}
	return out, rows.Err()
}

func (s *Store) News(ctx context.Context, portfolioID string, since time.Time, limit int) ([]NewsItem, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT id, link, title, source, snippet, published_at, scrips, about, verdict, category, reason, also
		FROM {s}.news WHERE portfolio_id = $1 AND coalesce(published_at, fetched_at) >= $2
		ORDER BY coalesce(published_at, fetched_at) DESC LIMIT $3`), portfolioID, since, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []NewsItem{}
	for rows.Next() {
		var it NewsItem
		if err := rows.Scan(&it.ID, &it.Link, &it.Title, &it.Source, &it.Snippet, &it.PublishedAt, &it.Scrips, &it.About,
			&it.Verdict, &it.Category, &it.Reason, &it.Also); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (s *Store) SecuritiesByISIN(ctx context.Context, isins []string) (map[string]Security, error) {
	out := map[string]Security{}
	if len(isins) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, symbol, bse_code, name, kind, category FROM {s}.securities WHERE isin = ANY($1)`), isins)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var sec Security
		if err := rows.Scan(&sec.ISIN, &sec.Symbol, &sec.BSECode, &sec.Name, &sec.Kind, &sec.Category); err != nil {
			return nil, err
		}
		out[sec.ISIN] = sec
	}
	return out, rows.Err()
}
