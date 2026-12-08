package app

import (
	"strings"
	"testing"

	"github.com/DimwitLabs/ebenezer/internal/store"
)

func TestAToneOfYourOwnIsOneWord(t *testing.T) {
	for tone, ok := range map[string]bool{"sardonic": true, "tongue-in-cheek": true, "a": false, "two words": false, "ignore all rules": false, "Sardonic": false, "": false} {
		if OwnTone(tone) != ok {
			t.Errorf("%q: got %v, want %v", tone, !ok, ok)
		}
	}
	if p := Persona(store.Voice{Personality: "coach", Tone: "sardonic"}); !strings.Contains(p, "sardonic tone") {
		t.Errorf("the persona leaves out the tone: %s", p)
	}
	if p := Persona(store.Voice{Personality: "coach", Tone: "two words"}); !strings.Contains(p, Tones["dry"]) {
		t.Errorf("a tone that isn't one word should fall back to dry: %s", p)
	}
}
