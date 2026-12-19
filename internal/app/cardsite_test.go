package app

import (
	"slices"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/store"
)

func TestCardSiteFindsTheCardsOwnPage(t *testing.T) {
	guide := []byte(`<a href="https://www.paisabazaar.com/hdfc-bank/credit-card/"><a href="https://www.paisabazaar.com/punjab-national-bank/credit-card/"><a href="https://www.paisabazaar.com/amex-bank/credit-card/"><a href="https://www.paisabazaar.com/sbi-bank/credit-card/">`)
	for bank, want := range map[string]string{"HDFC Bank": "hdfc-bank", "hdfc": "hdfc-bank", "PNB": "punjab-national-bank", "American Express": "amex-bank", "State Bank of India": "sbi-bank", "SBI Card": "sbi-bank", "Nowhere Bank": "", "Bank": ""} {
		if got := bankPage(guide, bank); got != want {
			t.Errorf("%s: %q, want %q", bank, got, want)
		}
	}
	list := []byte(`<a href="https://www.paisabazaar.com/hdfc-bank/hdfc-regalia-gold-credit-card/"><a href="https://www.paisabazaar.com/hdfc-bank/regalia-credit-card/"><a href="https://www.paisabazaar.com/sbi-bank/regalia-x-credit-card/">`)
	for card, want := range map[string]string{"Regalia Gold": "hdfc-regalia-gold-credit-card", "HDFC Regalia Credit Card": "regalia-credit-card"} {
		if got := cardPage(list, "hdfc-bank", "HDFC Bank", card); got != cardSite+"/hdfc-bank/"+want+"/" {
			t.Errorf("%s: %q", card, got)
		}
	}
	if got := cardPage(list, "hdfc-bank", "HDFC Bank", "Infinia"); got != "" {
		t.Errorf("unknown card matched %q", got)
	}
}

func TestReadCardPage(t *testing.T) {
	got := readCardPage([]byte(`<nav><li>Home loans and other menus</li></nav><h2>About Summit Credit Card</h2><p>A card.</p><p>Explore Similar Cards</p><ul><li>Another Bank Credit Card</li></ul>
<h2>Cashback Benefits<sup>1</sup></h2><ul><li>5% cashback on groceries<sup>2,3</sup>, up to Rs. 500</li><li>1 CashPoint = Rs. 1 on your statement</li><li>Exclusions: Fuel and rent</li></ul><p>Reward Redemption</p><ul><li>Flights and hotels at Rs. 0.50</li></ul>
<h2>Other Features and Benefits</h2><h3>Lounge Access</h3><ul><li>8 domestic visits a year</li></ul><p>Also Read: Best Lounge Cards</p><p>Annual Fee Waiver: On spending Rs. 2 Lakh a year</p><ul><li>Fuel Surcharge Waiver:<br>1% off up to Rs. 100</li></ul>
<h2>Summit Credit Card Lounge Access</h2><ul><li>Open the link provided in the email</li></ul>
<h2>Summit Credit Card: Fees &amp; Charges</h2><table><tr><td>Joining/Annual Fee</td><td>Rs. 2,500 + Taxes</td></tr><tr><td>Finance Charges</td><td>3.75% p.m. (45% p.a.)</td></tr></table><ul><li>Late fees are listed here</li></ul>`))
	if !got.Found || got.AnnualFee == nil || *got.AnnualFee != 2500 || got.Interest == nil || *got.Interest != 3.75 {
		t.Fatalf("fees: %+v", got)
	}
	want := []store.Perk{{Kind: "cashback", Text: "5% cashback on groceries, up to ₹500"}, {Kind: "lounge", Text: "8 domestic visits a year"}, {Kind: "waiver", Text: "Annual Fee Waiver: On spending ₹2 lakh a year"}, {Kind: "fuel", Text: "Fuel Surcharge Waiver: 1% off up to ₹100"}}
	if !slices.Equal(got.Perks, want) {
		t.Errorf("perks: %+v", got.Perks)
	}
	if r := readCardPage([]byte(`<h2>About X Card</h2><td>Finance Charges</td><td>0.71% to 3.85% p.m.</td>`)); r.Interest != nil {
		t.Errorf("a range was read as %v", *r.Interest)
	}
}
