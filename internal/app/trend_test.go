package app

import (
	"context"
	"fmt"
	"strconv"
	"testing"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

func TestXIRRTrendValuesWhatWasHeldAtEachYearEnd(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	a := New(st, Config{})
	u, err := st.CreateUser(ctx, "trend@example.com", "Trend", "x")
	if err != nil {
		t.Fatal(err)
	}
	p, err := st.CreatePortfolio(ctx, u, "Mine", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	sec := &store.Section{PortfolioID: p.ID, Kind: "stocks", Name: "Stocks", Valuation: kinds.Market, Counts: true}
	if err := st.CreateSection(ctx, sec); err != nil {
		t.Fatal(err)
	}
	const isin = "INE000A01011"
	for _, row := range []map[string]any{
		{"date": "2023-06-01", "isin": isin, "symbol": "ABC", "action": "Buy", "quantity": 10, "price": 100},
		{"date": "2024-06-03", "isin": isin, "symbol": "ABC", "action": "Buy", "quantity": 10, "price": 150},
		{"date": "2025-03-03", "isin": isin, "symbol": "ABC", "action": "Sell", "quantity": 5, "price": 180},
	} {
		if _, err := st.AddRow(ctx, sec.ID, row); err != nil {
			t.Fatal(err)
		}
	}
	day := func(s string) time.Time { d, _ := time.Parse("2006-01-02", s); return d }
	closes := []store.Price{{ISIN: isin, Day: day("2023-12-29"), Close: 120}, {ISIN: isin, Day: day("2024-12-31"), Close: 200}, {ISIN: isin, Day: day("2025-12-31"), Close: 220}}
	for y := 2026; y < Today().Year(); y++ {
		closes = append(closes, store.Price{ISIN: isin, Day: time.Date(y, 12, 31, 0, 0, 0, 0, time.UTC), Close: 230})
	}
	closes = append(closes, store.Price{ISIN: isin, Day: Today(), Close: 250})
	if err := st.SavePrices(ctx, "nse", nil, closes); err != nil {
		t.Fatal(err)
	}
	ends := map[string]string{"2023": "2023-12-29", "2024": "2024-12-31"}
	for y := 2025; y < Today().Year(); y++ {
		ends[strconv.Itoa(y)] = fmt.Sprintf("%d-12-31", y)
	}
	if err := st.SetSetting(ctx, yearEndsSetting, ends); err != nil {
		t.Fatal(err)
	}
	p.Settings.XIRRMinDays = 0
	tr, err := a.XIRRTrend(ctx, p, "all")
	if err != nil {
		t.Fatal(err)
	}
	if tr.Fetching || len(tr.Points) != Today().Year()-2023+1 {
		t.Fatalf("fetching %v, %d points", tr.Fetching, len(tr.Points))
	}
	if got := tr.Points[0]; got.Day != "2023-12-29" || got.Value != 1200 || got.Invested != 1000 || got.XIRR == nil || *got.XIRR <= 0 {
		t.Fatalf("2023 = %+v", got)
	}
	if got := tr.Points[1]; got.Value != 4000 {
		t.Fatalf("2024 holds 20 at 200, got %+v", got)
	}
	if got := tr.Points[2]; got.Value != 15*220 {
		t.Fatalf("2025 holds 15 after the sale, got %+v", got)
	}
	if len(tr.Options) != 2 || tr.Options[1].Name != "Stocks" {
		t.Fatalf("options = %+v", tr.Options)
	}
}

func TestOnePersonsSaleNeverUsesUpAnothersUnits(t *testing.T) {
	rows := []map[string]any{
		{"date": "2024-01-01", "isin": "INE009A01021", "action": "Buy", "quantity": "10", "price": "100", "whose": "Asha's"},
		{"date": "2024-02-01", "isin": "INE009A01021", "action": "Sell", "quantity": "10", "price": "120", "whose": "Mine"},
	}
	got := holdingsByOwner("stocks", rows)
	held := 0.0
	for _, d := range got {
		held += d.Quantity
	}
	if held != 10 {
		t.Fatalf("Asha's 10 should still be held, got %v", got)
	}
}
