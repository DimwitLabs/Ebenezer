package store

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
)

type Security struct {
	ISIN     string `json:"isin"`
	Symbol   string `json:"symbol"`
	BSECode  string `json:"bseCode"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Category string `json:"category"`
	House    string `json:"house,omitempty"`
}

type Price struct {
	ISIN  string
	Day   time.Time
	Close float64
}

type Quote struct {
	Close float64   `json:"close"`
	Day   time.Time `json:"day"`
}

// SavePrices saves securities and prices in one batch round trip, as they arrive a few thousand at a time.
func (s *Store) SavePrices(ctx context.Context, source string, secs []Security, prices []Price) error {
	batch := &pgx.Batch{}
	for _, sec := range secs {
		batch.Queue(s.q(`INSERT INTO {s}.securities (isin, symbol, bse_code, name, kind, category, house) VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (isin) DO UPDATE SET
				symbol = CASE WHEN EXCLUDED.symbol <> '' THEN EXCLUDED.symbol ELSE {s}.securities.symbol END,
				bse_code = CASE WHEN EXCLUDED.bse_code <> '' THEN EXCLUDED.bse_code ELSE {s}.securities.bse_code END,
				name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE {s}.securities.name END,
				category = CASE WHEN EXCLUDED.category <> '' THEN EXCLUDED.category ELSE {s}.securities.category END,
				house = CASE WHEN EXCLUDED.house <> '' THEN EXCLUDED.house ELSE {s}.securities.house END,
				updated_at = now()`), sec.ISIN, sec.Symbol, sec.BSECode, sec.Name, sec.Kind, sec.Category, sec.House)
	}
	// A source corrects its own close, as a coin's moves all day, but never another's: NSE's close stays over BSE's.
	for _, p := range prices {
		batch.Queue(s.q(`INSERT INTO {s}.prices (isin, day, close, source) VALUES ($1, $2, $3, $4)
			ON CONFLICT (isin, day) DO UPDATE SET close = EXCLUDED.close WHERE {s}.prices.source = EXCLUDED.source`),
			p.ISIN, p.Day, p.Close, source)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

func (s *Store) PreviousPrices(ctx context.Context, isins []string) (map[string]float64, error) {
	out := map[string]float64{}
	if len(isins) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, close::float8 FROM (
		SELECT isin, close, row_number() OVER (PARTITION BY isin ORDER BY day DESC) AS n FROM {s}.prices WHERE isin = ANY($1)
	) p WHERE n = 2`), isins)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var isin string
		var close float64
		if err := rows.Scan(&isin, &close); err != nil {
			return nil, err
		}
		out[isin] = close
	}
	return out, rows.Err()
}

func (s *Store) LatestPrices(ctx context.Context, isins []string) (map[string]Quote, error) {
	out := map[string]Quote{}
	if len(isins) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT DISTINCT ON (isin) isin, close::float8, day FROM {s}.prices
		WHERE isin = ANY($1) ORDER BY isin, day DESC`), isins)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var isin string
		var q Quote
		if err := rows.Scan(&isin, &q.Close, &q.Day); err != nil {
			return nil, err
		}
		out[isin] = q
	}
	return out, rows.Err()
}

// PricesOn returns each ISIN's close on day, or on the last trading day within a week before it.
func (s *Store) PricesOn(ctx context.Context, isins []string, day time.Time) (map[string]float64, error) {
	out := map[string]float64{}
	if len(isins) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT DISTINCT ON (isin) isin, close::float8 FROM {s}.prices
		WHERE isin = ANY($1) AND day <= $2 AND day > $2::date - 7 ORDER BY isin, day DESC`), isins, day)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var isin string
		var close float64
		if err := rows.Scan(&isin, &close); err != nil {
			return nil, err
		}
		out[isin] = close
	}
	return out, rows.Err()
}

// SaveIndustries updates each company's industry; one missing from the list keeps whatever industry it had.
func (s *Store) SaveIndustries(ctx context.Context, industries map[string]string) error {
	isins := make([]string, 0, len(industries))
	names := make([]string, 0, len(industries))
	for isin, ind := range industries {
		isins = append(isins, isin)
		names = append(names, ind)
	}
	_, err := s.pool.Exec(ctx, s.q(`UPDATE {s}.securities s SET category = u.ind FROM unnest($1::text[], $2::text[]) AS u(isin, ind)
		WHERE s.isin = u.isin AND s.category IS DISTINCT FROM u.ind`), isins, names)
	return err
}

func (s *Store) Categories(ctx context.Context, isins []string) (map[string]string, error) {
	out := map[string]string{}
	if len(isins) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, category FROM {s}.securities WHERE isin = ANY($1) AND category <> ''`), isins)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var isin, c string
		if err := rows.Scan(&isin, &c); err != nil {
			return nil, err
		}
		out[isin] = c
	}
	return out, rows.Err()
}

type Close struct {
	Day   string  `json:"day"`
	Close float64 `json:"close"`
}

func (s *Store) PriceHistory(ctx context.Context, isin string, since time.Time) ([]Close, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT to_char(day, 'YYYY-MM-DD'), close::float8 FROM {s}.prices WHERE isin = $1 AND day >= $2 ORDER BY day`), isin, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Close{}
	for rows.Next() {
		var c Close
		if err := rows.Scan(&c.Day, &c.Close); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) PriceHistories(ctx context.Context, isins []string, since time.Time) (map[string][]Close, error) {
	out := map[string][]Close{}
	if len(isins) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, to_char(day, 'YYYY-MM-DD'), close::float8 FROM {s}.prices
		WHERE isin = ANY($1) AND day >= $2 ORDER BY isin, day`), isins, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var isin string
		var c Close
		if err := rows.Scan(&isin, &c.Day, &c.Close); err != nil {
			return nil, err
		}
		out[isin] = append(out[isin], c)
	}
	return out, rows.Err()
}

func (s *Store) PriceDays(ctx context.Context, source string, since time.Time) (map[string]bool, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT DISTINCT to_char(day, 'YYYY-MM-DD') FROM {s}.prices WHERE source = $1 AND day >= $2`), source, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return nil, err
		}
		out[d] = true
	}
	return out, rows.Err()
}

func (s *Store) SecuritiesBySymbol(ctx context.Context, symbols []string) (map[string]Security, error) {
	out := map[string]Security{}
	if len(symbols) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, symbol, bse_code, name, kind FROM {s}.securities WHERE symbol = ANY($1) OR bse_code = ANY($1)`), symbols)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var sec Security
		if err := rows.Scan(&sec.ISIN, &sec.Symbol, &sec.BSECode, &sec.Name, &sec.Kind); err != nil {
			return nil, err
		}
		out[sec.Symbol] = sec
		if sec.BSECode != "" {
			out[sec.BSECode] = sec
		}
	}
	return out, rows.Err()
}

// SearchSecurities finds securities holding every word of the query in their symbol, name or ISIN, with spacing and
// punctuation ignored, since exchange names run words together ("2.50%GOLDBONDS2027SR-VI"); kind narrows it, or "" for all.
func (s *Store) SearchSecurities(ctx context.Context, query, kind string, limit int) ([]Security, error) {
	groups := searchWords(query)
	if len(groups) == 0 {
		return []Security{}, nil
	}
	// An ISIN or BSE code also matches whole, so it finds its security even when its digits match other names too.
	// A word's own spelling comes first in its group, so rows matching it, not just a shorter form, rank first.
	var words, exact []string
	args := []any{kind, limit, strings.ToUpper(strings.TrimSpace(query))}
	for _, g := range groups {
		args = append(args, g)
		words = append(words, fmt.Sprintf("regexp_replace(lower(symbol || name), '[^a-z0-9]', '', 'g') LIKE ANY($%d)", len(args)))
		exact = append(exact, fmt.Sprintf("(regexp_replace(lower(symbol || name), '[^a-z0-9]', '', 'g') LIKE ($%d::text[])[1])::int", len(args)))
	}
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, symbol, bse_code, name, kind FROM {s}.securities
		WHERE ($1 = '' OR kind = $1) AND (isin = $3 OR bse_code = $3 OR (`+strings.Join(words, " AND ")+`))
		ORDER BY (upper(symbol) = $3 OR isin = $3) DESC, `+strings.Join(exact, " + ")+` DESC, length(name) LIMIT $2`), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Security{}
	for rows.Next() {
		var sec Security
		if err := rows.Scan(&sec.ISIN, &sec.Symbol, &sec.BSECode, &sec.Name, &sec.Kind); err != nil {
			return nil, err
		}
		out = append(out, sec)
	}
	return out, rows.Err()
}

// What people call a bond, against how the exchanges write it.
var bondWords = map[string][]string{
	"sovereign": {"sovereign", "sgb"}, "sgb": {"sgb", "goldbond", "sovereigngold"},
	"government": {"goi", "gs"}, "gsec": {"goi", "gs"}, "goi": {"goi", "gs"},
	"treasury": {"tbill", "91d", "182d", "364d", "91t", "182t", "364t"}, "tbill": {"tbill", "91d", "182d", "364d", "91t", "182t", "364t"},
	"taxfree": {"taxfree", "tf"}, "ncd": {"ncd"}, "perpetual": {"perp"},
}

// searchWords turns a query into groups of LIKE patterns: a row must match one pattern of every group. "7.33" becomes 733,
// and a year like 2028 also matches 28, as symbols write years short (SGBAUG28V).
func searchWords(query string) [][]string {
	var out [][]string
	for _, w := range strings.FieldsFunc(strings.ToLower(query), func(r rune) bool { return unicode.IsSpace(r) || r == ',' || r == '/' }) {
		w = strings.Map(func(r rune) rune {
			if unicode.IsLetter(r) || unicode.IsDigit(r) {
				return r
			}
			return -1
		}, w)
		if w == "" || w == "bond" || w == "bonds" || w == "loan" {
			continue
		}
		alts := bondWords[w]
		if alts == nil {
			alts = []string{w}
		}
		if len(w) == 4 && strings.HasPrefix(w, "20") && strings.Trim(w, "0123456789") == "" {
			alts = append(alts, w[2:])
		}
		group := make([]string, len(alts))
		for i, a := range alts {
			group[i] = "%" + a + "%"
		}
		out = append(out, group)
	}
	return out
}

// MatchFunds finds AMFI schemes whose names hold every word of the given name, Direct and Growth plans first,
// since a file's "Blue Chip Fund" names a fund but rarely its plan or option.
func (s *Store) MatchFunds(ctx context.Context, name string, limit int) ([]Security, error) {
	var like []string
	for _, w := range strings.FieldsFunc(strings.ToLower(name), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		if !fundFiller[w] {
			like = append(like, "%"+w+"%")
		}
	}
	if len(like) == 0 {
		return []Security{}, nil
	}
	return s.funds(ctx, `name ILIKE ALL($1) ORDER BY (name ILIKE '%direct%') DESC, (name ILIKE '%growth%') DESC, length(name) LIMIT $2`, like, limit)
}

// FundHouses lists the fund houses in AMFI's list, for looking up a fund whose name has changed since the file was made.
func (s *Store) FundHouses(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT DISTINCT house FROM {s}.securities WHERE kind = 'fund' AND house <> '' ORDER BY house`))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var h string
		if err := rows.Scan(&h); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

// HouseFunds lists every scheme of one fund house, Direct and Growth plans first.
func (s *Store) HouseFunds(ctx context.Context, house string) ([]Security, error) {
	return s.funds(ctx, `house = $1 ORDER BY (name ILIKE '%direct%') DESC, (name ILIKE '%growth%') DESC, name`, house)
}

func (s *Store) funds(ctx context.Context, where string, args ...any) ([]Security, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT isin, symbol, bse_code, name, kind, house FROM {s}.securities WHERE kind = 'fund' AND `+where), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Security{}
	for rows.Next() {
		var sec Security
		if err := rows.Scan(&sec.ISIN, &sec.Symbol, &sec.BSECode, &sec.Name, &sec.Kind, &sec.House); err != nil {
			return nil, err
		}
		out = append(out, sec)
	}
	return out, rows.Err()
}

var fundFiller = map[string]bool{"fund": true, "the": true, "of": true, "and": true, "plan": true, "scheme": true, "mf": true, "mutual": true}

type IndexClose struct {
	Name  string
	Day   time.Time
	Close float64
	PE    *float64
	PB    *float64
	DY    *float64
}

func (s *Store) SaveIndexCloses(ctx context.Context, closes []IndexClose) error {
	batch := &pgx.Batch{}
	for _, c := range closes {
		batch.Queue(s.q(`INSERT INTO {s}.index_closes (name, day, close, pe, pb, dy) VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (name, day) DO NOTHING`), c.Name, c.Day, c.Close, c.PE, c.PB, c.DY)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

func (s *Store) IndexSeries(ctx context.Context, name string, from time.Time) ([]IndexClose, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT name, day, close::float8, pe::float8, pb::float8, dy::float8 FROM {s}.index_closes
		WHERE name = $1 AND day >= $2 ORDER BY day`), name, from)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []IndexClose{}
	for rows.Next() {
		var c IndexClose
		if err := rows.Scan(&c.Name, &c.Day, &c.Close, &c.PE, &c.PB, &c.DY); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) IndexDays(ctx context.Context, name string) (map[string]bool, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT to_char(day, 'YYYY-MM-DD') FROM {s}.index_closes WHERE name = $1`), name)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return nil, err
		}
		out[d] = true
	}
	return out, rows.Err()
}

type Snapshot struct {
	Day      string  `json:"day"`
	NetWorth float64 `json:"netWorth"`
	Invested float64 `json:"invested"`
}

func (s *Store) SaveSnapshot(ctx context.Context, portfolioID string, day time.Time, netWorth, invested float64) error {
	_, err := s.pool.Exec(ctx, s.q(`INSERT INTO {s}.snapshots (portfolio_id, day, net_worth, invested) VALUES ($1, $2, $3, $4)
		ON CONFLICT (portfolio_id, day) DO UPDATE SET net_worth = EXCLUDED.net_worth, invested = EXCLUDED.invested`),
		portfolioID, day, netWorth, invested)
	return err
}

func (s *Store) Snapshots(ctx context.Context, portfolioID string) ([]Snapshot, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT to_char(day, 'YYYY-MM-DD'), net_worth::float8, invested::float8 FROM {s}.snapshots
		WHERE portfolio_id = $1 ORDER BY day`), portfolioID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Snapshot{}
	for rows.Next() {
		var sn Snapshot
		if err := rows.Scan(&sn.Day, &sn.NetWorth, &sn.Invested); err != nil {
			return nil, err
		}
		out = append(out, sn)
	}
	return out, rows.Err()
}

type JobRun struct {
	ID          int64      `json:"id"`
	Job         string     `json:"job"`
	PortfolioID *string    `json:"portfolioId"`
	StartedAt   time.Time  `json:"startedAt"`
	FinishedAt  *time.Time `json:"finishedAt"`
	OK          *bool      `json:"ok"`
	Message     string     `json:"message"`
	Facts       []Fact     `json:"facts"`
	CatchUpFor  *time.Time `json:"catchUpFor"`
}

type Fact struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

// StartJob records a run; a catch-up is recorded only if no run has started since the time it makes up for, so two copies of me never both catch up.
func (s *Store) StartJob(ctx context.Context, job string, portfolioID *string, catchUpFor *time.Time) (int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	if catchUpFor != nil {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, "ebenezer-catch-up:"+s.schema+":"+job); err != nil {
			return 0, err
		}
	}
	var id int64
	err = tx.QueryRow(ctx, s.q(`INSERT INTO {s}.job_runs (job, portfolio_id, catch_up_for) SELECT $1, $2::uuid, $3::timestamptz
		WHERE $3::timestamptz IS NULL OR NOT EXISTS (SELECT 1 FROM {s}.job_runs
			WHERE job = $1 AND portfolio_id IS NOT DISTINCT FROM $2::uuid AND started_at >= $3::timestamptz)
		RETURNING id`), job, portfolioID, catchUpFor).Scan(&id)
	if err != nil {
		return 0, notFound(err)
	}
	return id, tx.Commit(ctx)
}

// LastStarts says when each job last started, keyed by job and portfolio as job:portfolio.
func (s *Store) LastStarts(ctx context.Context) (map[string]time.Time, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT job || ':' || coalesce(portfolio_id::text, ''), max(started_at) FROM {s}.job_runs GROUP BY 1`))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]time.Time{}
	for rows.Next() {
		var key string
		var at time.Time
		if err := rows.Scan(&key, &at); err != nil {
			return nil, err
		}
		out[key] = at
	}
	return out, rows.Err()
}

func (s *Store) FinishJob(ctx context.Context, id int64, ok bool, message string, facts []Fact) error {
	if facts == nil {
		facts = []Fact{}
	}
	raw, err := json.Marshal(facts)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, s.q(`UPDATE {s}.job_runs SET finished_at = now(), ok = $2, message = $3, facts = $4::jsonb WHERE id = $1`), id, ok, message, string(raw))
	return err
}

// CloseInterruptedJobs closes as failed any run still open at startup, as the last shutdown cut it off.
func (s *Store) CloseInterruptedJobs(ctx context.Context) error {
	_, err := s.pool.Exec(ctx, s.q(`UPDATE {s}.job_runs SET finished_at = now(), ok = false, message = 'stopped by a restart; run it again'
		WHERE finished_at IS NULL`))
	return err
}

func (s *Store) LastRuns(ctx context.Context, portfolioID string) ([]JobRun, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT DISTINCT ON (job) id, job, portfolio_id::text, started_at, finished_at, ok, message, facts, catch_up_for
		FROM {s}.job_runs WHERE portfolio_id IS NULL OR portfolio_id = $1 ORDER BY job, started_at DESC`), portfolioID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []JobRun{}
	for rows.Next() {
		var r JobRun
		if err := rows.Scan(&r.ID, &r.Job, &r.PortfolioID, &r.StartedAt, &r.FinishedAt, &r.OK, &r.Message, &r.Facts, &r.CatchUpFor); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

type InstanceSettings struct {
	PricesTime      string  `json:"pricesTime"`
	GoldPerGram     float64 `json:"goldPerGram"`
	SilverPerGram   float64 `json:"silverPerGram"`
	OpenRouterModel string  `json:"openRouterModel"`
	HealthTime      string  `json:"healthTime"`
	NtfyURL         string  `json:"ntfyUrl"`
	NtfyUser        string  `json:"ntfyUser"`
	SMTPHost        string  `json:"smtpHost"`
	SMTPPort        int     `json:"smtpPort"`
	SMTPSecurity    string  `json:"smtpSecurity"`
	SMTPUser        string  `json:"smtpUser"`
	SMTPFrom        string  `json:"smtpFrom"`
}

func DefaultInstanceSettings() InstanceSettings {
	return InstanceSettings{PricesTime: "18:45", OpenRouterModel: "anthropic/claude-sonnet-5.5", HealthTime: "09:00", SMTPPort: 587, SMTPSecurity: "starttls"}
}

func (s *Store) InstanceSettings(ctx context.Context) (InstanceSettings, error) {
	is := DefaultInstanceSettings()
	_, err := s.Setting(ctx, "instance", &is)
	return is, err
}

func (s *Store) SaveInstanceSettings(ctx context.Context, is InstanceSettings) error {
	return s.SetSetting(ctx, "instance", is)
}

func (s *Store) Setting(ctx context.Context, key string, v any) (bool, error) {
	var raw []byte
	err := s.pool.QueryRow(ctx, s.q(`SELECT value FROM {s}.settings WHERE key = $1`), key).Scan(&raw)
	if err != nil {
		if notFound(err) == ErrNotFound {
			return false, nil
		}
		return false, err
	}
	return true, json.Unmarshal(raw, v)
}

func (s *Store) SetSetting(ctx context.Context, key string, v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, s.q(`INSERT INTO {s}.settings (key, value) VALUES ($1, $2)
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`), key, string(raw))
	return err
}
