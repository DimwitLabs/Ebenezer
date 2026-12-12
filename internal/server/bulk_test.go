package server

import (
	"net/http"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/store"
)

type bulkRow struct {
	ID       string         `json:"id"`
	Data     map[string]any `json:"data"`
	ImportID string         `json:"importId"`
}

func buy(day, symbol string, quantity int) map[string]any {
	return map[string]any{"date": day, "symbol": symbol, "action": "Buy", "quantity": quantity, "price": 100}
}

func TestUndoingAnImportTakesOutOnlyItsRows(t *testing.T) {
	ts := newTestServer(t)
	c, pid, secs := setUp(t, ts)
	rowsAt := "/api/sections/" + secs["stocks"] + "/rows"
	c.must(http.StatusCreated, "POST", rowsAt, buy("2024-01-02", "INFY", 5), nil)
	var first, second store.Import
	c.must(http.StatusCreated, "POST", "/api/sections/"+secs["stocks"]+"/import", map[string]any{"source": "one.csv", "rows": []map[string]any{buy("2024-02-01", "INFY", 10)}}, &first)
	c.must(http.StatusCreated, "POST", "/api/sections/"+secs["stocks"]+"/import", map[string]any{"source": "two.csv",
		"rows": []map[string]any{buy("2024-03-01", "INFY", 20), buy("2024-03-02", "TCS", 7)}}, &second)

	var rows []bulkRow
	c.must(http.StatusOK, "GET", rowsAt, nil, &rows)
	fromSecond := 0
	for _, r := range rows {
		if r.ImportID == second.ID {
			fromSecond++
		}
	}
	if len(rows) != 4 || fromSecond != 2 {
		t.Fatalf("want 4 rows, 2 saying they came from the second import: %+v", rows)
	}

	c.must(http.StatusOK, "DELETE", "/api/portfolios/"+pid+"/imports/"+second.ID, nil, nil)
	c.must(http.StatusOK, "GET", rowsAt, nil, &rows)
	var hs []store.Holding
	c.must(http.StatusOK, "GET", "/api/sections/"+secs["stocks"]+"/holdings", nil, &hs)
	if len(rows) != 2 || len(hs) != 1 || hs[0].Quantity != 15 {
		t.Fatalf("the hand-added row and the first import should stand, holdings rebuilt: rows %+v holdings %+v", rows, hs)
	}
	var imports []store.Import
	c.must(http.StatusOK, "GET", "/api/portfolios/"+pid+"/imports", nil, &imports)
	if len(imports) != 2 || imports[0].ID != second.ID || imports[0].UndoneAt == nil || imports[1].UndoneAt != nil {
		t.Fatalf("the undone import should stay listed, marked undone: %+v", imports)
	}
	if got := c.do("DELETE", "/api/portfolios/"+pid+"/imports/"+second.ID, nil, nil); got != http.StatusNotFound {
		t.Fatalf("undoing twice: %d", got)
	}

	other := newClient(t, ts)
	c.must(http.StatusCreated, "POST", "/api/users", map[string]string{"email": "o@example.com", "name": "O", "password": "another long password"}, nil)
	other.must(http.StatusOK, "POST", "/api/login", map[string]string{"email": "o@example.com", "password": "another long password"}, nil)
	if got := other.do("DELETE", "/api/portfolios/"+pid+"/imports/"+first.ID, nil, nil); got != http.StatusForbidden {
		t.Fatalf("someone not on the portfolio undoing its import: %d", got)
	}
}

func TestChangingAndRemovingManyRows(t *testing.T) {
	ts := newTestServer(t)
	c, _, secs := setUp(t, ts)
	at := "/api/sections/" + secs["stocks"]
	c.must(http.StatusCreated, "POST", at+"/import", map[string]any{"rows": []map[string]any{buy("2024-02-01", "INFY", 10), buy("2024-02-02", "INFY", 20), buy("2024-02-03", "TCS", 30)}}, nil)
	var rows []bulkRow
	c.must(http.StatusOK, "GET", at+"/rows", nil, &rows)
	ids := map[string]string{}
	for _, r := range rows {
		ids[r.Data["date"].(string)] = r.ID
	}
	two := []string{ids["2024-02-01"], ids["2024-02-02"]}

	c.must(http.StatusOK, "POST", at+"/rows/change", map[string]any{"ids": two, "data": map[string]any{"action": "Sell", "price": "", "nonsense": "x"}}, nil)
	c.must(http.StatusOK, "GET", at+"/rows", nil, &rows)
	for _, r := range rows {
		want := "Sell"
		if r.ID == ids["2024-02-03"] {
			want = "Buy"
		}
		if r.Data["action"] != want || r.Data["price"] == nil || r.Data["nonsense"] != nil {
			t.Fatalf("only the picked rows change, and only the field filled in: %+v", r)
		}
	}

	for name, body := range map[string]map[string]any{
		"nothing to change": {"ids": two, "data": map[string]any{"price": " ", "charges": nil}},
		"no rows":           {"ids": []string{}, "data": map[string]any{"action": "Buy"}},
		"a bad value":       {"ids": two, "data": map[string]any{"quantity": "plenty"}},
	} {
		if got := c.do("POST", at+"/rows/change", body, nil); got != http.StatusBadRequest {
			t.Errorf("%s: %d", name, got)
		}
	}
	gone := "00000000-0000-4000-8000-000000000000"
	if got := c.do("POST", at+"/rows/change", map[string]any{"ids": []string{two[0], gone}, "data": map[string]any{"action": "Buy"}}, nil); got != http.StatusNotFound {
		t.Fatalf("a row that is not there: %d", got)
	}
	c.must(http.StatusOK, "GET", at+"/rows", nil, &rows)
	for _, r := range rows {
		if r.ID == two[0] && r.Data["action"] != "Sell" {
			t.Fatalf("a refused change must leave every row as it was: %+v", r)
		}
	}

	c.must(http.StatusOK, "POST", at+"/rows/change", map[string]any{"ids": two, "data": map[string]any{"date": "2024-02-09", "quantity": 5}}, nil)
	c.must(http.StatusOK, "POST", at+"/rows/change", map[string]any{"ids": two, "data": map[string]any{"price": 250}}, nil)
	c.must(http.StatusOK, "GET", at+"/rows", nil, &rows)
	same := 0
	for _, r := range rows {
		if r.Data["date"] == "2024-02-09" && r.Data["quantity"] == float64(5) && r.Data["price"] == float64(250) {
			same++
		}
	}
	if len(rows) != 3 || same != 2 {
		t.Fatalf("two picked rows made identical should both stand, and take a further change together: %+v", rows)
	}

	var out struct{ Removed int }
	c.must(http.StatusOK, "POST", at+"/rows/remove", map[string]any{"ids": append(two, gone)}, &out)
	c.must(http.StatusOK, "GET", at+"/rows", nil, &rows)
	if out.Removed != 2 || len(rows) != 1 || rows[0].ID != ids["2024-02-03"] {
		t.Fatalf("removed %d, left %+v", out.Removed, rows)
	}
}
