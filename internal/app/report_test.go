package app

import (
	"os"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/DimwitLabs/ebenezer/internal/store"
)

// sampleReport has every part, and is what the sample-data app's report preview is made from.
func sampleReport() reportData {
	today := day("2026-12-15")
	cards := []store.Card{
		{ID: "e", Name: "Everyday", Kind: "credit", StatementDay: 5, DueDays: 20, StatementOn: day("2026-12-05"), StatementBalance: 38420},
		{ID: "r", Name: "Reserve", Kind: "charge", StatementDay: 25, DueDays: 18, StatementOn: day("2026-11-25"), StatementBalance: 21880},
	}
	sp := func(d, item, cat string, amount float64) store.Spend {
		return store.Spend{Day: day(d), Item: item, Category: cat, Amount: amount, PaidWith: Cash}
	}
	e := &Expenses{Spends: []store.Spend{
		sp("2026-12-01", "Rent", "Home", 32000), sp("2026-12-06", "Groceries", "Food", 8640), sp("2026-12-09", "Cab", "Travel", 2310), sp("2026-12-12", "Swiggy", "Food", 1180),
		sp("2026-11-01", "Rent", "Home", 32000), sp("2026-11-08", "Groceries", "Food", 6900), sp("2026-11-20", "Airtel postpaid", "Bills", 799),
		sp("2026-10-20", "Airtel postpaid", "Bills", 799), sp("2026-10-01", "Rent", "Home", 32000),
	}}
	for _, c := range cards {
		e.Cards = append(e.Cards, StateOf(c, nil, today))
	}
	e.Overview = overview(e.Spends, e.Cards, today)
	policies := []map[string]any{{"policy": "Family health cover", "premium": 24800.0, "renews_on": "2026-01-04", "pays": "Yearly"}}
	return reportData{C: palette(nil), Portfolio: "Family", Day: "Tuesday, 15 December 2026", PricedOn: "14 Dec 2026", NetWorth: "₹48.20L", Change: "+₹18,400 since yesterday", ChangeTone: "up",
		Figures: []figure{{"Owned", "₹61.40L", ""}, {"Owed", "₹13.20L", ""}, {"Put in", "₹39.80L", ""}, {"Wealth XIRR", "+13.4%", "up"}, {"Nifty 50, same money", "+11.2%", "up"}},
		Note: Note{Lead: "A steady week, and you are ahead of the index.", Signoff: "E. Ebenezer",
			Lines: []NoteLine{{Text: "Equity is up ₹18,400 since yesterday, most of it from Infosys."}, {Text: "Your loans cost 8.5% a year, less than your wealth earns."}}},
		Sections: []sectionLine{{"Stocks", "₹18.60L", "+₹4.10L", "up", "+15.2%", "up", "30%"}, {"Mutual Funds", "₹24.90L", "+₹5.30L", "up", "+12.8%", "up", "41%"}, {"Home Loan", "₹13.20L", "", "", "—", "", ""}},
		Gainers:  []line{{"Infosys", "+2.1% to ₹1,624", "+₹9,200", "up"}, {"HDFC Bank", "+0.8% to ₹1,780", "+₹4,150", "up"}},
		Losers:   []line{{"ITC", "-1.4% to ₹432", "-₹2,300", "down"}},
		Read:     "**Infosys** raised its full-year guidance to 4.5%, the story that changes most for you. **HDFC Bank** finished moving its loan book, which takes away a worry the last two quarters carried. Six other stories were noise.",
		News: []story{{Title: "Infosys lifts full-year revenue guidance", Link: "https://example.com/infosys", Source: "Example Business", Scrips: "INFY", Reason: "Guidance is now 4.5%, up from 3.5%.", Age: "5h ago", Judged: true},
			{Title: "HDFC Bank completes merger integration", Link: "https://example.com/hdfc", Source: "Example Markets", Scrips: "HDFCBANK", Reason: "Costs tied to the merger end this quarter.", Age: "yesterday", Judged: true}},
		Spent: spentSoFar(e, today), Bills: billsDue(e, policies, today), Health: []string{"AMFI: did not answer in 30 seconds"}}
}

func TestReportKeepsTheOrderItIsGiven(t *testing.T) {
	d := sampleReport()
	order := slices.Clone(ReportSections)
	slices.Reverse(order)
	_, html, text, err := d.render(order)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(html, "ZgotmplZ") {
		t.Error("a style was refused by the template")
	}
	titles := map[string]string{"summary": "Net worth", "note": "A steady week", "sections": "By section", "movers": "Last trading day", "read": "News summary", "news": "Top stories", "spends": "Spending this month", "bills": "Upcoming bills", "health": "Some sources"}
	h, x := -1, -1
	for _, part := range order {
		ih, ix := strings.Index(html, `data-part="`+part+`"`), strings.Index(text, titles[part])
		if ih <= h || ix <= x {
			t.Errorf("%s is missing or out of order: html %d after %d, text %d after %d", part, ih, h, ix, x)
		}
		h, x = ih, ix
	}
}

func TestReportSubjectKeepsNetWorthToTheSummary(t *testing.T) {
	d := sampleReport()
	with, _, _, _ := d.render([]string{"news", "summary"})
	without, html, text, _ := d.render([]string{"bills", "spends"})
	if with != "Family: ₹48.20L, +₹18,400 since yesterday" || without != "Family: Tuesday, 15 December 2026" {
		t.Errorf("subjects %q and %q", with, without)
	}
	if strings.Contains(html+text, "48.20L") {
		t.Error("a report without the summary still carries the net worth")
	}
}

func TestReportLeavesOutEmptyParts(t *testing.T) {
	_, html, _, err := reportData{C: palette(nil), Portfolio: "New"}.render(ReportSections)
	if err != nil {
		t.Fatal(err)
	}
	for _, part := range []string{"sections", "movers", "read", "news", "spends", "bills", "health"} {
		if strings.Contains(html, `data-part="`+part+`"`) {
			t.Errorf("an empty %s was sent", part)
		}
	}
}

func TestReportMoneyParts(t *testing.T) {
	d := sampleReport()
	if d.Spent.Total != "₹44,130" || d.Spent.Compare != "₹5,230 more than by this day in November" || d.Spent.Top[0] != (line{"Home", "73% of the month", "₹32,000", ""}) {
		t.Errorf("spent %+v", d.Spent)
	}
	want := []line{{"Reserve", "Card bill, was due 13 Dec", "₹21,880", "down"}, {"Everyday", "Card bill, due 25 Dec, in 10 days", "₹38,420", ""},
		{"Family health cover", "Premium, due 4 Jan, in 20 days", "₹24,800", ""}, {"Regular bills not seen yet this month", "Airtel postpaid", "about ₹799", ""}}
	if !slices.Equal(d.Bills, want) {
		t.Errorf("bills %+v", d.Bills)
	}
}

func TestRefundsDoNotBendTheShares(t *testing.T) {
	today := day("2026-12-15")
	for _, refund := range []float64{-500, -1000, -5000} {
		e := &Expenses{Spends: []store.Spend{{Day: day("2026-12-03"), Category: "Shopping", Amount: 1000}, {Day: day("2026-12-04"), Category: "Refunds", Amount: refund}}}
		e.Overview = overview(e.Spends, nil, today)
		if s := spentSoFar(e, today); len(s.Top) != 1 || s.Top[0].Detail != "100% of the month" {
			t.Errorf("with a refund of %v: %+v", refund, s.Top)
		}
	}
}

func TestRichSetsNamesAndFiguresInBold(t *testing.T) {
	got := rich("**Infosys** is up 2.1%, or ₹9,200.")
	want := []span{{"Infosys", true}, {" is up ", false}, {"2.1%", true}, {", or ", false}, {"₹9,200", true}, {".", false}}
	if !slices.Equal(got, want) {
		t.Errorf("got %+v", got)
	}
}

func TestReportLoadsItsFontsFromThisServer(t *testing.T) {
	d := sampleReport()
	d.fonts(fstest.MapFS{"assets/bricolage-grotesque-latin-standard-normal-a1.woff2": {}, "assets/roboto-flex-latin-wdth-normal-b2.woff2": {}}, "https://money.example")
	_, html, _, _ := d.render([]string{"summary"})
	for _, u := range []string{"https://money.example/assets/bricolage-grotesque-latin-standard-normal-a1.woff2", "https://money.example/assets/roboto-flex-latin-wdth-normal-b2.woff2"} {
		if !strings.Contains(html, "url('"+u+"')") {
			t.Errorf("no %s", u)
		}
	}
}

func TestReportLinksToThePortfoliosNews(t *testing.T) {
	d := sampleReport()
	d.NewsURL = "https://money.example/p/mum-dad/news"
	_, html, text, err := d.render([]string{"news"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(html, `href="https://money.example/p/mum-dad/news"`) || !strings.Contains(text, "View all news: https://money.example/p/mum-dad/news") {
		t.Error("the report has no View all news link")
	}
}

func TestReportWearsThePortfoliosColour(t *testing.T) {
	d := sampleReport()
	d.C = palette(map[string]string{"primary": "#6750a4", "stray": "#000000"})
	_, h, _, err := d.render(ReportSections)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(h, ".up { color: #6750a4; }") || strings.Contains(h, ReportPalette["primary"]) || !strings.Contains(h, "color:"+ReportPalette["ink"]) {
		t.Error("the report does not wear the portfolio's own colours over the defaults")
	}
}

// The sample-data app has no server to render a report, so it arranges the parts of this one; WRITE_SAMPLE=1 rewrites it.
func TestSampleReportIsCurrent(t *testing.T) {
	const path = "../../web/shots/report.html"
	_, html, _, err := sampleReport().render(ReportSections)
	if err != nil {
		t.Fatal(err)
	}
	if os.Getenv("WRITE_SAMPLE") != "" {
		if err := os.WriteFile(path, []byte(html), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if had, _ := os.ReadFile(path); string(had) != html {
		t.Error("web/shots/report.html is out of date; run WRITE_SAMPLE=1 go test ./internal/app")
	}
}

func TestReportLinksToAllNewsOnce(t *testing.T) {
	d := sampleReport()
	d.NewsURL = "https://ebenezer.example/p/family/news"
	for _, parts := range [][]string{{"read"}, {"news"}, {"read", "news"}} {
		_, html, text, _ := d.render(parts)
		if h, x := strings.Count(html, "View all news"), strings.Count(text, "View all news"); h != 1 || x != 1 {
			t.Errorf("%v links to all news %d times in the email and %d in its plain text", parts, h, x)
		}
	}
}
