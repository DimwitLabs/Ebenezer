package server

import (
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/app"
)

func TestCardReadOffersOnlyWhatWouldSave(t *testing.T) {
	read := func(row map[string]string) app.RowReply { return cardRead(app.RowReply{Row: row, Ready: true}) }
	if got := read(map[string]string{"bank": "HDFC Bank", "name": "Regalia", "statement_day": "12", "limit": "300000"}); !got.Ready || got.Row["kind"] != "credit" {
		t.Fatalf("a whole credit card should be offered, shown as credit: %+v", got)
	}
	if !read(map[string]string{"bank": "American Express", "name": "Platinum", "kind": "charge", "statement_day": "12"}).Ready {
		t.Fatal("a charge card needs no limit")
	}
	for name, row := range map[string]map[string]string{
		"no limit":    {"bank": "HDFC Bank", "name": "Regalia", "statement_day": "12"},
		"day 45":      {"bank": "HDFC Bank", "name": "Regalia", "statement_day": "45", "limit": "300000"},
		"due 90 days": {"bank": "HDFC Bank", "name": "Regalia", "statement_day": "12", "limit": "300000", "due_days": "90"},
		"interest 42": {"bank": "HDFC Bank", "name": "Regalia", "statement_day": "12", "limit": "300000", "interest": "42"},
	} {
		if got := read(row); got.Ready || got.Reply == "" {
			t.Fatalf("%s should be held back with a reason: %+v", name, got)
		}
	}
}
