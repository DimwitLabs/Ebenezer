package store

import (
	"context"
	"testing"
)

func TestFundsAreFoundByEveryWordDirectGrowthFirst(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	secs := []Security{
		{ISIN: "INF000R01001", Name: "Pickwick Blue Chip Fund - Regular Plan - Growth", Kind: "fund"},
		{ISIN: "INF000D01002", Name: "Pickwick Blue Chip Fund - Direct Plan - Growth", Kind: "fund"},
		{ISIN: "INF000D01003", Name: "Pickwick Blue Chip Fund - Direct Plan - IDCW", Kind: "fund"},
		{ISIN: "INF000X01004", Name: "Nickleby Blue Chip Fund - Direct Plan - Growth", Kind: "fund"},
		{ISIN: "INE000S01005", Name: "Pickwick Blue Chip Ltd", Kind: "stock"},
	}
	if err := st.SavePrices(ctx, "amfi", secs, nil); err != nil {
		t.Fatal(err)
	}
	got, err := st.MatchFunds(ctx, "Pickwick Blue Chip Fund", 8)
	if err != nil {
		t.Fatal(err)
	}
	var isins []string
	for _, s := range got {
		isins = append(isins, s.ISIN)
	}
	want := []string{"INF000D01002", "INF000D01003", "INF000R01001"}
	if len(isins) != len(want) {
		t.Fatalf("got %v, want %v", isins, want)
	}
	for i := range want {
		if isins[i] != want[i] {
			t.Fatalf("got %v, want %v", isins, want)
		}
	}
	if none, _ := st.MatchFunds(ctx, "the fund", 8); len(none) != 0 {
		t.Fatalf("filler words alone matched %d funds", len(none))
	}
}

func TestBondsAreFoundByWhatPeopleCallThem(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	secs := []Security{
		{ISIN: "IN0020180561", Symbol: "SGBFEB27", Name: "2.50%GOLDBONDS2027SR-VI", Kind: "bond"},
		{ISIN: "IN0020200153", Symbol: "SGBAUG28V", Name: "Sovereign Gold Bonds 2020-21 V", Kind: "bond"},
		{ISIN: "IN0020230051", Symbol: "726GS2033", Name: "GOI LOAN  7.26% 2033", Kind: "bond"},
		{ISIN: "IN0020210012", Symbol: "833GS2036", Name: "GOI LOAN 8.33% 2036", Kind: "bond"},
		{ISIN: "IN002026Y188", Symbol: "182D040227", Name: "GOI TBILL 182D-04/02/27", Kind: "bond"},
	}
	if err := st.SavePrices(ctx, "nse", secs, nil); err != nil {
		t.Fatal(err)
	}
	for q, want := range map[string]string{"sovereign gold 2028": "SGBAUG28V", "gold bond 2027": "SGBFEB27", "7.26 gs 2033": "726GS2033", "gsec 2033": "726GS2033", "t-bill": "182D040227", "IN0020200153": "SGBAUG28V"} {
		got, err := st.SearchSecurities(ctx, q, "bond", 5)
		if err != nil {
			t.Fatal(err)
		}
		if len(got) == 0 || got[0].Symbol != want {
			t.Errorf("%q: want %s first, got %+v", q, want, got)
		}
	}
}
