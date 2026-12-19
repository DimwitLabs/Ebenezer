package app

import (
	"context"
	"html"
	"log/slog"
	"regexp"
	"slices"
	"strings"

	"github.com/DimwitLabs/ebenezer/internal/store"
)

// cardSite publishes each Indian card's fees, interest and benefits as plain text, one page a card; its guide links every bank's own list.
const (
	cardSite  = "https://www.paisabazaar.com"
	cardGuide = cardSite + "/credit-card/25-best-credit-cards-india/"
)

var (
	cardLink   = regexp.MustCompile(`href="(?:https://www\.paisabazaar\.com)?/([a-z0-9-]+)/([a-z0-9-]*cards?)/"`)
	notWord    = regexp.MustCompile(`[^a-z0-9]+`)
	unseen     = regexp.MustCompile(`(?is)<(?:script|style|noscript|svg|nav|header|footer)\b.*?</(?:script|style|noscript|svg|nav|header|footer)>`)
	lineEnd    = regexp.MustCompile(`(?i)<(?:br|/p|/li|/tr|/td|/div|/h\d)[^>]*>`)
	footnote   = regexp.MustCompile(`(?is)<sup[^>]*>[\s\d,]*</sup>`)
	loosePoint = regexp.MustCompile(` ([,.;:)])`)
	partHead   = regexp.MustCompile(`(?i)<h2[^>]*>`)
	listItem   = regexp.MustCompile(`(?i)<li[^>]*>`)
	anyTag     = regexp.MustCompile(`<[^>]+>`)
	spaces     = regexp.MustCompile(`[ \t\r\x{00a0}]+`)
	perMonth   = regexp.MustCompile(`(?i)^(\d+(?:\.\d+)?)\s*%\s*(?:p\.?\s*m|per month|a month|monthly)`)
	rupeeWord  = regexp.MustCompile(`\b(?:Rs|Re|INR)\b\.?\s*(\d)`)
	inWords    = strings.NewReplacer("Lakh", "lakh", "Crore", "crore")
	rupees     = regexp.MustCompile(`(?i)^(?:rs\.?|₹)\s*(\d[\d,]*)`)
)

// cardWords drops the words every card's name carries, so "SBI Card ELITE" and "elite-credit-card" meet.
func cardWords(s string, drop ...string) string {
	var out []string
	for _, w := range strings.Fields(notWord.ReplaceAllString(strings.ToLower(s), " ")) {
		if w != "credit" && w != "card" && w != "cards" && w != "bank" && w != "the" && !slices.Contains(drop, w) {
			out = append(out, w)
		}
	}
	return strings.Join(out, "")
}

// bankPage finds the bank's slug among the guide's links, by its name or, for one like PNB, its initials.
func bankPage(guide []byte, bank string) string {
	want := cardWords(bank)
	if site := map[string]string{"americanexpress": "amex", "stateofindia": "sbi"}[want]; site != "" {
		want = site
	}
	if want == "" {
		return ""
	}
	for _, m := range cardLink.FindAllSubmatch(guide, -1) {
		slug := string(m[1])
		if string(m[2]) != "credit-card" {
			continue
		}
		initials := ""
		for _, w := range strings.FieldsFunc(slug, func(r rune) bool { return r == '-' }) {
			initials += w[:1]
		}
		if have := cardWords(slug); strings.HasPrefix(have, want) || strings.HasPrefix(want, have) || initials == want {
			return slug
		}
	}
	return ""
}

// cardPage picks the bank's card whose name holds every word asked for, the one with the fewest others when several do.
func cardPage(list []byte, bankSlug, bank, card string) string {
	drop := append(strings.Fields(strings.ToLower(bank)), strings.Split(bankSlug, "-")...)
	want := cardWords(card, drop...)
	if want == "" {
		return ""
	}
	best, size := "", 0
	for _, m := range cardLink.FindAllSubmatch(list, -1) {
		have := cardWords(string(m[2]), drop...)
		if string(m[1]) == bankSlug && strings.Contains(have, want) && (best == "" || len(have) < size) {
			best, size = cardSite+"/"+bankSlug+"/"+string(m[2])+"/", len(have)
		}
	}
	return best
}

// pageLines turns a page into its lines of text, with amounts in the app's own ₹ and lakh; a list item opens with \x01 and a part's heading with \x02.
func pageLines(page []byte) []string {
	s := unseen.ReplaceAllString(string(page), " ")
	s = footnote.ReplaceAllString(s, " ")
	s = partHead.ReplaceAllString(listItem.ReplaceAllString(s, "\n\x01"), "\n\x02")
	s = anyTag.ReplaceAllString(lineEnd.ReplaceAllString(s, "\n"), "")
	var lines []string
	for _, l := range strings.Split(inWords.Replace(html.UnescapeString(s)), "\n") {
		mark := ""
		if i := strings.IndexAny(l, "\x01\x02"); i >= 0 {
			mark = l[i : i+1]
		}
		if l = strings.TrimSpace(spaces.ReplaceAllString(strings.Trim(strings.TrimSpace(l), "\x01\x02"), " ")); l != "" {
			l = loosePoint.ReplaceAllString(rupeeWord.ReplaceAllString(l, "₹$1"), "$1")
			lines = append(lines, mark+l)
		}
	}
	return lines
}

// readCardPage takes the fees from the page's charges table and the perks from the lists above it.
func readCardPage(page []byte) CardTerms {
	lines := pageLines(page)
	t := CardTerms{}
	start, end := -1, -1
	for i, l := range lines {
		next := ""
		if i+1 < len(lines) {
			next = lines[i+1]
		}
		title, part := strings.CutPrefix(l, "\x02")
		switch low := strings.ToLower(title); {
		case start < 0 && strings.HasPrefix(low, "about ") && !strings.HasPrefix(low, "about the ") && len(l) < 80:
			start = i + 1
		case end < 0 && start >= 0 && (low == "joining fee" || low == "annual fee" || low == "joining/annual fee" || part && strings.HasSuffix(low, "charges")):
			end = i
		}
		switch strings.ToLower(l) {
		case "annual fee", "joining/annual fee":
			if m := rupees.FindStringSubmatch(next); t.AnnualFee == nil && m != nil {
				t.AnnualFee = looseNumber([]byte(`"` + m[1] + `"`))
			} else if t.AnnualFee == nil && strings.HasPrefix(strings.ToLower(next), "nil") {
				zero := 0.0
				t.AnnualFee = &zero
			}
		case "finance charges", "finance charge":
			if m := perMonth.FindStringSubmatch(next); t.Interest == nil && m != nil {
				t.Interest = looseNumber([]byte(`"` + m[1] + `"`))
			}
		}
	}
	if start >= 0 {
		if end < 0 {
			end = len(lines)
		}
		t.Perks = readPerks(lines[start:end])
	}
	t.Found = t.Interest != nil || t.AnnualFee != nil
	return t
}

// perkKinds tells what a perk is about by its words, the surest first; "lounge" has to come before "travel", and "fuel" before "waiver".
var perkKinds = []struct {
	kind  string
	words *regexp.Regexp
}{
	{"fuel", regexp.MustCompile(`(?i)\bfuel\b`)},
	{"waiver", regexp.MustCompile(`(?i)fee (?:is )?waive|fee reversal`)},
	{"milestone", regexp.MustCompile(`(?i)milestone`)},
	{"welcome", regexp.MustCompile(`(?i)welcome|joining`)},
	{"insurance", regexp.MustCompile(`(?i)insurance|\bcover\b|liability|protection`)},
	{"lounge", regexp.MustCompile(`(?i)lounge|priority pass`)},
	{"movie", regexp.MustCompile(`(?i)movie|cinema`)},
	{"golf", regexp.MustCompile(`(?i)\bgolf`)},
	{"cashback", regexp.MustCompile(`(?i)cashback|cashpoint|value.?back`)},
	{"points", regexp.MustCompile(`(?i)\bpoints?\b|reward|\bmiles?\b|coins?\b|mycash`)},
	{"dining", regexp.MustCompile(`(?i)dining|restaurant`)},
	{"concierge", regexp.MustCompile(`(?i)concierge`)},
	{"travel", regexp.MustCompile(`(?i)travel|forex|hotel|flight|airport`)},
}

func kindOf(s string) string {
	for _, k := range perkKinds {
		if k.words.MatchString(s) {
			return k.kind
		}
	}
	return ""
}

var (
	perkPart   = regexp.MustCompile(`(?i)benefit|reward|cashback|feature|privilege`)
	asideLine  = regexp.MustCompile(`(?i)^(?:also |suggested |related |note\b|view more|get your|apply|\*)`)
	otherGroup = regexp.MustCompile(`(?i)redemption|privileges|\bemi\b`)
	notPerk    = regexp.MustCompile(`(?i)=|^(?:capping|exclusions?|redeem|convert|redemption)\b|redemption`)
)

// perksPerKind keeps the list short: a premium card's page can name six cashback rates and as many lounges.
const perksPerKind = 4

// readPerks leaves out perks any card on the same network has.
func readPerks(lines []string) []store.Perk {
	var out []store.Perk
	inPart, group, count := false, "", map[string]int{}
	for i, l := range lines {
		if title, ok := strings.CutPrefix(l, "\x02"); ok {
			inPart, group = perkPart.MatchString(title), ""
			continue
		}
		text, item := strings.CutPrefix(l, "\x01")
		label, rest, labelled := strings.Cut(text, ":")
		labelled = labelled && len(label) < 45
		if !inPart || asideLine.MatchString(text) {
			continue
		}
		if !item && !(labelled && strings.TrimSpace(rest) != "" && kindOf(label) != "") {
			if len(text) < 60 && !strings.HasSuffix(text, ".") {
				group = strings.TrimSuffix(text, ":")
			}
			continue
		}
		if item && labelled && strings.TrimSpace(rest) == "" && i+1 < len(lines) && lines[i+1][0] > '\x02' {
			text += " " + lines[i+1]
		}
		if len(text) < 13 || strings.HasSuffix(text, ":") || notPerk.MatchString(text) || item && otherGroup.MatchString(group) {
			continue
		}
		kind, about := "", ""
		if item {
			about = kindOf(group)
		}
		if about == "milestone" || about == "welcome" {
			kind = about
		} else if labelled {
			kind = kindOf(label)
		}
		if kind == "" && about != "travel" {
			kind = about
		}
		if kind == "" {
			kind = kindOf(text)
		}
		tier := item && !labelled && strings.Contains(strings.ToLower(group), "tier")
		if tier {
			text = strings.TrimSuffix(group, " Benefits") + ": " + text
		}
		if count[kind]++; tier || count[kind] <= perksPerKind {
			out = append(out, store.Perk{Kind: kind, Text: text})
		}
	}
	return out
}

// cardSitePage fetches the card's own page; only the bank and card's names decide which page is asked for.
func (a *App) cardSitePage(ctx context.Context, bank, card string) (page []byte, link string) {
	guide, err := a.News.Page(ctx, cardGuide)
	if err != nil {
		slog.Warn("[app/terms]: no card guide", "err", err)
		return nil, ""
	}
	slug := bankPage(guide, bank)
	if slug == "" {
		return nil, ""
	}
	list, err := a.News.Page(ctx, cardSite+"/"+slug+"/credit-card/")
	if err != nil {
		slog.Warn("[app/terms]: no card list", "bank", slug, "err", err)
		return nil, ""
	}
	link = cardPage(slices.Concat(list, guide), slug, bank, card)
	if link == "" {
		return nil, ""
	}
	if page, err = a.News.Page(ctx, link); err != nil {
		slog.Warn("[app/terms]: no card page", "page", link, "err", err)
		return nil, ""
	}
	return page, link
}

const cardSource = "paisabazaar.com"

func (a *App) siteTerms(ctx context.Context, bank, card string) CardTerms {
	page, link := a.cardSitePage(ctx, bank, card)
	if link == "" {
		return CardTerms{}
	}
	t := readCardPage(page)
	t.Source, t.Link = cardSource, link
	return t
}
