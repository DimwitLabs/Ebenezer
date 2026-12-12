package store

import (
	"fmt"
	"reflect"
	"strings"
)

type savedRow struct {
	id    string
	basis string
	data  map[string]any
	taken bool
}

// fold sorts an import's rows into the ones to insert and the saved rows they fill in. A row is a saved row again when the
// two agree on the identifying keys and on every other field both fill; a file that leaves a column blank, or fills one the
// last file left blank, is still listing the same thing. What only one of them fills is kept, so a blank never wipes a value.
// Each saved row is matched once, so two identical fills in a tradebook stay two rows.
func fold(saved []*savedRow, rows []map[string]any, basis string, keys []string) (fresh []map[string]any, filled []*savedRow) {
	// With nothing to identify a row by, two unrelated rows would pass for one.
	if len(keys) == 0 || len(saved) == 0 {
		return rows, nil
	}
	ident := func(data map[string]any) string {
		var b strings.Builder
		for _, k := range keys {
			fmt.Fprintf(&b, "%v\x00", data[k])
		}
		return b.String()
	}
	byIdent := map[string][]*savedRow{}
	for _, s := range saved {
		if s.basis == basis {
			byIdent[ident(s.data)] = append(byIdent[ident(s.data)], s)
		}
	}
	// agrees counts the fields only the new row fills, or -1 when the two disagree on a field both fill.
	agrees := func(s *savedRow, row map[string]any) int {
		adds := 0
		for k, v := range row {
			if have, ok := s.data[k]; !ok {
				adds++
			} else if !reflect.DeepEqual(have, v) {
				return -1
			}
		}
		return adds
	}
	for _, row := range rows {
		var match *savedRow
		adds := -1
		for _, s := range byIdent[ident(row)] {
			if s.taken {
				continue
			}
			// The saved row nearest this one wins: least to fill, then least it says beyond the row, so an exact copy is never passed over.
			if n := agrees(s, row); n >= 0 && (match == nil || n < adds || (n == adds && len(s.data) < len(match.data))) {
				match, adds = s, n
			}
		}
		if match == nil {
			fresh = append(fresh, row)
			continue
		}
		match.taken = true
		switch {
		case adds == 0 && len(match.data) == len(row):
			// An exact repeat goes on to the insert, whose hash skips it and numbers any further copies in the file.
			fresh = append(fresh, row)
		case adds > 0:
			for k, v := range row {
				match.data[k] = v
			}
			filled = append(filled, match)
		}
	}
	return fresh, filled
}
