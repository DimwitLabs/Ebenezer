package openrouter

import (
	"net/http"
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
