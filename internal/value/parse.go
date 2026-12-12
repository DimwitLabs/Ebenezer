package value

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

func Number(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case int:
		return float64(n), true
	case string:
		f, _, ok := read(n)
		return f, ok
	}
	return 0, false
}

var (
	shorthand = regexp.MustCompile(`(?i)^([\d.]+)(k|l|lac|lacs|lakh|lakhs|cr|crore|crores)$`)
	units     = map[string]float64{"k": 1e3, "l": 1e5, "c": 1e7}
	dressing  = strings.NewReplacer(",", "", "₹", "", "Rs.", "", "Rs", "", "INR", "", "%", "", " ", "")
)

// read is the one reading of a typed figure; short says it was written with a unit word, like 1.8L.
func read(text string) (f float64, short, ok bool) {
	s := strings.TrimSpace(text)
	neg := strings.HasPrefix(s, "(") && strings.HasSuffix(s, ")")
	s = dressing.Replace(strings.Trim(s, "()"))
	// Amounts are often typed the way they are said, 1.8L or 2 crore, and one read as nothing would pass for a cost nobody knows.
	times := 1.0
	if m := shorthand.FindStringSubmatch(s); m != nil {
		s, times, short = m[1], units[strings.ToLower(m[2])[:1]], true
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false, false
	}
	f *= times
	if neg {
		f = -f
	}
	return f, short, true
}

// Shorthand says whether a number is written with a unit word, like 1.8L, which only Number reads.
func Shorthand(s string) bool {
	_, short, _ := read(s)
	return short
}

var dateLayouts = []string{
	"2006-01-02", "02-Jan-2006", "2-Jan-2006", "02 Jan 2006", "2 Jan 2006", "02-01-2006", "02/01/2006",
	"2/1/2006", "02-Jan-06", "Jan 2, 2006", "2006/01/02", "02.01.2006", "20060102", time.RFC3339,
	"2006-01-02 15:04:05", "2006-01-02T15:04:05", "02-01-2006 15:04:05", "02/01/2006 15:04:05", "02-Jan-2006 15:04:05",
}

func Date(v any) (time.Time, bool) {
	s, ok := v.(string)
	if !ok {
		return time.Time{}, false
	}
	s = strings.TrimSpace(s)
	for _, layout := range dateLayouts {
		if t, err := time.ParseInLocation(layout, s, time.UTC); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}

func Text(v any) string {
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	}
	return ""
}
