package app

import (
	"bytes"
	"context"
	_ "embed"
	"fmt"
	htmltemplate "html/template"
	"io/fs"
	"maps"
	"math"
	"regexp"
	"slices"
	"sort"
	"strings"
	texttemplate "text/template"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
	"github.com/DimwitLabs/ebenezer/internal/store"
	"github.com/DimwitLabs/ebenezer/internal/value"
)

var Weekdays = []string{"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}

var ReportSections = []string{"summary", "note", "sections", "movers", "news", "health"}

//go:embed report.html
var reportHTML string

//go:embed report.txt
var reportText string

var (
	htmlReport = htmltemplate.Must(htmltemplate.New("report").Parse(reportHTML))
	textReport = texttemplate.Must(texttemplate.New("report").Parse(reportText))
)

// The app's own faces first, then what a mail app that loads no fonts is likely to have.
const (
	brandFont = `'Bricolage Grotesque','Google Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif`
	plainFont = `'Roboto Flex',Roboto,'Segoe UI',Helvetica,Arial,sans-serif`
	// Outlook on Windows falls back to Times when the first face is missing, so it is told its own.
	outlookFont = `<!--[if mso]><style>* { font-family: 'Segoe UI', Arial, sans-serif !important; }</style><![endif]-->`
)

type span struct {
	Text string
	Bold bool
}

// strong matches what the report sets in bold: names the model marked with ** **, amounts and percentages.
var strong = regexp.MustCompile(`\*\*(.+?)\*\*|[+−-]?₹\d[\d,]*(?:\.\d+)?(?:L|Cr|K|k)?|[+−-]?\d+(?:\.\d+)?%`)

func rich(s string) []span {
	var out []span
	at := 0
	for _, m := range strong.FindAllStringSubmatchIndex(s, -1) {
		if m[0] > at {
			out = append(out, span{Text: s[at:m[0]]})
		}
		from, to := m[0], m[1]
		if m[2] >= 0 {
			from, to = m[2], m[3]
		}
		out = append(out, span{s[from:to], true})
		at = m[1]
	}
	if at < len(s) {
		out = append(out, span{Text: s[at:]})
	}
	return out
}

func unmark(s string) string { return strings.ReplaceAll(s, "**", "") }

type figure struct {
	Label, Value, Tone string
}

type sectionLine struct {
	Name, Value, Gain, GainTone, XIRR, XIRRTone, Share string
}

type line struct {
	Name, Detail, Value, Tone string
}

type spent struct {
	Month, Total, Compare, Usual string
	Top                          []line
}

type mover struct {
	Name, Change, Tone, Detail string
}

type story struct {
	Title, Link, Source, Scrips, Reason, Age string
	Judged                                   bool
}

// ReportPalette is the default ledger green from the app's colour rules; a portfolio's saved colours are laid over it.
var ReportPalette = map[string]string{
	"primary": "#206a4e", "onPrimary": "#f5fbf5", "page": "#f5fbf5", "card": "#eaefe9", "hero": "#a9f2cd", "onHero": "#005138",
	"heroInk2": "#257459", "tag": "#e4eae4", "rule": "#dee4de", "line": "#bfc9c1", "ink": "#2c322e", "ink2": "#4c554f",
	"ink3": "#5c655f", "chip": "#cfe9d9", "onChip": "#364b40", "note": "#c1e9fb", "onNote": "#244c5b", "error": "#ba1a1a",
	"alert": "#ffdad6", "onAlert": "#93000a",
}

func palette(own map[string]string) map[string]string {
	c := maps.Clone(ReportPalette)
	for k, v := range own {
		if _, ok := c[k]; ok {
			c[k] = v
		}
	}
	return c
}

type reportData struct {
	C                             map[string]string
	Portfolio, Day, PricedOn, URL string
	NewsURL                       string
	Show                          map[string]bool
	NetWorth, Change, ChangeTone  string
	Figures                       []figure
	Note                          Note
	Sections                      []sectionLine
	Gainers, Losers               []mover
	News                          []story
	Health                        []string
	Spent                         *spent
	Bills                         []line
	BrandFont, PlainFont          string
}

// fonts points the report at the app's own font files under base, so opening it tells no one else.
func (d *reportData) fonts(static fs.FS, base string) {
	if static == nil {
		return
	}
	find := func(pattern string) string {
		if m, _ := fs.Glob(static, "assets/"+pattern); len(m) > 0 {
			return base + "/" + m[0]
		}
		return ""
	}
	d.BrandFont = find("bricolage-grotesque-latin-standard-normal-*.woff2")
	d.PlainFont = find("roboto-flex-latin-wdth-normal-*.woff2")
}

func spentSoFar(e *Expenses, today time.Time) *spent {
	o := e.Overview
	if o.Count == 0 {
		return nil
	}
	s := &spent{Month: o.Month, Total: Rupees(o.Total)}
	if o.LastSoFar > 0 {
		word := "more"
		if o.Total < o.LastSoFar {
			word = "less"
		}
		s.Compare = fmt.Sprintf("%s %s than by this day in %s", Rupees(math.Abs(o.Total-o.LastSoFar)), word, o.LastMonth)
	}
	if o.Usual > 0 {
		s.Usual = Rupees(o.Usual)
	}
	by := map[string]float64{}
	for _, sp := range e.Spends {
		if !sp.Day.Before(monthStart(today)) && !sp.Day.After(today) {
			by[sp.Category] += sp.Amount
		}
	}
	// Refunds shrink the total, so a share is of what was spent, not of what is left after them.
	bought := 0.0
	for _, x := range by {
		bought += max(0, x)
	}
	names := slices.Sorted(maps.Keys(by))
	sort.SliceStable(names, func(i, j int) bool { return by[names[i]] > by[names[j]] })
	for _, n := range names {
		if by[n] <= 0 || len(s.Top) == 5 {
			break
		}
		name := n
		if name == "" {
			name = "No category"
		}
		s.Top = append(s.Top, line{Name: name, Detail: PlainPct(by[n]/bought, 0) + " of the month", Value: Rupees(by[n])})
	}
	return s
}

// billsDue lists unpaid card statements and premiums coming up, soonest first, then the regular bills this month has not seen yet.
func billsDue(e *Expenses, policies []map[string]any, today time.Time) []line {
	type due struct {
		on time.Time
		line
	}
	var soon []due
	add := func(name, what string, on time.Time, amount float64) {
		l := line{Name: name, Detail: fmt.Sprintf("%s, due %s, %s", what, on.Format("2 Jan"), inDays(days(today, on))), Value: Rupees(amount)}
		if on.Before(today) {
			l.Detail, l.Tone = fmt.Sprintf("%s, was due %s", what, on.Format("2 Jan")), "down"
		}
		soon = append(soon, due{on, l})
	}
	for _, c := range e.Cards {
		if c.Unpaid > 0 {
			add(c.Name, "Card bill", c.Due, c.Unpaid)
		}
	}
	for _, row := range policies {
		if end, ok := value.Date(row["ends_on"]); ok && end.Before(today) {
			continue
		}
		premium, _ := value.Number(row["premium"])
		next, ok := value.NextDue(row["renews_on"], strings.ToLower(value.Text(row["pays"])), today)
		if ok && premium > 0 && days(today, next) <= renewSoon {
			name := value.Text(row["policy"])
			if name == "" {
				name = "Unnamed policy"
			}
			add(name, "Premium", next, premium)
		}
	}
	sort.SliceStable(soon, func(i, j int) bool { return soon[i].on.Before(soon[j].on) })
	var out []line
	for _, d := range soon {
		out = append(out, d.line)
	}
	if o := e.Overview; len(o.Bills) > 0 {
		names := make([]string, len(o.Bills))
		for i, b := range o.Bills {
			names[i] = strings.ToUpper(b[:1]) + b[1:]
		}
		out = append(out, line{Name: "Regular bills not seen yet this month", Detail: strings.Join(names, ", "), Value: "about " + Rupees(o.BillsToCome)})
	}
	return out
}

func tone(x float64) string {
	switch {
	case x > 0.00005:
		return "up"
	case x < -0.00005:
		return "down"
	}
	return ""
}

func pctOrDash(x *float64) (string, string) {
	if x == nil {
		return "—", ""
	}
	return Pct(*x), tone(*x)
}

func (a *App) Report(ctx context.Context, p *store.Portfolio) (subject, html, text string, err error) {
	sum, err := a.Summary(ctx, p)
	if err != nil {
		return "", "", "", err
	}
	items, err := a.NoteNews(ctx, p)
	if err != nil {
		return "", "", "", err
	}
	note, _, _ := a.VoicedNotes(ctx, p, sum, items)
	today := time.Now().In(Zone)
	d := reportData{C: palette(p.Settings.Palette), Portfolio: p.Name, Day: today.Format("Monday, 2 January 2006"), URL: a.PublicURL(),
		NetWorth: Short(sum.NetWorth), Show: map[string]bool{}, Note: note}
	for _, s := range p.Settings.Report.Sections {
		d.Show[s] = true
	}
	if u := a.PublicURL(); u != "" {
		d.NewsURL = u + "/p/" + p.Slug + "/news"
	}
	if sum.PricedOn != nil {
		d.PricedOn = sum.PricedOn.Format("2 Jan 2006")
	}

	snaps, err := a.Store.Snapshots(ctx, p.ID)
	if err != nil {
		return "", "", "", err
	}
	todayKey := today.Format("2006-01-02")
	for i := len(snaps) - 1; i >= 0; i-- {
		if snaps[i].Day < todayKey {
			change := sum.NetWorth - snaps[i].NetWorth
			d.Change, d.ChangeTone = Signed(change)+" since "+dayName(snaps[i].Day), tone(change)
			break
		}
	}
	w, wt := pctOrDash(sum.Wealth.XIRR)
	b, bt := pctOrDash(sum.Wealth.Benchmark)
	d.Figures = []figure{
		{"Owned", Short(sum.Assets), ""},
		{"Owed", Short(sum.Liabilities), ""},
		{"Put in", Short(sum.Invested), ""},
		{"Wealth XIRR", w, wt},
		{sum.Benchmark + ", same money", b, bt},
	}
	if !sum.Wealth.Eligible {
		d.Figures[3].Value = fmt.Sprintf("after %d days", p.Settings.XIRRMinDays)
	}

	var held []value.Position
	for i, r := range sum.Summary.Sections {
		sec := sum.Sections[i]
		if len(r.Positions) == 0 && r.Value == 0 {
			continue
		}
		line := sectionLine{Name: sec.Name, Value: Short(r.Value)}
		if sec.Valuation != kinds.Liability && sec.Valuation != kinds.Balance && r.Invested > 0 {
			gain := r.Value - r.Unknown - r.Invested
			line.Gain, line.GainTone = Signed(gain), tone(gain)
		}
		line.XIRR, line.XIRRTone = pctOrDash(r.Returns.XIRR)
		if sec.Valuation != kinds.Liability && sec.Counts && sum.Assets > 0 {
			line.Share = PlainPct(r.Value/sum.Assets, 0)
		}
		d.Sections = append(d.Sections, line)
		held = append(held, r.Positions...)
	}

	movers, err := a.movers(ctx, held)
	if err != nil {
		return "", "", "", err
	}
	for _, m := range movers {
		if m.Tone == "up" && len(d.Gainers) < 3 {
			d.Gainers = append(d.Gainers, m)
		}
	}
	for i := len(movers) - 1; i >= 0; i-- {
		if movers[i].Tone == "down" && len(d.Losers) < 3 {
			d.Losers = append(d.Losers, movers[i])
		}
	}

	d.News = topStories(items, today)
	if h, err := a.LastHealth(ctx); err == nil {
		for _, c := range h.Checks {
			if !c.OK {
				d.Health = append(d.Health, c.Name+": "+c.Detail)
			}
		}
	}

	var hb, tb bytes.Buffer
	if err := htmlReport.Execute(&hb, d); err != nil {
		return "", "", "", err
	}
	if err := textReport.Execute(&tb, d); err != nil {
		return "", "", "", err
	}
	subject = fmt.Sprintf("%s: %s", p.Name, d.NetWorth)
	if d.Change != "" {
		subject += ", " + d.Change
	}
	return subject, hb.String(), tb.String(), nil
}

var keepUpper = map[string]bool{"ETF": true, "NAV": true, "IDCW": true, "ELSS": true, "SBI": true, "HDFC": true, "ICICI": true,
	"LIC": true, "ITC": true, "TCS": true, "NTPC": true, "ONGC": true, "BSE": true, "NSE": true, "UTI": true, "IT": true, "PSU": true, "SGB": true}

// NameCase recases exchange names, which arrive in capitals.
func NameCase(s string) string {
	if s == "" || s != strings.ToUpper(s) {
		return s
	}
	words := strings.Fields(strings.ToLower(s))
	for i, w := range words {
		bare := strings.ToUpper(strings.Trim(w, ".()"))
		switch {
		case keepUpper[bare]:
			words[i] = strings.ToUpper(w)
		case bare == "LTD":
			words[i] = "Ltd"
		default:
			words[i] = strings.ToUpper(w[:1]) + w[1:]
		}
	}
	return strings.Join(words, " ")
}

func dayName(iso string) string {
	t, err := time.Parse("2006-01-02", iso)
	if err != nil {
		return iso
	}
	if Today().Sub(t) <= 24*time.Hour {
		return "yesterday"
	}
	return t.Format("2 Jan")
}

func (a *App) movers(ctx context.Context, held []value.Position) ([]mover, error) {
	var isins []string
	for _, p := range held {
		if p.ISIN != "" && p.Price != nil {
			isins = append(isins, p.ISIN)
		}
	}
	prev, err := a.Store.PreviousPrices(ctx, isins)
	if err != nil {
		return nil, err
	}
	type ranked struct {
		mover
		by float64
	}
	var rs []ranked
	for _, p := range held {
		before, ok := prev[p.ISIN]
		if !ok || p.Price == nil || before <= 0 {
			continue
		}
		change := p.Quantity * (*p.Price - before)
		if math.Abs(change) < 1 {
			continue
		}
		rs = append(rs, ranked{mover{Name: NameCase(p.Name), Change: Signed(change), Tone: tone(change),
			Detail: fmt.Sprintf("%s to %s", Pct(*p.Price/before-1), Rupees(*p.Price))}, change})
	}
	sort.Slice(rs, func(i, j int) bool { return rs[i].by > rs[j].by })
	out := make([]mover, len(rs))
	for i, r := range rs {
		out[i] = r.mover
	}
	return out, nil
}

func (a *App) sendReport(ctx context.Context, portfolioID string) (string, error) {
	p, err := a.portfolio(ctx, portfolioID)
	if err != nil {
		return "", err
	}
	to := p.Settings.Report.To
	if len(to) == 0 {
		return "", fmt.Errorf("add an address to send the report to in Settings")
	}
	subject, html, text, err := a.Report(ctx, p)
	if err != nil {
		return "", err
	}
	if err := a.SendMail(ctx, to, subject, html, text); err != nil {
		return "", err
	}
	for _, t := range to {
		fact(ctx, "To", t)
	}
	return "Sent to " + plural(len(to), "address", "addresses"), nil
}

// topStories picks the stories to show; unjudged recent stories fill in when signal is thin (say, no AI key), and humbug and routine filings never do.
func topStories(items []store.NewsItem, now time.Time) []story {
	const most, least = 8, 3
	pick := func(it store.NewsItem, judged bool) story {
		s := story{Title: it.Title, Link: it.Link, Source: it.Source, Scrips: strings.Join(it.Scrips, ", "), Reason: it.Reason, Judged: judged}
		if it.PublishedAt != nil {
			s.Age = storyAge(now.Sub(*it.PublishedAt))
		}
		return s
	}
	var out []story
	for _, it := range items {
		if it.Verdict == "signal" && len(out) < most {
			out = append(out, pick(it, true))
		}
	}
	for _, it := range items {
		if len(out) >= least {
			break
		}
		if it.Verdict == "" {
			out = append(out, pick(it, false))
		}
	}
	return out
}

func storyAge(d time.Duration) string {
	switch h := int(d.Hours()); {
	case h < 1:
		return "just now"
	case h < 24:
		return fmt.Sprintf("%dh ago", h)
	case h < 48:
		return "yesterday"
	default:
		return fmt.Sprintf("%d days ago", h/24)
	}
}
