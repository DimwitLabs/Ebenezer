package app

import (
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/market"
)

func TestBSENeverRenamesAnNSEScrip(t *testing.T) {
	qs := []market.Quote{{ISIN: "A", Symbol: "BSEA", Name: "Bse A", BSECode: "5"}, {ISIN: "B", Symbol: "BSEB", Name: "Bse B"}}
	secs, _ := toStore(qs, map[string]bool{"A": true})
	if secs[0].Symbol != "" || secs[0].Name != "" || secs[0].BSECode != "5" || secs[1].Name != "Bse B" || secs[1].Symbol != "BSEB" {
		t.Errorf("got %+v", secs)
	}
}
