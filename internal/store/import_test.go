package store

import (
	"context"
	"strings"
	"testing"
)

func TestALaterStatementKeepsTheOpeningBalanceButAnEarlierOneReplacesIt(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	u, err := st.CreateUser(ctx, "import@example.com", "Import", "hash")
	if err != nil {
		t.Fatal(err)
	}
	p, err := st.CreatePortfolio(ctx, u, "Mine", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	sec := &Section{PortfolioID: p.ID, Kind: "funds", Name: "Funds", Valuation: "nav", Counts: true}
	if err := st.CreateSection(ctx, sec); err != nil {
		t.Fatal(err)
	}
	trade := func(day string) map[string]any {
		return map[string]any{"date": day, "isin": "INF000A01001", "units": "10", "amount": "1000"}
	}
	load := func(basis string, rows ...map[string]any) int {
		t.Helper()
		imp, err := st.Import(ctx, sec.ID, ImportBatch{Source: "test", UserID: u.ID, Rows: rows, Basis: basis})
		if err != nil {
			t.Fatal(err)
		}
		return imp.Replaced
	}
	load(BasisOpening, map[string]any{"date": "2024-04-01", "isin": "INF000A01001", "units": "100", "_basis": "opening"})
	load("", trade("2024-05-10"))
	if got := load("", trade("2024-08-10")); got != 0 {
		t.Fatalf("later trades replaced %d rows; the opening balance should stay", got)
	}
	if got := load("", trade("2023-12-01")); got != 1 {
		t.Fatalf("an older trade replaced %d rows; it should replace the opening balance", got)
	}
}

func TestAnImportFillsBlanksInSavedRowsAndKeepsDifferentOnes(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	u, err := st.CreateUser(ctx, "fill@example.com", "Fill", "hash")
	if err != nil {
		t.Fatal(err)
	}
	p, err := st.CreatePortfolio(ctx, u, "Mine", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	sec := &Section{PortfolioID: p.ID, Kind: "stocks", Name: "Stocks", Valuation: "market", Counts: true}
	if err := st.CreateSection(ctx, sec); err != nil {
		t.Fatal(err)
	}
	keys := []string{"date", "action", "quantity", "price"}
	trade := func(extra ...string) map[string]any {
		m := map[string]any{"date": "2024-04-15", "symbol": "INFY", "action": "Buy", "quantity": "10", "price": "1450"}
		for i := 0; i+1 < len(extra); i += 2 {
			m[extra[i]] = extra[i+1]
		}
		return m
	}
	load := func(rows ...map[string]any) *Import {
		t.Helper()
		imp, err := st.Import(ctx, sec.ID, ImportBatch{Source: "test", UserID: u.ID, Rows: rows, Keys: keys})
		if err != nil {
			t.Fatal(err)
		}
		return imp
	}
	count := func() int {
		t.Helper()
		rows, err := st.Rows(ctx, sec.ID)
		if err != nil {
			t.Fatal(err)
		}
		return len(rows)
	}
	if imp := load(trade()); imp.Added != 1 {
		t.Fatalf("first import added %d", imp.Added)
	}
	if imp := load(trade("charges", "20")); imp.Added != 0 || imp.Filled != 1 || count() != 1 {
		t.Fatalf("the same trade with its charges: added %d, filled %d, %d rows; it should fill the saved row", imp.Added, imp.Filled, count())
	}
	rows, _ := st.Rows(ctx, sec.ID)
	if !strings.Contains(string(rows[0].Data), "charges") {
		t.Fatalf("the saved row did not gain its charges: %s", rows[0].Data)
	}
	if imp := load(trade()); imp.Added != 0 || imp.Filled != 0 || count() != 1 {
		t.Fatalf("the same trade without its charges: added %d, filled %d, %d rows; the blank must not add a row or wipe the charges", imp.Added, imp.Filled, count())
	}
	if rows, _ = st.Rows(ctx, sec.ID); !strings.Contains(string(rows[0].Data), "charges") {
		t.Fatalf("a blank wiped the charges: %s", rows[0].Data)
	}
	if imp := load(trade("charges", "20"), trade("charges", "20")); imp.Added != 1 || count() != 2 {
		t.Fatalf("two identical fills: added %d, %d rows; the second is its own trade", imp.Added, count())
	}
	if imp := load(trade("quantity", "25"), trade("symbol", "TCS"), trade("charges", "35")); imp.Added != 3 || count() != 5 {
		t.Fatalf("a different quantity, scrip or amount: added %d, %d rows; each is its own row", imp.Added, count())
	}
	later := func(extra ...string) map[string]any {
		return trade(append([]string{"date", "2024-05-02"}, extra...)...)
	}
	load(later())
	if imp := load(later("charges", "20"), later("charges", "20")); imp.Filled != 1 || imp.Added != 1 || count() != 7 {
		t.Fatalf("one saved trade, then two identical fuller ones: filled %d, added %d, %d rows; the second must not be lost to the first's hash", imp.Filled, imp.Added, count())
	}
	if imp := load(later("charges", "20"), later("charges", "20")); imp.Filled != 0 || imp.Added != 0 || count() != 7 {
		t.Fatalf("the same two again: filled %d, added %d, %d rows; a repeat import changes nothing", imp.Filled, imp.Added, count())
	}
}
