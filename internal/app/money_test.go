package app

import (
	"testing"
	"time"
)

func TestIndianMoney(t *testing.T) {
	cases := map[string]string{
		Rupees(1234567):                        "₹12,34,567",
		Rupees(-4847):                          "(₹4,847)",
		Rupees(999):                            "₹999",
		Short(480000):                          "₹4.80L",
		Short(-30000000):                       "(₹3.00Cr)",
		Signed(4847):                           "+₹4,847",
		Pct(-0.371):                            "(37.1%)",
		Pct(0.02):                              "+2.0%",
		NameCase("NIPPON INDIA ETF GOLD BEES"): "Nippon India ETF Gold Bees",
		NameCase("SBI - PPF"):                  "SBI - PPF",
		NameCase("2.50%GOLDBONDS2029SR-IX"):    "SGB 2.50% 2029 Series IX",
		NameCase("TATA STEEL LTD. (NEW)"):      "Tata Steel Ltd (New)",
	}
	for got, want := range cases {
		if got != want {
			t.Errorf("got %q, want %q", got, want)
		}
	}
}

func TestSpanSaysYearsMonthsAndDays(t *testing.T) {
	date := func(y, m, d int) time.Time { return time.Date(y, time.Month(m), d, 0, 0, 0, 0, time.UTC) }
	mid, early := date(2026, 12, 29), date(2027, 1, 2)
	for _, c := range []struct {
		from, to time.Time
		want     string
	}{
		{mid, mid, "0 days"},
		{date(2026, 12, 28), mid, "1 day"},
		{date(2025, 12, 29), mid, "1 year"},
		{date(2026, 10, 29), mid, "2 months"},
		{date(2020, 2, 29), mid, "6 years and 10 months"},
		{date(2024, 12, 28), mid, "2 years and 1 day"},
		{date(2020, 2, 21), mid, "6 years, 10 months and 8 days"},
		{date(2020, 2, 23), early, "6 years, 10 months and 10 days"},
	} {
		if got := spanTo(c.to, int(c.to.Sub(c.from).Hours()/24)); got != c.want {
			t.Errorf("%s to %s = %q, want %q", c.from.Format(time.DateOnly), c.to.Format(time.DateOnly), got, c.want)
		}
	}
}
