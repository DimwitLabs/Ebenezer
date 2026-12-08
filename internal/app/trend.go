package app

import (
	"context"
	"sort"
	"strconv"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
	"github.com/DimwitLabs/ebenezer/internal/store"
	"github.com/DimwitLabs/ebenezer/internal/value"
)

type TrendPoint struct {
	Day       string   `json:"day"`
	XIRR      *float64 `json:"xirr"`
	Benchmark *float64 `json:"benchmark"`
	Value     float64  `json:"value"`
	Invested  float64  `json:"invested"`
	Unpriced  int      `json:"unpriced"`
}

type TrendOption struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Trend struct {
	Options  []TrendOption `json:"options"`
	Points   []TrendPoint  `json:"points"`
	Fetching bool          `json:"fetching"`
	// Left names the counted sections with no past values to work from, such as gold or a savings balance.
	Left []string `json:"left"`
}

// traced reports whether a section's value on a past day can be rebuilt: dated trades priced from saved closes, or deposits grown by their rate.
func traced(sec store.Section) bool {
	switch sec.Valuation {
	case kinds.Market, kinds.NAV:
		return sec.Kind != "crypto"
	case kinds.Deposit, kinds.Rate:
		return true
	}
	return false
}

// XIRRTrend works out the XIRR at the end of each past year and today, for every traced section or the one named, with the benchmark on the same money.
func (a *App) XIRRTrend(ctx context.Context, p *store.Portfolio, sectionID string) (*Trend, error) {
	secs, err := a.Store.Sections(ctx, p.ID)
	if err != nil {
		return nil, err
	}
	out := &Trend{Options: []TrendOption{{ID: "all", Name: "Everything"}}, Points: []TrendPoint{}, Left: []string{}}
	var base []value.Section
	for _, sec := range secs {
		if !sec.Counts || sec.Valuation == kinds.Liability || sec.Valuation == kinds.Cover {
			continue
		}
		if !traced(sec) {
			out.Left = append(out.Left, sec.Name)
			continue
		}
		out.Options = append(out.Options, TrendOption{ID: sec.ID, Name: sec.Name})
		if sectionID != "" && sectionID != "all" && sectionID != sec.ID {
			continue
		}
		rows, err := a.Store.Rows(ctx, sec.ID)
		if err != nil {
			return nil, err
		}
		vs := value.Section{ID: sec.ID, Kind: sec.Kind, Valuation: sec.Valuation, Rate: sec.Rate, ValueField: sec.ValueField,
			CostField: sec.CostField, DateField: sec.DateField, Counts: true, Rows: decodeRows(rows)}
		if sec.Valuation == kinds.Market || sec.Valuation == kinds.NAV {
			vs.DateField = "date"
			if vs.Rows, err = a.resolveRows(ctx, vs.Rows); err != nil {
				return nil, err
			}
		}
		base = append(base, vs)
	}
	if sectionID != "" && sectionID != "all" {
		out.Left = []string{}
	}

	done := map[string]string{}
	if _, err := a.Store.Setting(ctx, yearEndsSetting, &done); err != nil {
		return nil, err
	}
	var first time.Time
	for _, vs := range base {
		for _, row := range vs.Rows {
			if d, ok := value.Date(row[vs.DateField]); ok && (first.IsZero() || d.Before(first)) {
				first = d
			}
		}
	}
	if first.IsZero() {
		return out, nil
	}
	var days []time.Time
	for y := first.Year(); y < Today().Year(); y++ {
		saved := done[strconv.Itoa(y)]
		if saved == noYearEnd {
			continue
		}
		d, err := time.Parse("2006-01-02", saved)
		if err != nil {
			out.Fetching = true
			continue
		}
		days = append(days, d)
	}
	if out.Fetching && a.Market != nil {
		a.fetchHistory()
	}
	days = append(days, Today())
	sort.Slice(days, func(i, j int) bool { return days[i].Before(days[j]) })

	series, err := a.benchmarkSeries(ctx, p.Settings.Benchmark)
	if err != nil {
		return nil, err
	}
	opt := value.Options{Inflation: p.Settings.Inflation, XIRRMinDays: p.Settings.XIRRMinDays, Benchmark: series}
	for _, day := range days {
		point, err := a.trendPoint(ctx, base, day, opt)
		if err != nil {
			return nil, err
		}
		if point != nil {
			out.Points = append(out.Points, *point)
		}
	}
	return out, nil
}

// trendPoint values every section as it stood on day: only rows dated by then, holdings rebuilt from them, priced at that day's closes.
func (a *App) trendPoint(ctx context.Context, base []value.Section, day time.Time, opt value.Options) (*TrendPoint, error) {
	var secs []value.Section
	var isins []string
	for _, vs := range base {
		at := vs
		at.Rows = nil
		for _, row := range vs.Rows {
			if d, ok := value.Date(row[vs.DateField]); ok && !d.After(day) {
				at.Rows = append(at.Rows, row)
			}
		}
		if len(at.Rows) == 0 {
			continue
		}
		if vs.Valuation == kinds.Market || vs.Valuation == kinds.NAV {
			for _, d := range holdingsByOwner(vs.Kind, at.Rows) {
				at.Holdings = append(at.Holdings, value.Holding{Key: d.Key, ISIN: d.ISIN, Name: d.Name, Quantity: d.Quantity, Cost: d.Cost, CostUnknown: d.CostUnknown})
				if d.ISIN != "" && d.Quantity > 0 {
					isins = append(isins, d.ISIN)
				}
			}
		}
		secs = append(secs, at)
	}
	if len(secs) == 0 {
		return nil, nil
	}
	prices, err := a.Store.PricesOn(ctx, isins, day)
	if err != nil {
		return nil, err
	}
	sum := value.Summarise(secs, value.Env{Today: day, Prices: prices}, opt)
	p := &TrendPoint{Day: day.Format("2006-01-02"), Value: sum.Assets, Invested: sum.Invested}
	if sum.Wealth.Eligible {
		p.XIRR, p.Benchmark = sum.Wealth.XIRR, sum.Wealth.Benchmark
	}
	for _, r := range sum.Sections {
		p.Unpriced += r.Unpriced
	}
	return p, nil
}

// holdingsByOwner works out each owner's holdings from their own rows, then adds them up by scrip, so in a grouped
// portfolio one person's sale never uses up another's units. A portfolio's own rows have no owner and are one lot.
func holdingsByOwner(kind string, rows []map[string]any) []value.Derived {
	byOwner := map[string][]map[string]any{}
	var owners []string
	for _, r := range rows {
		o := value.Text(r[store.WhoseKey])
		if _, ok := byOwner[o]; !ok {
			owners = append(owners, o)
		}
		byOwner[o] = append(byOwner[o], r)
	}
	if len(owners) <= 1 {
		return value.Holdings(kind, rows)
	}
	var out []value.Derived
	at := map[string]int{}
	for _, o := range owners {
		for _, d := range value.Holdings(kind, byOwner[o]) {
			i, ok := at[d.Key]
			if !ok {
				at[d.Key] = len(out)
				out = append(out, d)
				continue
			}
			out[i].Quantity += d.Quantity
			out[i].Cost += d.Cost
			out[i].Realised += d.Realised
			out[i].CostUnknown = out[i].CostUnknown || d.CostUnknown
		}
	}
	return out
}
