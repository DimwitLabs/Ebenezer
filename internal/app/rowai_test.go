package app

import (
	"reflect"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
)

func TestRowFromReplyKeepsOnlyWhatTheSectionCanTake(t *testing.T) {
	gold, _ := kinds.Get("gold")
	row, missing := RowFromReply(gold.Fields, map[string]any{
		"item": " Wedding band ", "metal": "gold 18k", "grams": float64(5), "bought_on": "15-Jul-2026", "cost": "1.8L", "karat": "18", "rate_then": "about seven thousand",
	})
	want := map[string]string{"item": "Wedding band", "metal": "Gold 18K", "grams": "5", "bought_on": "2026-07-15", "cost": "180000"}
	if !reflect.DeepEqual(row, want) || len(missing) != 0 {
		t.Fatalf("got %v, missing %v; want %v", row, missing, want)
	}

	row, missing = RowFromReply(gold.Fields, map[string]any{"item": "Coin", "metal": "Platinum", "grams": "a few", "bought_on": "last summer"})
	if !reflect.DeepEqual(row, map[string]string{"item": "Coin"}) || !reflect.DeepEqual(missing, []string{"Grams"}) {
		t.Fatalf("a row with nothing readable but its name: got %v, missing %v", row, missing)
	}

	stocks, _ := kinds.Get("stocks")
	if _, missing = RowFromReply(stocks.Fields, map[string]string{"symbol": "INFY", "action": "bought"}); !reflect.DeepEqual(missing, []string{"Date", "Action", "Quantity", "Price"}) {
		t.Fatalf("a choice that is not one of the choices is asked for again: missing %v", missing)
	}
}
