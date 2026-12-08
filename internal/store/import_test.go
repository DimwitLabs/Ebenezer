package store

import (
	"context"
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
