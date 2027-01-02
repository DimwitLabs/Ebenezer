package app

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
)

// Rupees formats an amount with Indian grouping (1,23,456) and losses in brackets, matching the web app.
func Rupees(n float64) string {
	r := math.Round(n)
	return bracket(r < 0, "₹"+group(int64(math.Abs(r))))
}

func Short(n float64) string {
	a := math.Abs(n)
	switch {
	case a >= 1e7:
		digits := 2
		if a >= 1e9 {
			digits = 0
		}
		return bracket(n < 0, fmt.Sprintf("₹%.*fCr", digits, a/1e7))
	case a >= 1e5:
		return bracket(n < 0, fmt.Sprintf("₹%.2fL", a/1e5))
	}
	return Rupees(n)
}

// Span counts back from today on the calendar, so the same number of days can read a day differently across a leap year or a short month.
func Span(days int) string { return spanTo(Today(), days) }

func spanTo(to time.Time, days int) string {
	from := to.AddDate(0, 0, -days)
	y, m, d := to.Year()-from.Year(), int(to.Month())-int(from.Month()), to.Day()-from.Day()
	if d < 0 {
		m--
		d += to.AddDate(0, 0, -to.Day()).Day()
	}
	if m < 0 {
		y--
		m += 12
	}
	var parts []string
	for _, p := range []struct {
		n    int
		one  string
		many string
	}{{y, "year", "years"}, {m, "month", "months"}, {d, "day", "days"}} {
		if p.n > 0 {
			parts = append(parts, plural(p.n, p.one, p.many))
		}
	}
	switch len(parts) {
	case 0:
		return "0 days"
	case 1:
		return parts[0]
	}
	return strings.Join(parts[:len(parts)-1], ", ") + " and " + parts[len(parts)-1]
}

// Compact shows thousands as k, then lakh and crore, so a note says "₹2k" rather than "₹2,046".
func Compact(n float64) string {
	a := math.Abs(n)
	switch {
	case a >= 1e5:
		return Short(n)
	case a >= 1e3:
		return bracket(n < 0, "₹"+strings.TrimSuffix(strconv.FormatFloat(a/1e3, 'f', 1, 64), ".0")+"k")
	}
	return Rupees(n)
}

func CompactSigned(n float64) string {
	if n > 0 {
		return "+" + Compact(n)
	}
	return Compact(n)
}

func Signed(n float64) string {
	if n > 0 {
		return "+" + Short(n)
	}
	return Short(n)
}

func Pct(x float64) string {
	s := strconv.FormatFloat(math.Abs(x*100), 'f', 1, 64) + "%"
	switch {
	case s == "0.0%":
		return s
	case x > 0:
		return "+" + s
	}
	return "(" + s + ")"
}

func PlainPct(x float64, digits int) string {
	return strconv.FormatFloat(x*100, 'f', digits, 64) + "%"
}

func bracket(negative bool, s string) string {
	if negative {
		return "(" + s + ")"
	}
	return s
}

func group(n int64) string {
	s := strconv.FormatInt(n, 10)
	if len(s) <= 3 {
		return s
	}
	head, tail := s[:len(s)-3], s[len(s)-3:]
	var parts []string
	for len(head) > 2 {
		parts = append([]string{head[len(head)-2:]}, parts...)
		head = head[:len(head)-2]
	}
	if head != "" {
		parts = append([]string{head}, parts...)
	}
	return strings.Join(parts, ",") + "," + tail
}

func Count(n int) string { return group(int64(n)) }
