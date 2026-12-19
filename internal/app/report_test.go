package app

import (
	"slices"
	"strings"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/store"
)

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
	return reportData{C: palette(nil), Spent: spentSoFar(e, today), Bills: billsDue(e, policies, today)}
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

func TestRichSetsNamesAndFiguresInBold(t *testing.T) {
	got := rich("**Infosys** is up 2.1%, or ₹9,200.")
	want := []span{{"Infosys", true}, {" is up ", false}, {"2.1%", true}, {", or ", false}, {"₹9,200", true}, {".", false}}
	if !slices.Equal(got, want) {
		t.Errorf("got %+v", got)
	}
}

func TestReportLinksToThePortfoliosNews(t *testing.T) {
	d := reportData{C: palette(nil), Portfolio: "Mum & Dad", Show: map[string]bool{"news": true}, NewsURL: "https://money.example/p/mum-dad/news",
		News: []story{{Title: "Results", Link: "https://example.com/a"}}}
	var hb, tb strings.Builder
	if err := htmlReport.Execute(&hb, d); err != nil {
		t.Fatal(err)
	}
	if err := textReport.Execute(&tb, d); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(hb.String(), `href="https://money.example/p/mum-dad/news"`) || !strings.Contains(hb.String(), "View all news") {
		t.Error("the HTML report has no View all news link")
	}
	if !strings.Contains(tb.String(), "View all news: https://money.example/p/mum-dad/news") {
		t.Error("the text report has no View all news link")
	}
}

func TestReportWearsThePortfoliosColour(t *testing.T) {
	d := reportData{C: palette(map[string]string{"primary": "#6750a4", "stray": "#000000"}), Portfolio: "Mum & Dad", Show: map[string]bool{}}
	var hb strings.Builder
	if err := htmlReport.Execute(&hb, d); err != nil {
		t.Fatal(err)
	}
	h := hb.String()
	if !strings.Contains(h, ".up { color: #6750a4; }") || strings.Contains(h, ReportPalette["primary"]) || !strings.Contains(h, "color:"+ReportPalette["ink"]) || strings.Contains(h, "ZgotmplZ") {
		t.Error("the report does not wear the portfolio's own colours over the defaults")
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
