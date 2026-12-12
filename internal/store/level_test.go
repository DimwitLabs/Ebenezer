package store

import "testing"

func TestAllowsAI(t *testing.T) {
	for _, c := range []struct {
		level, need string
		want        bool
	}{
		{AIOff, AIAsk, false},
		{AIOff, AIAll, false},
		{AIAsk, AIAsk, true},
		{AIAsk, AIAll, false},
		{AIAll, AIAsk, true},
		{AIAll, AIAll, true},
	} {
		p := &Portfolio{Settings: PortfolioSettings{AI: c.level}}
		if got := p.AllowsAI(c.need); got != c.want {
			t.Errorf("level %q, need %q: got %v, want %v", c.level, c.need, got, c.want)
		}
	}
}

// A portfolio saved before the level existed keeps what it had: the model everywhere.
func TestLevelDefaultsToEverywhere(t *testing.T) {
	if got := decodePortfolioSettings([]byte(`{"benchmark":"Nifty 50"}`)).AI; got != AIAll {
		t.Errorf("got %q, want %q", got, AIAll)
	}
	if got := decodePortfolioSettings([]byte(`{"ai":"none"}`)).AI; got != AIOff {
		t.Errorf("got %q, want %q", got, AIOff)
	}
}

func TestLowestAI(t *testing.T) {
	for want, levels := range map[string][]string{AIAll: {"", AIAll}, AIAsk: {AIAll, AIAsk, ""}, AIOff: {AIAsk, AIOff, AIAll}} {
		if got := LowestAI(levels); got != want {
			t.Errorf("%v: got %q, want %q", levels, got, want)
		}
	}
}
