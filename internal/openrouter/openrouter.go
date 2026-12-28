package openrouter

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
)

const URL = "https://openrouter.ai/api/v1/chat/completions"

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type Client struct {
	HTTP *http.Client
	URL  string
	Key  string
}

type Request struct {
	Model       string
	Messages    []Message
	Temperature float64
	MaxTokens   int
	// Think caps the tokens a reasoning model may spend thinking, which count against MaxTokens; 0 leaves it to the model.
	Think int
	JSON  bool
	// retried marks the one second try Chat makes itself, with more room, when thinking used up the first.
	retried bool
}

// Chat sends a request and returns the reply, stripping the code fences some models wrap a JSON reply in even when asked for a JSON object.
func (c Client) Chat(ctx context.Context, r Request) (string, error) {
	body := map[string]any{"model": r.Model, "messages": r.Messages, "temperature": r.Temperature, "max_tokens": r.MaxTokens}
	if r.JSON {
		body["response_format"] = map[string]string{"type": "json_object"}
	}
	if r.Think > 0 {
		body["reasoning"] = map[string]int{"max_tokens": r.Think}
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	url := c.URL
	if url == "" {
		url = URL
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+c.Key)
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	text, err := parse(resp, raw, r)
	if _, ok := err.(thoughtOut); ok && !r.retried {
		r.retried, r.MaxTokens = true, r.MaxTokens*4
		return c.Chat(ctx, r)
	}
	return text, err
}

type thoughtOut struct{ msg string }

func (e thoughtOut) Error() string { return e.msg }

func parse(resp *http.Response, raw []byte, r Request) (string, error) {
	var out struct {
		Error *struct {
			Message  string `json:"message"`
			Metadata struct {
				Raw          string `json:"raw"`
				ProviderName string `json:"provider_name"`
			} `json:"metadata"`
		} `json:"error"`
		Choices []struct {
			FinishReason string `json:"finish_reason"`
			Message      struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
		Usage struct {
			Prompt     int `json:"prompt_tokens"`
			Completion int `json:"completion_tokens"`
			Details    struct {
				Reasoning int `json:"reasoning_tokens"`
			} `json:"completion_tokens_details"`
		} `json:"usage"`
	}
	_ = json.Unmarshal(raw, &out)
	if out.Error != nil && out.Error.Message != "" {
		// "Provider returned error" alone says nothing; the provider's own words are in metadata.
		if m := out.Error.Metadata; m.Raw != "" {
			raw := m.Raw
			if len(raw) > 300 {
				raw = raw[:300] + "…"
			}
			slog.Error("[openrouter/chat]: provider refused", "model", r.Model, "provider", m.ProviderName, "err", out.Error.Message, "raw", raw)
			return "", fmt.Errorf("openrouter: %s (%s): %s", out.Error.Message, m.ProviderName, raw)
		}
		slog.Error("[openrouter/chat]: refused", "model", r.Model, "status", resp.StatusCode, "err", out.Error.Message)
		return "", fmt.Errorf("openrouter: %s", out.Error.Message)
	}
	if resp.StatusCode != http.StatusOK {
		slog.Error("[openrouter/chat]: bad status", "model", r.Model, "status", resp.StatusCode)
		return "", fmt.Errorf("openrouter returned %s", resp.Status)
	}
	if len(out.Choices) == 0 {
		slog.Error("[openrouter/chat]: no choices in reply", "model", r.Model)
		return "", fmt.Errorf("openrouter: no reply")
	}
	choice := out.Choices[0]
	text := strings.TrimSpace(choice.Message.Content)
	slog.Info("[openrouter/chat]: replied", "model", r.Model, "finish", choice.FinishReason, "chars", len(text), "prompt_tokens", out.Usage.Prompt, "reply_tokens", out.Usage.Completion, "thinking_tokens", out.Usage.Details.Reasoning, "max_tokens", r.MaxTokens)
	// A reply cut short because thinking used the room is asked for once more with more of it, prose as much as JSON.
	if choice.FinishReason == "length" && out.Usage.Details.Reasoning > out.Usage.Completion/2 && !r.retried {
		return "", thoughtOut{fmt.Sprintf("the model spent %d of its %d tokens thinking and ran out before it finished; try again", out.Usage.Details.Reasoning, out.Usage.Completion)}
	}
	// Cut-off JSON can't be read at all; cut-off prose is still an answer, so only a JSON reply fails here.
	if choice.FinishReason == "length" && r.JSON {
		return "", fmt.Errorf("the model ran out of room after %d tokens before it finished", out.Usage.Completion)
	}
	if text == "" {
		return "", fmt.Errorf("the model sent back an empty reply (it stopped with %q)", choice.FinishReason)
	}
	if r.JSON {
		text = strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(strings.TrimPrefix(text, "```json"), "```"), "```"))
	}
	return text, nil
}
