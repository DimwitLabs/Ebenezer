package app

import (
	"fmt"
	"strings"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/store"
	"github.com/DimwitLabs/ebenezer/internal/value"
)

func TestPositionsListsEveryHoldingForAsk(t *testing.T) {
	var r value.Result
	for i := range 40 {
		v := float64(1000 * (i + 1))
		r.Positions = append(r.Positions, value.Position{Name: fmt.Sprintf("Scrip %d", i), Value: v, Invested: 20000})
		r.Value += v
	}
	note := &ledger{}
	note.positions(store.Section{}, r, false)
	if !strings.Contains(note.String(), "…and 25 more") || strings.Contains(note.String(), "Scrip 0:") {
		t.Fatalf("a note should keep the 15 biggest:\n%s", note)
	}
	ask := &ledger{every: true}
	ask.positions(store.Section{}, r, false)
	got := ask.String()
	if strings.Contains(got, "more") || !strings.Contains(got, "Scrip 0: value ₹1k, cost ₹20k; loss ₹19k, 95.0%") {
		t.Fatalf("Ask should list every holding with its own gain or loss:\n%s", got)
	}
}
