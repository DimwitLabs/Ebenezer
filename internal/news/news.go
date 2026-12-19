package news

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode"

	"github.com/DimwitLabs/ebenezer/internal/market"
	"github.com/DimwitLabs/ebenezer/internal/openrouter"
)

//go:embed judge.json
var defaultJudge []byte

type Judge struct {
	Persona        string            `json:"persona"`
	StaleAfterDays int               `json:"staleAfterDays"`
	ReasonMaxWords int               `json:"reasonMaxWords"`
	Categories     []string          `json:"categories"`
	Verdicts       map[string]string `json:"verdicts"`
	ExtraRules     []string          `json:"extraRules"`
	RoutineFilings []string          `json:"routineFilings"`
}

func DefaultJudge() json.RawMessage { return append(json.RawMessage(nil), defaultJudge...) }

// LoadJudge lays overrides over the defaults so a partial override still works.
func LoadJudge(override json.RawMessage) (Judge, error) {
	var j Judge
	if err := json.Unmarshal(defaultJudge, &j); err != nil {
		return j, err
	}
	if len(override) > 0 && string(override) != "null" {
		if err := json.Unmarshal(override, &j); err != nil {
			return j, fmt.Errorf("judge criteria: %w", err)
		}
	}
	return j, nil
}

type Scrip struct {
	Code     string
	Name     string
	ISIN     string
	BSECode  string
	Quantity float64
}

type Item struct {
	Scrips    []string
	Title     string
	Source    string
	Link      string
	Snippet   string
	Published time.Time
	Routine   bool
	Also      int
	Verdict   string
	About     []string
	Category  string
	Reason    string
}

type Fetcher struct {
	HTTP *http.Client
	// Pages reads the stories themselves; nil reads them with HTTP.
	Pages *http.Client
	Pause time.Duration

	mu    sync.Mutex
	feeds map[string]*feed
	dates map[string]dated
}

// feedFresh is how long a read feed is reused, so portfolios holding the same scrip on the same schedule read it once between them.
const feedFresh = 30 * time.Minute

type feed struct {
	done chan struct{}
	at   time.Time
	body []byte
	err  error
}

// Page reads a web page the way feeds are read, so asking twice within a few minutes costs one request.
func (f *Fetcher) Page(ctx context.Context, u string) ([]byte, error) { return f.shared(ctx, u) }

// shared reads a feed once for every caller: a second caller for a feed being read waits for that read instead of starting its own.
func (f *Fetcher) shared(ctx context.Context, u string) ([]byte, error) {
	f.mu.Lock()
	if f.feeds == nil {
		f.feeds = map[string]*feed{}
	}
	for k, c := range f.feeds {
		if c.at.IsZero() {
			continue
		}
		if time.Since(c.at) > feedFresh {
			delete(f.feeds, k)
		}
	}
	c, ok := f.feeds[u]
	if !ok {
		c = &feed{done: make(chan struct{})}
		f.feeds[u] = c
	}
	f.mu.Unlock()
	if !ok {
		c.body, c.err = f.get(ctx, u)
		f.mu.Lock()
		c.at = time.Now()
		if c.err != nil {
			delete(f.feeds, u)
		}
		f.mu.Unlock()
		close(c.done)
		return c.body, c.err
	}
	select {
	case <-c.done:
		return c.body, c.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func NewFetcher() *Fetcher {
	pages := &http.Transport{DialContext: (&net.Dialer{Timeout: 10 * time.Second, Control: publicOnly}).DialContext}
	return &Fetcher{HTTP: &http.Client{Timeout: 30 * time.Second}, Pages: &http.Client{Timeout: 15 * time.Second, Transport: pages}, Pause: 300 * time.Millisecond}
}

func (f *Fetcher) get(ctx context.Context, u string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", market.UserAgent)
	resp, err := f.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s returned %s", req.URL.Host, resp.Status)
	}
	// BSE's feed of the day's filings is about 5 MB on an ordinary day and grows in results season.
	return io.ReadAll(io.LimitReader(resp.Body, 32<<20))
}

// Filing reports whether a link is an exchange filing PDF, the only links proxied, since the exchanges refuse a browser coming from another site.
func Filing(link string) bool {
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "https" || !strings.HasSuffix(strings.ToLower(u.Path), ".pdf") {
		return false
	}
	h := strings.ToLower(u.Hostname())
	return h == "www.bseindia.com" || h == "bseindia.com" || h == "nsearchives.nseindia.com" || h == "archives.nseindia.com" || h == "www.nseindia.com"
}

func (f *Fetcher) PDF(ctx context.Context, link string) ([]byte, error) {
	if !Filing(link) {
		return nil, fmt.Errorf("not an exchange filing")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", market.UserAgent)
	if strings.Contains(req.URL.Host, "bseindia") {
		req.Header.Set("Referer", "https://www.bseindia.com/")
	} else {
		req.Header.Set("Referer", "https://www.nseindia.com/")
	}
	resp, err := f.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s returned %s", req.URL.Host, resp.Status)
	}
	// filings run to a few MB; anything past 40 MB is not one
	b, err := io.ReadAll(io.LimitReader(resp.Body, 40<<20))
	if err != nil {
		return nil, err
	}
	if !bytes.HasPrefix(b, []byte("%PDF")) {
		return nil, fmt.Errorf("%s did not send a PDF", req.URL.Host)
	}
	return b, nil
}

var legalSuffix = regexp.MustCompile(`(?i)\s*\b(ltd|limited)\.?$`)

// Query searches by full name, not ticker: NSE and BSE tickers differ, and short ones like HAL or SULA match noise.
func Query(name string) string {
	n := strings.TrimSpace(legalSuffix.ReplaceAllString(strings.TrimSpace(name), ""))
	words := strings.Fields(strings.ToLower(n))
	for i, w := range words {
		r := []rune(w)
		r[0] = unicode.ToUpper(r[0])
		words[i] = string(r)
	}
	return strings.Join(words, " ")
}

type rss struct {
	Items []struct {
		Title       string `xml:"title"`
		Link        string `xml:"link"`
		PubDate     string `xml:"pubDate"`
		Description string `xml:"description"`
		Source      string `xml:"Source"`
	} `xml:"channel>item"`
}

var tags = regexp.MustCompile(`<[^>]+>`)

func clean(s string) string {
	return strings.Join(strings.Fields(html.UnescapeString(tags.ReplaceAllString(html.UnescapeString(s), " "))), " ")
}

func latin(s string) bool {
	letters, ascii := 0, 0
	for _, r := range s {
		if unicode.IsLetter(r) {
			letters++
			if r < 128 {
				ascii++
			}
		}
	}
	return letters == 0 || float64(ascii)/float64(letters) > 0.8
}

const bingFeed = "https://www.bing.com/news/search?format=rss&cc=IN&setlang=en-IN"

// Bing keeps only stories whose own page states a date inside the window: a feed's date can be the day a page was crawled, not the day it was written.
func (f *Fetcher) Bing(ctx context.Context, sc Scrip, windowDays, perScrip int, now time.Time) ([]Item, error) {
	// Bing's own windows are a day, a week and a month.
	interval := 9
	if windowDays <= 1 {
		interval = 7
	} else if windowDays <= 7 {
		interval = 8
	}
	name := Query(sc.Name)
	cutoff := now.AddDate(0, 0, -windowDays)
	out := []Item{}
	seen := map[string]bool{}
	var failed error
	// The exact name first; a company the press calls by a shorter name is topped up from the loose search.
	for _, q := range []string{`"` + name + `" share`, name + " share"} {
		body, err := f.shared(ctx, fmt.Sprintf(`%s&qft=interval%%3d%%22%d%%22&q=%s`, bingFeed, interval, url.QueryEscape(q)))
		if err != nil {
			failed = err
			continue
		}
		var feed rss
		if err := xml.Unmarshal(body, &feed); err != nil {
			failed = err
			continue
		}
		for _, it := range feed.Items {
			link := articleLink(it.Link)
			title := clean(it.Title)
			if link == "" || seen[link] || !latin(title) {
				continue
			}
			seen[link] = true
			if pub, _ := time.Parse(time.RFC1123, it.PubDate); !pub.IsZero() && pub.Before(cutoff) {
				continue
			}
			written := f.written(ctx, link)
			if written.IsZero() || written.Before(cutoff) {
				continue
			}
			snippet := clean(it.Description)
			if strings.HasPrefix(snippet, title) {
				snippet = ""
			}
			out = append(out, Item{Scrips: []string{sc.Code}, Title: title, Source: clean(it.Source), Link: link, Snippet: Cut(snippet, 220), Published: written})
			if len(out) == perScrip {
				return out, nil
			}
		}
	}
	if len(out) == 0 {
		return out, failed
	}
	return out, nil
}

// articleLink is the story's own address, which Bing's feed carries inside its click-through link.
func articleLink(link string) string {
	u, err := url.Parse(link)
	if err != nil {
		return ""
	}
	if strings.HasSuffix(strings.ToLower(u.Hostname()), "bing.com") {
		if u, err = url.Parse(u.Query().Get("url")); err != nil {
			return ""
		}
	}
	if u.Scheme != "https" || u.Host == "" {
		return ""
	}
	return u.String()
}

type dated struct {
	at      time.Time
	written time.Time
}

// written reads the date a story's page gives for itself, zero when the page can't be read or states none. A date found is kept for the week the story can show; a miss is tried again after feedFresh.
func (f *Fetcher) written(ctx context.Context, link string) time.Time {
	f.mu.Lock()
	if f.dates == nil {
		f.dates = map[string]dated{}
	}
	for k, d := range f.dates {
		if age := time.Since(d.at); age > 8*24*time.Hour || (d.written.IsZero() && age > feedFresh) {
			delete(f.dates, k)
		}
	}
	d, ok := f.dates[link]
	f.mu.Unlock()
	if ok {
		return d.written
	}
	var written time.Time
	if body, err := f.page(ctx, link); err == nil {
		written = PageDate(body)
	} else if ctx.Err() != nil {
		return written
	}
	f.mu.Lock()
	f.dates[link] = dated{at: time.Now(), written: written}
	f.mu.Unlock()
	return written
}

func (f *Fetcher) page(ctx context.Context, link string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", market.UserAgent)
	client := f.Pages
	if client == nil {
		client = f.HTTP
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s returned %s", req.URL.Host, resp.Status)
	}
	// Publishers put the date in the page's head or its structured data, which sits within the first megabyte.
	return io.ReadAll(io.LimitReader(resp.Body, 1<<20))
}

// publicOnly refuses a connection to this machine or its private network, since a story's address comes from a feed and its redirects from the publisher.
func publicOnly(_, address string, _ syscall.RawConn) error {
	ap, err := netip.ParseAddrPort(address)
	if err != nil {
		return err
	}
	if ip := ap.Addr().Unmap(); ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsUnspecified() || ip.IsMulticast() {
		return fmt.Errorf("%s is not a public address", ip)
	}
	return nil
}

// The published-date fields publishers use, most trusted first: Open Graph, schema.org, then the first time element.
var pageDates = []*regexp.Regexp{
	regexp.MustCompile(`(?i)(?:article:published_time|datePublished)["'][^>]{0,40}?content=["']([^"']+)`),
	regexp.MustCompile(`(?i)content=["']([^"']+)["'][^>]{0,60}?article:published_time`),
	regexp.MustCompile(`(?i)"datePublished"\s*:\s*"([^"]+)"`),
	regexp.MustCompile(`(?i)<time[^>]+datetime=["']([^"']+)`),
}

var dateLayouts = []string{time.RFC3339, "2006-01-02T15:04:05Z0700", "2006-01-02T15:04:05", "2006-01-02 15:04:05", time.RFC1123Z, time.RFC1123, "Mon, 02 Jan 2006 15:04:05", "2006-01-02"}

// PageDate is the published date an article's HTML states, zero when it states none; a date with no zone is read as Indian time.
func PageDate(page []byte) time.Time {
	for _, re := range pageDates {
		m := re.FindSubmatch(page)
		if m == nil {
			continue
		}
		for _, layout := range dateLayouts {
			if t, err := time.ParseInLocation(layout, strings.TrimSpace(html.UnescapeString(string(m[1]))), market.IST); err == nil {
				return t
			}
		}
	}
	return time.Time{}
}

func Cut(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

// headline shortens a filing's text to a title at a word boundary, since the feed carries no subject line.
func headline(s string) string {
	if len([]rune(s)) <= 160 {
		return s
	}
	cut := Cut(s, 160)
	if i := strings.LastIndex(cut, " "); i > 80 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,.;:-") + "…"
}

const bseFeed = "https://www.bseindia.com/data/xml/announcements.xml"

type BSEFiling struct {
	Scrip       string `xml:"scripcode"`
	Link        string `xml:"link"`
	Description string `xml:"description"`
	PubDate     string `xml:"pubDate"`
}

// BSEFilings reads BSE's public announcements feed, which holds the current day's filings: its API now sits behind bot protection.
func (f *Fetcher) BSEFilings(ctx context.Context) ([]BSEFiling, error) {
	body, err := f.shared(ctx, bseFeed)
	if err != nil {
		return nil, err
	}
	var feed struct {
		Items []BSEFiling `xml:"channel>item"`
	}
	if err := xml.Unmarshal(bytes.TrimPrefix(body, []byte("\xef\xbb\xbf")), &feed); err != nil {
		return nil, fmt.Errorf("bse filings: %w", err)
	}
	return feed.Items, nil
}

func (f *Fetcher) Filings(ctx context.Context, sc Scrip, windowDays, perScrip int, now time.Time, routine func(string) bool) ([]Item, error) {
	if sc.BSECode == "" {
		return nil, nil
	}
	all, err := f.BSEFilings(ctx)
	if err != nil {
		return nil, err
	}
	cutoff := now.AddDate(0, 0, -windowDays)
	out := []Item{}
	for _, r := range all {
		if r.Scrip != sc.BSECode {
			continue
		}
		// BSE stamps its filings in Indian time.
		pub, err := time.ParseInLocation("02-Jan-2006 15:04:05", r.PubDate, market.IST)
		if err != nil || pub.Before(cutoff) {
			continue
		}
		text := clean(r.Description)
		link := r.Link
		// Some filings carry no file name, and news is kept one per link, so those get a link of their own.
		if link == "" || strings.HasSuffix(link, "/") {
			link = "https://www.bseindia.com/corporates/ann.html#" + r.Scrip + "-" + url.QueryEscape(r.PubDate)
		}
		out = append(out, Item{Scrips: []string{sc.Code}, Title: headline(text), Source: "BSE filing", Link: link, Snippet: Cut(text, 220),
			Published: pub, Routine: routine != nil && routine(text)})
		if len(out) == perScrip {
			break
		}
	}
	return out, nil
}

func tokens(s string) map[string]bool {
	out := map[string]bool{}
	for _, w := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		if len(w) > 2 {
			out[w] = true
		}
	}
	return out
}

func jaccard(a, b map[string]bool) float64 {
	shared := 0
	for w := range a {
		if b[w] {
			shared++
		}
	}
	union := len(a) + len(b) - shared
	if union == 0 {
		return 0
	}
	return float64(shared) / float64(union)
}

func Merge(all []Item) []Item {
	kept := []Item{}
	keptToks := []map[string]bool{}
	for _, it := range all {
		t := tokens(it.Title)
		if it.Source != "BSE filing" {
			twin := -1
			for i, k := range kept {
				if k.Source != "BSE filing" && jaccard(keptToks[i], t) >= 0.7 {
					twin = i
					break
				}
			}
			if twin >= 0 {
				kept[twin].Also++
				if !contains(kept[twin].Scrips, it.Scrips[0]) {
					kept[twin].Scrips = append(kept[twin].Scrips, it.Scrips[0])
				}
				continue
			}
		}
		kept = append(kept, it)
		keptToks = append(keptToks, t)
	}
	return kept
}

func contains(xs []string, x string) bool {
	for _, v := range xs {
		if v == x {
			return true
		}
	}
	return false
}

type AI struct {
	Client openrouter.Client
	Model  string
}

func (j Judge) rules(today string) string {
	v := j.Verdicts
	var b strings.Builder
	fmt.Fprintf(&b, "%s Today is %s.\n%s\n", j.Persona, today, strings.Join(j.ExtraRules, "\n"))
	b.WriteString("Each story is listed with the codes it was fetched for, in brackets. A legend maps every code to its company name.\n")
	b.WriteString("For each numbered story return: verdict, about, category, reason, dup_of.\nverdict is one of:\n")
	for _, k := range []string{"signal", "humbug", "stale", "unclear", "offtopic"} {
		fmt.Fprintf(&b, "- %q: %s\n", k, strings.ReplaceAll(v[k], "{days}", fmt.Sprint(j.StaleAfterDays)))
	}
	b.WriteString("about: the codes from the bracket that the story is actually about. Empty if offtopic or stale.\n")
	fmt.Fprintf(&b, "category: one of %s.\n", strings.Join(j.Categories, ", "))
	fmt.Fprintf(&b, "reason: at most %d words, in the voice above. Say what changed, or why it can be ignored. Do not repeat the headline.\n", j.ReasonMaxWords)
	b.WriteString("dup_of: the id of an earlier story covering the same event for the same company, otherwise null.\n")
	b.WriteString(`Return only JSON: {"items":[{"id":number,"verdict":"signal"|"humbug"|"stale"|"unclear"|"offtopic","about":["CODE"],"category":"...","reason":"...","dup_of":number|null}]}.`)
	return b.String()
}

type verdict struct {
	ID       int      `json:"id"`
	Verdict  string   `json:"verdict"`
	About    []string `json:"about"`
	Category string   `json:"category"`
	Reason   string   `json:"reason"`
	DupOf    *int     `json:"dup_of"`
}

func age(now, t time.Time) string {
	if t.IsZero() {
		return "?"
	}
	d := now.Sub(t).Hours() / 24
	if d < 1 {
		return fmt.Sprintf("%dh", max(1, int(d*24+0.5)))
	}
	return fmt.Sprintf("%.1fd", d)
}

func (ai AI) batch(ctx context.Context, j Judge, items []Item, ids []int, scrips []Scrip, now time.Time) ([]verdict, error) {
	codes := map[string]bool{}
	for _, it := range items {
		for _, c := range it.Scrips {
			codes[c] = true
		}
	}
	var legend, held, watch []string
	for _, s := range scrips {
		if codes[s.Code] {
			legend = append(legend, s.Code+" = "+Query(s.Name))
		}
		if s.Quantity > 0 {
			held = append(held, fmt.Sprintf("%s (%g shares)", s.Code, s.Quantity))
		} else {
			watch = append(watch, s.Code)
		}
	}
	var list strings.Builder
	for i, it := range items {
		snippet := it.Snippet
		if snippet == "" {
			snippet = "no snippet"
		}
		fmt.Fprintf(&list, "%d. [%s] (%s) %s | %s | %s\n", ids[i], strings.Join(it.Scrips, ","), age(now, it.Published), it.Title, it.Source, snippet)
	}
	user := fmt.Sprintf("Legend: %s\nHeld: %s\nWatchlist: %s\n\nStories:\n%s", strings.Join(legend, "; "), orNone(held), orNone(watch), list.String())
	req := openrouter.Request{Model: ai.Model, Temperature: 0.2, MaxTokens: 6000, JSON: true, Messages: []openrouter.Message{
		{Role: "system", Content: j.rules(now.Format("2006-01-02"))}, {Role: "user", Content: user}}}
	var last error
	for attempt := 0; attempt < 2; attempt++ {
		text, err := ai.Client.Chat(ctx, req)
		if err != nil {
			last = err
			continue
		}
		var parsed struct {
			Items []verdict `json:"items"`
		}
		if err := json.Unmarshal([]byte(text), &parsed); err != nil {
			last = fmt.Errorf("openrouter: %w", err)
			continue
		}
		return parsed.Items, nil
	}
	return nil, last
}

func orNone(xs []string) string {
	if len(xs) == 0 {
		return "none"
	}
	return strings.Join(xs, ", ")
}

// Judge judges stories in batches of forty, which keeps each answer well under the model's output limit.
func (ai AI) Judge(ctx context.Context, j Judge, items []Item, scrips []Scrip, now time.Time) ([]Item, error) {
	const size = 40
	type pending struct {
		idx int
		id  int
	}
	var queue []pending
	for i := range items {
		if items[i].Routine {
			items[i].Verdict, items[i].Category, items[i].About = "routine", "filing", items[i].Scrips
			continue
		}
		queue = append(queue, pending{i, i + 1})
	}
	var firstErr error
	for start := 0; start < len(queue); start += size {
		chunk := queue[start:min(start+size, len(queue))]
		batch := make([]Item, len(chunk))
		ids := make([]int, len(chunk))
		for k, p := range chunk {
			batch[k], ids[k] = items[p.idx], p.id
		}
		vs, err := ai.batch(ctx, j, batch, ids, scrips, now)
		if err != nil {
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		for _, v := range vs {
			i := v.ID - 1
			if i < 0 || i >= len(items) || items[i].Routine {
				continue
			}
			items[i].Verdict, items[i].About, items[i].Category, items[i].Reason = v.Verdict, v.About, v.Category, v.Reason
			if v.DupOf != nil && *v.DupOf < v.ID && *v.DupOf >= 1 && !items[*v.DupOf-1].Routine {
				items[i].Verdict = "dup"
				parent := &items[*v.DupOf-1]
				parent.Also += 1 + items[i].Also
				for _, sc := range items[i].Scrips {
					if !contains(parent.Scrips, sc) {
						parent.Scrips = append(parent.Scrips, sc)
					}
				}
			}
		}
	}
	out := items[:0]
	for _, it := range items {
		if it.Verdict != "dup" {
			out = append(out, it)
		}
	}
	return out, firstErr
}

// Routine reports whether a title is a routine filing; both sides are squashed to letters and digits so "Reg 74(5)" matches "Regulation 74 (5)".
func (j Judge) Routine(title string) bool {
	t := squash(title)
	for _, phrase := range j.RoutineFilings {
		if p := squash(phrase); p != "" && strings.Contains(t, p) {
			return true
		}
	}
	return false
}

func squash(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

type Options struct {
	WindowDays int
	PerScrip   int
	Judge      Judge
	AI         *AI
	// called per finished group so stories show while the rest are read; done counts scrips read so far
	Each func(items []Item, done int) error
}

type Report struct {
	Items      []Item
	Fetched    int
	Failed     []string
	NewsFailed int
}

func (f *Fetcher) Collect(ctx context.Context, scrips []Scrip, opt Options, now time.Time) (Report, error) {
	var rep Report
	var firstErr error
	for start := 0; start < len(scrips); start += groupSize {
		group := scrips[start:min(start+groupSize, len(scrips))]
		items, err := f.collect(ctx, group, scrips, opt, now, &rep)
		if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
			return rep, err
		}
		if err != nil && firstErr == nil {
			firstErr = err
		}
		rep.Items = append(rep.Items, items...)
		if opt.Each != nil {
			if err := opt.Each(items, start+len(group)); err != nil {
				return rep, err
			}
		}
	}
	return rep, firstErr
}

// groupSize is eight scrips, about a minute of reading and one judge call, so first stories appear soon.
const groupSize = 8

func (f *Fetcher) collect(ctx context.Context, group, scrips []Scrip, opt Options, now time.Time, rep *Report) ([]Item, error) {
	var all []Item
	routine := opt.Judge.Routine
	for _, sc := range group {
		items, err := f.Bing(ctx, sc, opt.WindowDays, opt.PerScrip, now)
		if err != nil {
			rep.Failed = append(rep.Failed, sc.Code+" news: "+err.Error())
			rep.NewsFailed++
		}
		all = append(all, items...)
		filings, err := f.Filings(ctx, sc, opt.WindowDays, opt.PerScrip, now, routine)
		if err != nil {
			rep.Failed = append(rep.Failed, sc.Code+" filings: "+err.Error())
		}
		all = append(all, filings...)
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(f.Pause):
		}
	}
	rep.Fetched += len(all)
	items := Merge(all)
	if opt.AI != nil && opt.AI.Client.Key != "" {
		return opt.AI.Judge(ctx, opt.Judge, items, scrips, now)
	}
	return items, nil
}
