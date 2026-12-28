package app

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/DimwitLabs/ebenezer/internal/openrouter"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

// readStories caps what one read is written from, so a long window cannot grow the prompt without end.
const readStories = 40

const readRules = `You are writing "Ebenezer's Read" for the News screen of a personal finance app for one person in India: what the stories the user sends, each already judged worth reading, mean for someone who holds these shares.
Write one paragraph of plain prose; it may run to several sentences. No lists, no headings, no line breaks, no emoji, and no markdown but this: wrap each company or scrip name you mention in ** **.
Say what each story changes for the holder, the most telling first, and say once what several stories share. Use only what the stories say: never guess at a cause, and never give a figure or a date they do not.
Never advise buying or selling anything, and never promise a return. You may close by saying how many other stories were noise, if the user's message says so.`

// readPrompt builds what the model is sent: the persona and rules, then only the signal stories, as the note ledger words them.
func readPrompt(persona, instructions string, items []store.NewsItem) (system, user string, signal, noise int) {
	var b strings.Builder
	b.WriteString("News judged worth reading, newest first:\n")
	for _, it := range items {
		switch {
		case it.Verdict == "signal" && signal < readStories:
			signal++
			fmt.Fprintf(&b, "  %s (%s): %s\n", it.Title, strings.Join(it.Scrips, ", "), it.Reason)
		case it.Verdict != "signal" && it.Verdict != "":
			noise++
		}
	}
	if noise > 0 {
		fmt.Fprintf(&b, "\n%s judged noise and left out.\n", plural(noise, "other story was", "other stories were"))
	}
	system = persona + "\n"
	if instructions != "" {
		system += "The owner's own instructions, to follow within this screen's scope:\n" + instructions + "\n"
	}
	return system + readRules, b.String(), signal, noise
}

// wholeSentences drops a last sentence the model ran out of room for, so a read never stops mid-word.
func wholeSentences(s string) string {
	if s == "" || strings.ContainsAny(s[len(s)-1:], ".!?*)\"") {
		return s
	}
	end := strings.LastIndex(s, ". ")
	if end < 0 {
		return s
	}
	return s[:end+1]
}

func writeRead(ctx context.Context, c openrouter.Client, model, system, user string) (string, error) {
	reply, err := c.Chat(ctx, openrouter.Request{
		Model:       model,
		Messages:    []openrouter.Message{{Role: "system", Content: system}, {Role: "user", Content: user}},
		Temperature: 0.4,
		MaxTokens:   2500,
		Think:       500,
	})
	if err != nil {
		return "", err
	}
	// The read is one paragraph, whatever line breaks the model put in.
	text := wholeSentences(strings.Join(strings.Fields(reply), " "))
	if text == "" || Redacted(text) {
		return "", errors.New("the model's reply was empty or redacted")
	}
	return text, nil
}

// writeNewsRead writes the portfolio's read after a news run; without leave to use the model, or with no signal story, the read already stored stays as it is.
func (a *App) writeNewsRead(ctx context.Context, p *store.Portfolio) error {
	key := a.aiKey(ctx, p, store.AIAll)
	if key == "" {
		return nil
	}
	items, err := a.NoteNews(ctx, p)
	if err != nil {
		return err
	}
	v := p.Settings.Voice
	system, user, signal, noise := readPrompt(Persona(v), instructions(v), items)
	if signal == 0 {
		return nil
	}
	is, err := a.Store.InstanceSettings(ctx)
	if err != nil {
		return err
	}
	text, err := writeRead(ctx, a.ai(key), ModelFor(is, p), system, user)
	if err != nil {
		return err
	}
	fact(ctx, "Read", fmt.Sprintf("written from %s", plural(signal, "signal story", "signal stories")))
	return a.Store.SaveNewsDigest(ctx, p.ID, store.NewsDigest{Text: text, Sees: user, Signal: signal, Noise: noise})
}

// NewsRead returns the stored read while the portfolio still lets the model write and the read is no older than the news beside it.
func (a *App) NewsRead(ctx context.Context, p *store.Portfolio) (*store.NewsDigest, error) {
	if !p.AllowsAI(store.AIAll) {
		return nil, nil
	}
	d, err := a.Store.NewsDigest(ctx, p.ID)
	if err != nil || d == nil || d.GeneratedAt.Before(newsSince(p)) {
		return nil, err
	}
	return d, nil
}
