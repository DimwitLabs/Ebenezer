package app

import "testing"

func TestReadTermsTakesWhatAModelThatSearchedSends(t *testing.T) {
	got, ok := readTerms("Here is what I found:\n```json\n" + `{"found": true, "interest": "3.5% per month", "annual_fee": "₹66,000 + GST", "due_days": 18, "late_fee": {"upto_500": 0}, "source": "americanexpress.com"}` + "\n```\nSources: [americanexpress.com](https://www.americanexpress.com/in/)")
	if !ok || !got.Found || got.Interest == nil || *got.Interest != 3.5 || got.AnnualFee == nil || *got.AnnualFee != 66000 || got.DueDays == nil || *got.DueDays != 18 || got.LateFee != "" || got.Source != "americanexpress.com" {
		t.Fatalf("got %+v, ok %v", got, ok)
	}
	if got, ok := readTerms(`{"found": false, "interest": null}`); !ok || got.Found {
		t.Fatalf("an unknown card should read as not found: %+v, ok %v", got, ok)
	}
	if got, ok := readTerms(`{"found": true, "interest": 3.75, "annual_fee": null}`); !ok || !got.Found || got.AnnualFee != nil {
		t.Fatalf("a fee the model did not find should stay empty: %+v, ok %v", got, ok)
	}
	if got, _ := readTerms(`{"found": true, "interest": "3.25% to 3.75% per month", "due_days": "18-50 days", "annual_fee": "₹500 - ₹1,000", "late_fee": "x"}`); got.Interest != nil || got.DueDays != nil || got.AnnualFee != nil {
		t.Fatalf("a range should leave the field empty: %+v", got)
	}
	for _, fee := range []string{"1st year free, ₹4,500 from the 2nd year", "₹1.5 lakh + GST"} {
		if got, _ := readTerms(`{"found": true, "interest": 3.5, "annual_fee": "` + fee + `"}`); got.AnnualFee != nil {
			t.Fatalf("%q should leave the fee empty, got %v", fee, *got.AnnualFee)
		}
	}
	if _, ok := readTerms("I could not find that card."); ok {
		t.Fatal("prose with no object should not read")
	}
}
