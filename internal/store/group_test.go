package store

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
)

func TestAGroupedPortfolioMergesItsPartsAndShowsOnlyWhatItsPeopleShare(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	me, _ := st.CreateUser(ctx, "me@example.com", "Me", "hash")
	asha, _ := st.CreateUser(ctx, "asha@example.com", "Asha", "hash")
	portfolio := func(u *User, name string) (*Portfolio, *Section) {
		t.Helper()
		p, err := st.CreatePortfolio(ctx, u, name, "INR", 4)
		if err != nil {
			t.Fatal(err)
		}
		sec := &Section{PortfolioID: p.ID, Kind: "stocks", Name: "Stocks", Valuation: "market", Counts: true}
		if err := st.CreateSection(ctx, sec); err != nil {
			t.Fatal(err)
		}
		if _, err := st.AddRow(ctx, sec.ID, map[string]any{"date": "2024-04-01", "isin": "INE009A01021", "quantity": "10"}); err != nil {
			t.Fatal(err)
		}
		if err := st.ReplaceHoldings(ctx, sec.ID, []Holding{{Key: "INE009A01021", ISIN: "INE009A01021", Quantity: 10, Cost: 1000}}); err != nil {
			t.Fatal(err)
		}
		return p, sec
	}
	mine, _ := portfolio(me, "Mine")
	hers, _ := portfolio(asha, "Asha's")
	if err := st.SetMember(ctx, hers.ID, me.ID, true); err != nil {
		t.Fatal(err)
	}
	group, err := st.CreatePortfolio(ctx, me, "Household", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	group.Settings.Parts = []string{mine.ID, hers.ID}
	if err := st.UpdatePortfolio(ctx, group); err != nil {
		t.Fatal(err)
	}
	hers.Settings.AI = AIOff
	if err := st.UpdatePortfolio(ctx, hers); err != nil {
		t.Fatal(err)
	}
	if g, err := st.Portfolio(ctx, group.ID, me.ID); err != nil || g.Settings.AI != AIAll {
		t.Fatalf("a group keeps the level it was given, got %+v, %v", g, err)
	}
	if _, err := st.pool.Exec(ctx, st.q(`UPDATE {s}.portfolios SET settings = settings - 'ai' WHERE id = $1`), group.ID); err != nil {
		t.Fatal(err)
	}
	g, err := st.Portfolio(ctx, group.ID, me.ID)
	if err != nil || g.Settings.AI != AIOff {
		t.Fatalf("a group saved with no level takes its most private part's, got %+v, %v", g, err)
	}
	g.Color = "#123456"
	if err := st.UpdatePortfolio(ctx, g); err != nil {
		t.Fatal(err)
	}
	hers.Settings.AI = AIAsk
	if err := st.UpdatePortfolio(ctx, hers); err != nil {
		t.Fatal(err)
	}
	if g, err = st.Portfolio(ctx, group.ID, me.ID); err != nil || g.Settings.AI != AIAsk {
		t.Fatalf("a save that leaves the level alone must not pin it; the group should still follow its parts, got %+v, %v", g, err)
	}
	g.Settings.AI = AIOff
	if err := st.UpdatePortfolio(ctx, g); err != nil {
		t.Fatal(err)
	}
	hers.Settings.AI = AIAll
	if err := st.UpdatePortfolio(ctx, hers); err != nil {
		t.Fatal(err)
	}
	if g, err = st.Portfolio(ctx, group.ID, me.ID); err != nil || g.Settings.AI != AIOff {
		t.Fatalf("a level someone chose stays, got %+v, %v", g, err)
	}
	if m, err := st.Portfolio(ctx, mine.ID, me.ID); err != nil || !m.AllowsAI(AIAll) {
		t.Fatalf("a part keeps its own level, got %+v, %v", m, err)
	}
	if err := st.CreateAPIToken(ctx, me.ID, &APIToken{ID: NewID(), Name: "t", Tail: "abcd", Portfolios: []string{mine.ID}}, []byte("hash")); err != nil {
		t.Fatal(err)
	}
	if err := st.SetPassword(ctx, me.ID, "new", nil); err != nil {
		t.Fatal(err)
	}
	if ts, err := st.APITokens(ctx, me.ID); err != nil || len(ts) != 0 {
		t.Fatalf("a new password should revoke every token, got %v, %v", ts, err)
	}

	secs, err := st.Sections(ctx, group.ID)
	if err != nil || len(secs) != 1 || !secs[0].Grouped || secs[0].Rows != 2 {
		t.Fatalf("want one merged stocks section of 2 rows, got %+v, %v", secs, err)
	}
	rows, err := st.Rows(ctx, secs[0].ID)
	if err != nil || len(rows) != 2 {
		t.Fatalf("rows: %v, %v", rows, err)
	}
	whose := map[string]bool{}
	for _, r := range rows {
		var m map[string]any
		_ = json.Unmarshal(r.Data, &m)
		whose[m[WhoseKey].(string)] = true
	}
	if !whose["Mine"] || !whose["Asha's"] {
		t.Fatalf("each row should say whose it is, got %v", whose)
	}
	hs, err := st.Holdings(ctx, secs[0].ID)
	if err != nil || len(hs) != 1 || hs[0].Quantity != 20 || hs[0].Cost != 2000 {
		t.Fatalf("want one holding of 20 costing 2000, got %+v, %v", hs, err)
	}
	if secs[0].Holdings != 1 {
		t.Fatalf("a scrip both hold is one holding, got %d", secs[0].Holdings)
	}
	if err := st.AddSpends(ctx, mine.ID, []Spend{{Day: time.Date(2024, 5, 1, 0, 0, 0, 0, time.UTC), Item: "Groceries", Amount: 500}}); err != nil {
		t.Fatal(err)
	}
	if spends, err := st.Spends(ctx, group.ID); err != nil || len(spends) != 1 {
		t.Fatalf("the group should read its parts' spends, got %v, %v", spends, err)
	}
	if _, err := st.SectionForUser(ctx, secs[0].ID, asha.ID); err != ErrNotFound {
		t.Fatalf("someone not on the group shouldn't open its sections, got %v", err)
	}

	// Asha joins the group but isn't on my portfolio, so mine drops out of what the group shows.
	if err := st.SetMember(ctx, group.ID, asha.ID, true); err != nil {
		t.Fatal(err)
	}
	if secs, err := st.Sections(ctx, group.ID); err != nil || len(secs) != 1 || secs[0].Rows != 1 {
		t.Fatalf("only the part everyone shares should show, got %+v, %v", secs, err)
	}
}

func TestOnlySectionsOfTheSameShapeMerge(t *testing.T) {
	custom := func(name string, fields ...string) Section {
		s := Section{Kind: "custom", Name: name, Valuation: "manual", ValueField: "worth", Counts: true}
		for _, f := range fields {
			s.Fields = append(s.Fields, kinds.Field{Key: f})
		}
		return s
	}
	if groupKey(custom("Gold", "grams", "worth")) != groupKey(custom(" gold ", "grams", "worth")) {
		t.Fatal("customs with one name and shape should merge")
	}
	if groupKey(custom("Gold", "grams", "worth")) == groupKey(custom("Gold", "weight", "value_now")) {
		t.Fatal("customs with different fields would be read wrongly if merged")
	}
	if groupKey(Section{Kind: "savings", Counts: true}) == groupKey(Section{Kind: "savings", Counts: false}) {
		t.Fatal("a section left out of net worth shouldn't take another's in with it")
	}
}
