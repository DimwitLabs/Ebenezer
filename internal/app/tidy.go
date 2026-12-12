package app

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/DimwitLabs/ebenezer/internal/openrouter"
	"github.com/DimwitLabs/ebenezer/internal/store"
)

// Tidy is a script the model wrote and its summary; the script runs in the browser's sandbox, never on the server.
type Tidy struct {
	Summary string   `json:"summary"`
	Steps   []string `json:"steps"`
	Code    string   `json:"code"`
}

type TidyAsk struct {
	Fields   []TidyField  `json:"fields"`
	Columns  []string     `json:"columns"`
	Unused   []string     `json:"unused"`
	Sample   []TidySample `json:"sample"`
	Previous string       `json:"previous"`
	Change   string       `json:"change"`
	Holdings bool         `json:"holdings"`
}

type TidySample struct {
	Row      map[string]string `json:"row"`
	Raw      map[string]string `json:"raw,omitempty"`
	Problems []string          `json:"problems,omitempty"`
}

type TidyField struct {
	Key string `json:"key"`
	// Label says what a key means, which a short key alone can hide: monthly_payment is a monthly amount, not a total.
	Label    string   `json:"label,omitempty"`
	Type     string   `json:"type"`
	Required bool     `json:"required,omitempty"`
	Choices  []string `json:"choices,omitempty"`
}

const tidyPrompt = `You turn rows of a spreadsheet import into the fields of a section in Ebenezer, a personal finance app.
Reply with JSON only: {"summary": "...", "steps": ["..."], "code": "..."}

code: the body of a JavaScript function. In scope: rows, an array of objects of strings keyed by the
field keys given, holding the columns the person matched; raw, the file's original rows with every
column under its own header, where raw[Number(row._i)] is the row rows[i] came from; helpers.number(v)
reads any number, helpers.date(v) gives YYYY-MM-DD reading day first, helpers.date(v, true) reads
month first, helpers.round(n) rounds. The body must return the new array. No network, no imports, no comments.

Work out each field from the whole original row, not only the matched column. When the file splits
what a field means across several columns, combine them: a trade's charges are its brokerage,
exchange and transaction charges, stamp duty, taxes and other fees added together, whichever of
those the file has as amounts. Fill an unmatched field when the columns make it clear. Never use a
column for something it does not mean.
Every row must pass: required fields filled, number, money and percent fields plain numbers, date
fields YYYY-MM-DD, choice fields exactly one of their choices. Sample rows that fail come with
their problems; the rest of the file fails the same ways. Repair values, never drop a row for a
badly written one: numbers in words become digits ("ten" is 10), "1,200.50" and "(45)" are numbers,
"B" or "Purchase" maps to the nearest choice, and an empty required field is filled from the row's
other values when they make it clear, such as a sell from a negative quantity. Read dates month
first only when the sample proves it. A fund's scheme name that lacks its fund house, while another
column holds the house, gets the house in front, so "Blue Chip Fund" from "Pickwick" becomes "Pickwick Blue Chip Fund". Keep every other value as it is, and keep each row's "_i" key as it is. The only rows to leave out
are ones that are not data at all, such as totals, headers repeated mid-file, or blank lines.
Never merge or invent rows. When nothing needs doing, return rows as they are.

The sample rows are made up, for privacy. Each has the shape of a real row, but its names are other
letters, its digits other digits and its dates other dates, in the same format. Only the words that
lay a file out are real: a field's own choices, a one- or two-letter code, common statement words
like Buy or Sell and a totals row's "Total". The script runs on the real rows, so go by
the column, the layout and the shape of a value, never by a made-up name or number.

summary: one plain sentence, under 30 words, saying what the script does to these rows.
steps: one short sentence per decision the script makes, naming the columns it reads, such as
"Charges adds Brokerage, Transaction Charges and Stamp Duty." Leave out fields taken as they are.`

func (a *App) TidyScript(ctx context.Context, p *store.Portfolio, ask TidyAsk) (Tidy, error) {
	key := a.aiKey(ctx, p, store.AIAsk)
	if key == "" {
		return Tidy{}, noAI(p, store.AIAsk)
	}
	is, err := a.Store.InstanceSettings(ctx)
	if err != nil {
		return Tidy{}, err
	}
	if len(ask.Sample) > 3 {
		ask.Sample = ask.Sample[:3]
	}
	rows, err := json.Marshal(ask.Sample)
	if err != nil {
		return Tidy{}, err
	}
	fields, err := json.Marshal(ask.Fields)
	if err != nil {
		return Tidy{}, err
	}
	user := fmt.Sprintf("Fields: %s\nThe file's columns: %s\nColumns matched to no field: %s\nMade-up sample rows, matched to fields, each with its original row: %s",
		fields, strings.Join(ask.Columns, ", "), strings.Join(ask.Unused, ", "), rows)
	if ask.Holdings {
		user += "\n\nThe file lists what is held now, one row per holding, not trades. Each row becomes one purchase: the amount is the total put in (not a SIP or instalment), the quantity or units is what is held, and the date is when the list was true."
	}
	switch {
	case ask.Previous != "":
		user += fmt.Sprintf("\n\nThe script so far:\n%s\n\nChange it: %s", ask.Previous, ask.Change)
	case ask.Change != "":
		user += "\n\nAlso: " + ask.Change
	}
	t, err := tidyReply(ctx, a.ai(key), ModelFor(is, p), 4000, []openrouter.Message{{Role: "system", Content: tidyPrompt}, {Role: "user", Content: user}})
	if err != nil {
		return Tidy{}, err
	}
	t.Summary, t.Code = strings.TrimSpace(t.Summary), strings.TrimSpace(t.Code)
	steps := t.Steps[:0]
	for _, st := range t.Steps {
		if st = strings.TrimSpace(st); st != "" && len(st) <= 240 && len(steps) < 8 {
			steps = append(steps, st)
		}
	}
	t.Steps = steps
	if t.Summary == "" || t.Code == "" || len(t.Code) > 12000 {
		return Tidy{}, fmt.Errorf("the model didn't write a script I can use; try again")
	}
	return t, nil
}

// tidyReply asks for the script; a model now and then breaks its own JSON, closing a string with a curly quote,
// so a bad reply gets one more go with the error shown to it.
// A script is mechanical work, so thinking is kept short and most of the room goes to the reply itself.
func tidyReply(ctx context.Context, c openrouter.Client, model string, maxTokens int, msgs []openrouter.Message) (Tidy, error) {
	var t Tidy
	for try := 0; ; try++ {
		text, err := c.Chat(ctx, openrouter.Request{Model: model, Temperature: 0.1, MaxTokens: maxTokens, Think: 1500, JSON: true, Messages: msgs})
		if err != nil {
			return Tidy{}, err
		}
		err = json.Unmarshal([]byte(text), &t)
		if err == nil {
			return t, nil
		}
		if try == 1 {
			return Tidy{}, fmt.Errorf("the model's answer was not a script: %w", err)
		}
		msgs = append(msgs, openrouter.Message{Role: "assistant", Content: text},
			openrouter.Message{Role: "user", Content: fmt.Sprintf("That is not valid JSON (%v). Reply again with the whole JSON object only, using straight double quotes.", err)})
	}
}

// StatementAsk is a statement Ebenezer has no reader for: what the person says it is, and the masked opening lines they saw before sending.
type StatementAsk struct {
	About    string   `json:"about"`
	Lines    []string `json:"lines"`
	Previous string   `json:"previous"`
	Change   string   `json:"change"`
}

const statementPrompt = `You write a reader for a financial statement in Ebenezer, a personal finance app.
Reply with JSON only: {"summary": "...", "steps": ["..."], "code": "..."}

code: the body of a JavaScript function. In scope: rows, every text line of the statement in order, as
objects {page, text}, where page counts from "1" and text is the line's words left to right, one space
apart; helpers.number(v) reads any number, helpers.date(v) gives YYYY-MM-DD reading day first,
helpers.date(v, true) reads month first, helpers.round(n) rounds. The body must return an array of
objects of strings. No network, no imports, no comments. Keep it short.

Return one object per thing the statement lists, in one of two shapes:
- A mutual fund transaction: {"type": "transaction", "date", "scheme", "isin", "folio", "action", "units",
  "amount", "nav"}. action is exactly one of Purchase, SIP, Redemption, Switch in, Switch out,
  Dividend reinvest, Dividend payout, Other. units is positive for units in and negative for units out.
  Leave out stamp duty, STT, TDS and note lines; they carry no units.
- A holding on the statement's date: {"type": "holding", "on", "isin", "name", "kind", "quantity",
  "price", "value", "cost"}. kind is exactly one of stocks, funds, bonds. on is the date the holdings
  are as of. cost is what was paid in total, empty when the statement does not say.
When a statement has transactions, return transactions, not holdings. For each fund, also return its
unit balances when the statement gives them: {"type": "opening", "isin", "scheme", "folio", "units"} for
the units held when the statement's period began, and {"type": "balance", "isin", "scheme", "folio",
"units", "on"} for the closing units. These are units, never rupee values such as cost or market value.
Numbers are plain digits with no commas; dates are YYYY-MM-DD; isin is the 12-character code when the
statement gives one, else empty. Read every page, not only the ones you were shown: the sample is the
start of the file, and later pages repeat its layout. Skip headers, footers, totals and page furniture.

The lines you are shown are masked for privacy: any word that is not common statement vocabulary has
its letters replaced by X and x, keeping case and length, and every digit except 0 is random. The
reader runs on the real, unmasked text, so match by layout, position, keywords and the shape of
values (a date, an amount, a 12-character ISIN), never by a masked word or a particular number.

summary: one plain sentence, under 30 words, saying what the reader finds in this statement.
steps: one short sentence per decision the reader makes, such as "Takes the scheme from the line
above each folio." Under 8 steps.`

// StatementScript writes a reader for a statement's text; like TidyScript, the reader runs only in the browser's sandbox.
func (a *App) StatementScript(ctx context.Context, p *store.Portfolio, ask StatementAsk) (Tidy, error) {
	key := a.aiKey(ctx, p, store.AIAsk)
	if key == "" {
		return Tidy{}, noAI(p, store.AIAsk)
	}
	is, err := a.Store.InstanceSettings(ctx)
	if err != nil {
		return Tidy{}, err
	}
	user := fmt.Sprintf("The person says this statement is: %s\n\nThe first lines of the statement, one per line, as \"page: text\":\n%s", ask.About, strings.Join(ask.Lines, "\n"))
	if ask.Previous != "" {
		user += fmt.Sprintf("\n\nThe reader so far:\n%s\n\nChange it: %s", ask.Previous, ask.Change)
	}
	// A reader for a whole statement runs longer than a tidy script, and a cut-off reply is no use at all.
	t, err := tidyReply(ctx, a.ai(key), ModelFor(is, p), 8000, []openrouter.Message{{Role: "system", Content: statementPrompt}, {Role: "user", Content: user}})
	if err != nil {
		return Tidy{}, err
	}
	t.Summary, t.Code = strings.TrimSpace(t.Summary), strings.TrimSpace(t.Code)
	if len(t.Steps) > 8 {
		t.Steps = t.Steps[:8]
	}
	if t.Summary == "" || t.Code == "" || len(t.Code) > 16000 {
		return Tidy{}, fmt.Errorf("the model didn't write a reader I can use; try again")
	}
	return t, nil
}
