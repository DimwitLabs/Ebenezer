package openrouter

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestParseFailsOnlyWhereACutReplyIsUseless(t *testing.T) {
	reply := func(finish, content string) []byte {
		return []byte(`{"choices":[{"finish_reason":"` + finish + `","message":{"content":"` + content + `"}}],"usage":{"completion_tokens":100}}`)
	}
	ok := &http.Response{StatusCode: http.StatusOK}
	cases := []struct {
		name    string
		raw     []byte
		json    bool
		want    string
		wantErr bool
	}{
		{"cut-off JSON", reply("length", `{\"code\": \"x`), true, "", true},
		{"cut-off prose", reply("length", "Your three smallest holdings are"), false, "Your three smallest holdings are", false},
		{"empty reply", reply("stop", ""), false, "", true},
		{"fenced JSON", reply("stop", "```json\\n{}\\n```"), true, "{}", false},
	}
	for _, c := range cases {
		got, err := parse(ok, c.raw, Request{Model: "m", JSON: c.json})
		if (err != nil) != c.wantErr || got != c.want {
			t.Errorf("%s: got %q, %v", c.name, got, err)
		}
	}
}

func TestChatTriesOnceMoreWhenThinkingUsedTheRoom(t *testing.T) {
	var asked []float64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			MaxTokens float64 `json:"max_tokens"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		asked = append(asked, body.MaxTokens)
		if len(asked) == 1 {
			_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"length","message":{"content":""}}],"usage":{"completion_tokens":600,"completion_tokens_details":{"reasoning_tokens":600}}}`))
			return
		}
		_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"stop","message":{"content":"{}"}}]}`))
	}))
	defer srv.Close()
	got, err := Client{Key: "k", URL: srv.URL, HTTP: srv.Client()}.Chat(context.Background(), Request{Model: "m", MaxTokens: 600, JSON: true})
	if err != nil || got != "{}" || len(asked) != 2 || asked[1] != 2400 {
		t.Errorf("got %q, %v, asked %v", got, err, asked)
	}
}

func TestChatAsksAgainForProseCutShortByThinking(t *testing.T) {
	asked := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if asked++; asked == 1 {
			_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"length","message":{"content":"Half a sent"}}],"usage":{"completion_tokens":1500,"completion_tokens_details":{"reasoning_tokens":1250}}}`))
			return
		}
		_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"stop","message":{"content":"A whole sentence."}}]}`))
	}))
	defer srv.Close()
	got, err := Client{Key: "k", URL: srv.URL, HTTP: srv.Client()}.Chat(context.Background(), Request{Model: "m", MaxTokens: 1500})
	if err != nil || got != "A whole sentence." || asked != 2 {
		t.Errorf("got %q, %v, asked %d times", got, err, asked)
	}
}
