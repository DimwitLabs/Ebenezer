package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
)

// A grouped portfolio merges the sections of the portfolios it is made of, one per kind, so a household reads as one.
// Its sections are named group:<group id>:<first part section id> and are never written to.

const groupPrefix = "group:"

// WhoseKey is the field a grouped portfolio adds to every row, naming the portfolio the row comes from.
const WhoseKey = "whose"

type groupPart struct{ sectionID, owner string }

type part struct{ id, name string }

// SplitGroupSection reads a grouped portfolio's section ID into the group's ID and its first part section's ID.
func SplitGroupSection(id string) (groupID, firstID string, ok bool) {
	rest, ok := strings.CutPrefix(id, groupPrefix)
	if !ok {
		return "", "", false
	}
	return strings.Cut(rest, ":")
}

// groupParts reports whether a portfolio is a grouped portfolio and lists the parts it may show: a part is left out
// when anyone on the grouped portfolio can't open it, or when it is a grouped portfolio itself.
func (s *Store) groupParts(ctx context.Context, portfolioID string) ([]part, bool, error) {
	rows, err := s.pool.Query(ctx, s.q(`SELECT p.id::text, p.name FROM {s}.portfolios f
		CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(f.settings->'parts', '[]')) WITH ORDINALITY x(id, n)
		LEFT JOIN {s}.portfolios p ON p.id::text = x.id AND coalesce(jsonb_array_length(p.settings->'parts'), 0) = 0
			AND NOT EXISTS (SELECT 1 FROM {s}.portfolio_members fm WHERE fm.portfolio_id = f.id
				AND NOT EXISTS (SELECT 1 FROM {s}.portfolio_members pm WHERE pm.portfolio_id = p.id AND pm.user_id = fm.user_id))
		WHERE f.id = $1 ORDER BY x.n`), portfolioID)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	var out []part
	grouped := false
	for rows.Next() {
		grouped = true
		var id, name *string
		if err := rows.Scan(&id, &name); err != nil {
			return nil, false, err
		}
		if id != nil {
			out = append(out, part{*id, *name})
		}
	}
	return out, grouped, rows.Err()
}

// fromParts gathers a list from each part of a grouped portfolio, such as its spends or cards; grouped is false for any other portfolio.
func fromParts[T any](ctx context.Context, s *Store, portfolioID string, own func(context.Context, string) ([]T, error)) ([]T, bool, error) {
	parts, grouped, err := s.groupParts(ctx, portfolioID)
	if err != nil || !grouped {
		return nil, grouped, err
	}
	out := []T{}
	for _, p := range parts {
		xs, err := own(ctx, p.id)
		if err != nil {
			return nil, true, err
		}
		out = append(out, xs...)
	}
	return out, true, nil
}

func (s *Store) groupSections(ctx context.Context, groupID string, parts []part) ([]Section, error) {
	out := []Section{}
	at := map[string]int{}
	for _, p := range parts {
		secs, err := s.ownSections(ctx, p.id)
		if err != nil {
			return nil, err
		}
		for _, sec := range secs {
			key := groupKey(sec)
			i, ok := at[key]
			if !ok {
				m := sec
				m.ID = groupPrefix + groupID + ":" + sec.ID
				m.PortfolioID, m.Grouped, m.Position = groupID, true, len(out)
				m.Fields = append(slices.Clone(sec.Fields), kinds.Field{Key: WhoseKey, Label: "Whose", Type: "text"})
				m.Rows, m.Holdings, m.LastImport = 0, 0, nil
				i = len(out)
				at[key] = i
				out = append(out, m)
			}
			m := &out[i]
			m.Rows += sec.Rows
			m.Holdings += sec.Holdings
			if sec.LastImport != nil && (m.LastImport == nil || sec.LastImport.After(*m.LastImport)) {
				m.LastImport = sec.LastImport
			}
			m.parts = append(m.parts, groupPart{sec.ID, p.name})
		}
	}
	// A scrip two people hold is one holding in the merged list, so the count is of distinct scrips, not a sum.
	for i := range out {
		if len(out[i].parts) < 2 || out[i].Holdings == 0 {
			continue
		}
		ids := make([]string, len(out[i].parts))
		for j, p := range out[i].parts {
			ids[j] = p.sectionID
		}
		if err := s.pool.QueryRow(ctx, s.q(`SELECT count(DISTINCT key) FROM {s}.holdings WHERE section_id = ANY($1::uuid[])`), ids).Scan(&out[i].Holdings); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// groupKey is what two parts' sections must share to merge: a built-in kind fixes its fields and valuation, leaving
// only whether it counts; a custom merges only with one of the same name and the same shape, or its rows would be read wrongly.
func groupKey(sec Section) string {
	key := fmt.Sprintf("%s|%t", sec.Kind, sec.Counts)
	if sec.Kind != "custom" {
		return key
	}
	keys := make([]string, len(sec.Fields))
	for i, f := range sec.Fields {
		keys[i] = f.Key
	}
	rate := ""
	if sec.Rate != nil {
		rate = fmt.Sprint(*sec.Rate)
	}
	return strings.Join([]string{key, strings.ToLower(strings.TrimSpace(sec.Name)), sec.Valuation, sec.ValueField, sec.CostField, sec.DateField, rate, strings.Join(keys, ",")}, "|")
}

func (s *Store) groupSection(ctx context.Context, sectionID string) (*Section, error) {
	groupID, _, _ := SplitGroupSection(sectionID)
	parts, _, err := s.groupParts(ctx, groupID)
	if err != nil {
		return nil, err
	}
	secs, err := s.groupSections(ctx, groupID, parts)
	if err != nil {
		return nil, err
	}
	for i := range secs {
		if secs[i].ID == sectionID {
			return &secs[i], nil
		}
	}
	return nil, ErrNotFound
}

func (s *Store) groupRows(ctx context.Context, sectionID string) ([]Row, error) {
	sec, err := s.groupSection(ctx, sectionID)
	if err != nil {
		return nil, err
	}
	out := []Row{}
	for _, p := range sec.parts {
		rows, err := s.Rows(ctx, p.sectionID)
		if err != nil {
			return nil, err
		}
		for _, r := range rows {
			var m map[string]any
			if json.Unmarshal(r.Data, &m) != nil {
				continue
			}
			m[WhoseKey] = p.owner
			if r.Data, err = json.Marshal(m); err != nil {
				return nil, err
			}
			out = append(out, r)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].CreatedAt.Before(out[j].CreatedAt) })
	return out, nil
}

// groupHoldings adds up each person's holdings of the same scrip; each was worked out first in first out on its own,
// so one person's sale never uses up another's units.
func (s *Store) groupHoldings(ctx context.Context, sectionID string) ([]Holding, error) {
	sec, err := s.groupSection(ctx, sectionID)
	if err != nil {
		return nil, err
	}
	out := []Holding{}
	at := map[string]int{}
	for _, p := range sec.parts {
		hs, err := s.Holdings(ctx, p.sectionID)
		if err != nil {
			return nil, err
		}
		for _, h := range hs {
			i, ok := at[h.Key]
			if !ok {
				at[h.Key] = len(out)
				out = append(out, h)
				continue
			}
			m := &out[i]
			m.Quantity += h.Quantity
			m.Cost += h.Cost
			m.Realised += h.Realised
			m.CostUnknown = m.CostUnknown || h.CostUnknown
			if h.FirstDate != nil && (m.FirstDate == nil || *h.FirstDate < *m.FirstDate) {
				m.FirstDate = h.FirstDate
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Cost > out[j].Cost })
	return out, nil
}
