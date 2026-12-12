package store

import (
	"reflect"
	"testing"
)

func TestFoldTreatsABlankOptionalFieldAsTheSameRow(t *testing.T) {
	keys := []string{"date", "action", "quantity", "price"}
	full := map[string]any{"date": "2024-04-15", "symbol": "INFY", "action": "Buy", "quantity": "10", "price": "1450", "charges": "20"}
	bare := map[string]any{"date": "2024-04-15", "symbol": "INFY", "action": "Buy", "quantity": "10", "price": "1450"}
	copyOf := func(m map[string]any) map[string]any {
		out := map[string]any{}
		for k, v := range m {
			out[k] = v
		}
		return out
	}

	saved := []*savedRow{{id: "a", data: copyOf(full)}}
	fresh, filled := fold(saved, []map[string]any{copyOf(bare)}, "", keys)
	if len(fresh) != 0 || len(filled) != 0 || !reflect.DeepEqual(saved[0].data, full) {
		t.Fatalf("a blank field over a filled one: %d to insert, %d filled, saved %v; the saved row should stand untouched", len(fresh), len(filled), saved[0].data)
	}

	saved = []*savedRow{{id: "a", data: copyOf(bare)}}
	fresh, filled = fold(saved, []map[string]any{copyOf(full)}, "", keys)
	if len(fresh) != 0 || len(filled) != 1 || !reflect.DeepEqual(filled[0].data, full) {
		t.Fatalf("a filled field over a blank one: %d to insert, filled %v; the saved row should gain the charges", len(fresh), filled)
	}

	saved = []*savedRow{{id: "a", data: copyOf(full)}}
	more := copyOf(bare)
	more["quantity"] = "25"
	dearer := copyOf(full)
	dearer["charges"] = "35"
	other := copyOf(bare)
	other["symbol"] = "TCS"
	fresh, filled = fold(saved, []map[string]any{more, dearer, other}, "", keys)
	if len(fresh) != 3 || len(filled) != 0 {
		t.Fatalf("a different quantity, amount or scrip on the same day: %d to insert, %d filled; all three are their own rows", len(fresh), len(filled))
	}
}

func TestFoldMatchesEachSavedRowOnce(t *testing.T) {
	keys := []string{"date", "quantity"}
	fill := func() map[string]any { return map[string]any{"date": "2024-04-15", "quantity": "10"} }
	noted := map[string]any{"date": "2024-04-15", "quantity": "10", "note": "second fill"}

	fresh, filled := fold([]*savedRow{{id: "a", data: fill()}}, []map[string]any{fill(), noted}, "", keys)
	if len(fresh) != 2 || len(filled) != 0 {
		t.Fatalf("two fills against one saved: %d to insert, %d filled; the repeat goes to the insert and the second fill is new", len(fresh), len(filled))
	}
	fresh, filled = fold([]*savedRow{{id: "a", data: fill(), basis: BasisOpening}}, []map[string]any{noted}, "", keys)
	if len(fresh) != 1 || len(filled) != 0 {
		t.Fatalf("a trade is not an opening balance: %d to insert, %d filled", len(fresh), len(filled))
	}
	if fresh, _ = fold([]*savedRow{{id: "a", data: fill()}}, []map[string]any{noted}, "", nil); len(fresh) != 1 {
		t.Fatal("with no identifying fields nothing is merged")
	}
}

func TestFoldPrefersTheExactCopySoAReimportChangesNothing(t *testing.T) {
	keys := []string{"date", "quantity"}
	bare := func() map[string]any { return map[string]any{"date": "2024-04-15", "quantity": "10"} }
	full := func() map[string]any {
		return map[string]any{"date": "2024-04-15", "quantity": "10", "note": "second fill"}
	}
	for _, saved := range [][]*savedRow{{{id: "full", data: full()}, {id: "bare", data: bare()}}, {{id: "bare", data: bare()}, {id: "full", data: full()}}} {
		fresh, filled := fold(saved, []map[string]any{bare(), full()}, "", keys)
		if len(fresh) != 2 || len(filled) != 0 {
			t.Fatalf("the same two rows again, saved as %s then %s: %d to insert, %d filled; both are exact repeats and neither saved row should change", saved[0].id, saved[1].id, len(fresh), len(filled))
		}
	}
}
