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

var ReportSections = []string{"summary", "note", "sections", "movers", "read", "news", "spends", "bills", "health"}

//go:embed report.html
var reportHTML string

//go:embed report.txt
var reportText string

var (
	htmlReport = htmltemplate.Must(htmltemplate.New("report").Funcs(htmltemplate.FuncMap{"rich": rich,
		"brand": func() htmltemplate.CSS { return brandFont }, "plain": func() htmltemplate.CSS { return plainFont }, "outlook": func() htmltemplate.HTML { return outlookFont }}).Parse(reportHTML))
	textReport = texttemplate.Must(texttemplate.New("report").Funcs(texttemplate.FuncMap{"unmark": unmark}).Parse(reportText))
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
	BrandFont, PlainFont          string
	Parts                         []string
	NetWorth, Change, ChangeTone  string
	Figures                       []figure
	Note                          Note
	Sections                      []sectionLine
	Gainers, Losers               []line
	Read                          string
	News                          []story
	Spent                         *spent
	Bills                         []line
	Health                        []string
}

// With hands a nested template its value along with the colours, which it cannot reach otherwise.
func (d reportData) With(v any) map[string]any { return map[string]any{"C": d.C, "V": v} }

// ReadLinks: the summary links to all the news only when the stories, which do so themselves, are left out.
func (d reportData) ReadLinks() bool { return d.NewsURL != "" && !slices.Contains(d.Parts, "news") }

// has reports whether a part has anything to show; one that does not is left out rather than sent empty.
func (d reportData) has(part string) bool {
	switch part {
	case "sections":
		return len(d.Sections) > 0
	case "movers":
		return len(d.Gainers)+len(d.Losers) > 0
	case "read":
		return d.Read != ""
	case "news":
		return len(d.News) > 0
	case "spends":
		return d.Spent != nil
	case "bills":
		return len(d.Bills) > 0
	case "health":
		return len(d.Health) > 0
	}
	return true
}

// The subject gives the net worth only when the summary is among them.
func (d reportData) render(sections []string) (subject, html, text string, err error) {
	d.Parts = nil
	for _, part := range sections {
		if d.has(part) {
			d.Parts = append(d.Parts, part)
		}
	}
	var hb, tb bytes.Buffer
	if err := htmlReport.Execute(&hb, d); err != nil {
		return "", "", "", err
	}
	if err := textReport.Execute(&tb, d); err != nil {
		return "", "", "", err
	}
	subject = d.Portfolio + ": " + d.Day
	if slices.Contains(sections, "summary") {
		subject = d.Portfolio + ": " + d.NetWorth
		if d.Change != "" {
			subject += ", " + d.Change
		}
	}
	return subject, hb.String(), tb.String(), nil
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

// ReportPreview renders the report with the fonts at this server's own address, which need not be the public one.
func (a *App) ReportPreview(ctx context.Context, p *store.Portfolio, sections []string) (subject, html string, err error) {
	d, err := a.reportData(ctx, p)
	if err != nil {
		return "", "", err
	}
	d.fonts(a.cfg.Static, "")
	subject, html, _, err = d.render(sections)
	return subject, html, err
}

func (a *App) reportData(ctx context.Context, p *store.Portfolio) (d reportData, err error) {
	sum, err := a.Summary(ctx, p)
	if err != nil {
		return d, err
	}
	items, err := a.NoteNews(ctx, p)
	if err != nil {
		return d, err
	}
	note, _, _ := a.VoicedNotes(ctx, p, sum, items)
	today := time.Now().In(Zone)
	d = reportData{C: palette(p.Settings.Palette), Portfolio: p.Name, Day: today.Format("Monday, 2 January 2006"), URL: a.PublicURL(),
		NetWorth: Short(sum.NetWorth), Note: note}
	if u := a.PublicURL(); u != "" {
		d.NewsURL = u + "/p/" + p.Slug + "/news"
	}
	if sum.PricedOn != nil {
		d.PricedOn = sum.PricedOn.Format("2 Jan 2006")
	}

	snaps, err := a.Store.Snapshots(ctx, p.ID)
	if err != nil {
		return d, err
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
		row := sectionLine{Name: sec.Name, Value: Short(r.Value)}
		if sec.Valuation != kinds.Liability && sec.Valuation != kinds.Balance && r.Invested > 0 {
			gain := r.Value - r.Unknown - r.Invested
			row.Gain, row.GainTone = Signed(gain), tone(gain)
		}
		row.XIRR, row.XIRRTone = pctOrDash(r.Returns.XIRR)
		if sec.Valuation != kinds.Liability && sec.Counts && sum.Assets > 0 {
			row.Share = PlainPct(r.Value/sum.Assets, 0)
		}
		d.Sections = append(d.Sections, row)
		held = append(held, r.Positions...)
	}

	movers, err := a.movers(ctx, held)
	if err != nil {
		return d, err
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

	if read, err := a.NewsRead(ctx, p); err != nil {
		return d, err
	} else if read != nil {
		d.Read = read.Text
	}
	e, err := a.Expenses(ctx, p)
	if err != nil {
		return d, err
	}
	d.Spent = spentSoFar(e, Today())
	d.Bills = billsDue(e, sum.policies, Today())
	return d, nil
}

var keepUpper = map[string]bool{"ETF": true, "NAV": true, "IDCW": true, "ELSS": true, "SBI": true, "HDFC": true, "ICICI": true, "LIC": true, "ITC": true, "TCS": true, "NTPC": true, "ONGC": true, "BSE": true, "NSE": true, "UTI": true, "IT": true, "PSU": true, "SGB": true, "PPF": true, "EPF": true, "VPF": true, "NPS": true, "FD": true, "RD": true, "NSC": true, "KVP": true, "SSY": true, "ULIP": true, "HUF": true, "NRE": true, "NRO": true, "PNB": true, "IDFC": true, "IDBI": true, "HSBC": true, "RBL": true, "UPI": true, "EMI": true}

// A word with a digit in it is a code, like a bond series, and a run of I, V and X is a numeral.
var codeWord = regexp.MustCompile(`\d|^[IVX]+$`)
var nameParts = regexp.MustCompile(`[^\s()-]+`)

// The exchange runs a gold bond's name together: 2.50%GOLDBONDS2029SR-IX.
var goldBond = regexp.MustCompile(`^(?i)([\d.]+)% ?GOLD ?BONDS? ?(\d{4}) ?(SR|TR)[- ]?([IVX]+)$`)

// NameCase recases exchange names, which arrive in capitals.
func NameCase(s string) string {
	if m := goldBond.FindStringSubmatch(strings.TrimSpace(s)); m != nil {
		return fmt.Sprintf("SGB %s%% %s %s %s", m[1], m[2], map[string]string{"SR": "Series", "TR": "Tranche"}[strings.ToUpper(m[3])], strings.ToUpper(m[4]))
	}
	if s == "" || s != strings.ToUpper(s) {
		return s
	}
	return nameParts.ReplaceAllStringFunc(s, func(w string) string {
		bare := strings.TrimSuffix(w, ".")
		switch {
		case keepUpper[bare] || codeWord.MatchString(bare):
			return w
		case bare == "LTD":
			return "Ltd"
		}
		return w[:1] + strings.ToLower(w[1:])
	})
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

func (a *App) movers(ctx context.Context, held []value.Position) ([]line, error) {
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
		line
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
		rs = append(rs, ranked{line{Name: NameCase(p.Name), Value: Signed(change), Tone: tone(change),
			Detail: fmt.Sprintf("%s to %s", Pct(*p.Price/before-1), Rupees(*p.Price))}, change})
	}
	sort.Slice(rs, func(i, j int) bool { return rs[i].by > rs[j].by })
	out := make([]line, len(rs))
	for i, r := range rs {
		out[i] = r.line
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
	d, err := a.reportData(ctx, p)
	if err != nil {
		return "", err
	}
	if u := a.PublicURL(); u != "" {
		d.fonts(a.cfg.Static, u)
	}
	subject, html, text, err := d.render(p.Settings.Report.Sections)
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
