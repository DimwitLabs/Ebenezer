package app

import "testing"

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
	today := Today()
	ago := func(y, m, d int) int { return int(today.Sub(today.AddDate(-y, -m, -d)).Hours() / 24) }
	for days, want := range map[int]string{
		0:             "0 days",
		1:             "1 day",
		ago(1, 0, 0):  "1 year",
		ago(0, 2, 0):  "2 months",
		ago(6, 10, 0): "6 years and 10 months",
		ago(2, 0, 1):  "2 years and 1 day",
	} {
		if got := Span(days); got != want {
			t.Errorf("Span(%d) = %q, want %q", days, got, want)
		}
	}
	if got := Span(ago(6, 10, 0) + 8); got != "6 years, 10 months and 8 days" {
		t.Errorf("three parts read %q", got)
	}
}
