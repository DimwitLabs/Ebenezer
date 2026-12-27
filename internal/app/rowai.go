package app

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/DimwitLabs/ebenezer/internal/kinds"
	"github.com/DimwitLabs/ebenezer/internal/news"
	"github.com/DimwitLabs/ebenezer/internal/openrouter"
	"github.com/DimwitLabs/ebenezer/internal/store"
	"github.com/DimwitLabs/ebenezer/internal/value"
)

// RowReply is a row read from a line someone typed. Nothing is saved here: the row goes back for the person to add or change.
type RowReply struct {
	Reply string            `json:"reply"`
	Row   map[string]string `json:"row"`
	// Ready says every required field is filled, so the row can be offered for adding.
	Ready bool `json:"ready"`
}

const rowPrompt = `You turn one line a person typed into a row for a section of Ebenezer, a personal finance app.
Reply with JSON only: {"row": {"<field key>": "<value>"}, "ask": ""}

row holds only what the line says, under the field keys given. Never guess a value the line does not
give. Text is as the person wrote it, tidied into a name. Numbers, money and percent are plain digits:
"1.8L" or "1.8 lakh" is 180000, "2 cr" is 20000000, "45k" is 45000. Dates are YYYY-MM-DD; a date with
no year is the latest such day up to today. A choice field is exactly one of its choices, the nearest
one to what was said ("18k gold" is "Gold 18K").
When a row so far is given, the line changes it: return the whole row with only what the line says changed.
ask: empty, unless the line is not about a row for this section at all; then one short sentence saying what to tell you.`

// RowFromLine asks the model to read a line as a row of the given fields, called what ("row", "card") in the reply. It is sent
// the line, the field names and choices, and the row so far, which came from earlier lines; nothing else of the portfolio.
func (a *App) RowFromLine(ctx context.Context, p *store.Portfolio, sec []kinds.Field, what, line string, pending map[string]string) (RowReply, error) {
	key := a.aiKey(ctx, p, store.AIAsk)
	if key == "" {
		return RowReply{}, noAI(p, store.AIAsk)
	}
	is, err := a.Store.InstanceSettings(ctx)
	if err != nil {
		return RowReply{}, err
	}
	type field struct {
		Key      string   `json:"key"`
		Label    string   `json:"label"`
		Type     string   `json:"type"`
		Required bool     `json:"required,omitempty"`
		Choices  []string `json:"choices,omitempty"`
		Info     string   `json:"info,omitempty"`
	}
	fields := make([]field, 0, len(sec))
	for _, f := range sec {
		fields = append(fields, field{f.Key, f.Label, f.Type, f.Required, f.Choices, f.Info})
	}
	described, err := json.Marshal(fields)
	if err != nil {
		return RowReply{}, err
	}
	user := fmt.Sprintf("Fields: %s\nToday is %s.", described, Today().Format("2006-01-02"))
	if so, _ := RowFromReply(sec, pending); len(so) > 0 {
		was, err := json.Marshal(so)
		if err != nil {
			return RowReply{}, err
		}
		user += fmt.Sprintf("\nThe row so far: %s", was)
	}
	user += "\nThe line: " + news.Cut(line, 500)
	text, err := a.ai(key).Chat(ctx, openrouter.Request{Model: ModelFor(is, p), Temperature: 0.1, MaxTokens: 1500, Think: 500, JSON: true,
		Messages: []openrouter.Message{{Role: "system", Content: rowPrompt}, {Role: "user", Content: user}}})
	if err != nil {
		return RowReply{}, err
	}
	var got struct {
		Row map[string]any `json:"row"`
		Ask string         `json:"ask"`
	}
	if err := json.Unmarshal([]byte(text), &got); err != nil {
		return RowReply{}, fmt.Errorf("the model's answer was not a row: %w", err)
	}
	// A change that came back empty must not lose what was already read.
	merged := map[string]any{}
	for k, v := range pending {
		merged[k] = v
	}
	for k, v := range got.Row {
		merged[k] = v
	}
	row, missing := RowFromReply(sec, merged)
	switch {
	case len(row) == 0 || (len(got.Row) == 0 && strings.TrimSpace(got.Ask) != ""):
		reply := news.Cut(strings.TrimSpace(got.Ask), 240)
		if reply == "" {
			reply = "I couldn't make a " + what + " of that. Tell me what it is in a line."
		}
		return RowReply{Reply: reply, Row: row, Ready: len(row) > 0 && len(missing) == 0}, nil
	case len(missing) > 0:
		return RowReply{Reply: "I need " + strings.ToLower(andWords(missing)) + " before I can add that.", Row: row}, nil
	}
	return RowReply{Reply: "Here is the " + what + " I'd add.", Row: row, Ready: true}, nil
}

// RowFromReply keeps what a model's row holds that the section can take: known fields only, numbers as digits, dates as
// YYYY-MM-DD and a choice as one of its choices. Anything else is dropped rather than saved wrong, and the required fields
// left unfilled come back by label, to be asked for.
func RowFromReply[V any](fields []kinds.Field, got map[string]V) (row map[string]string, missing []string) {
	row = map[string]string{}
	for _, f := range fields {
		v, ok := rowValue(f, any(got[f.Key]))
		if ok {
			row[f.Key] = v
		} else if f.Required {
			missing = append(missing, f.Label)
		}
	}
	return row, missing
}

func rowValue(f kinds.Field, v any) (string, bool) {
	s := value.Text(v)
	if s == "" || len(s) > 500 {
		return "", false
	}
	switch f.Type {
	case "number", "money", "percent":
		n, ok := value.Number(s)
		if !ok {
			return "", false
		}
		return strconv.FormatFloat(n, 'f', -1, 64), true
	case "date":
		d, ok := value.Date(s)
		if !ok {
			return "", false
		}
		return d.Format("2006-01-02"), true
	case "choice":
		for _, c := range f.Choices {
			if strings.EqualFold(c, s) {
				return c, true
			}
		}
		return "", false
	}
	return s, true
}

func andWords(words []string) string {
	if len(words) < 2 {
		return strings.Join(words, "")
	}
	return strings.Join(words[:len(words)-1], ", ") + " and " + words[len(words)-1]
}
