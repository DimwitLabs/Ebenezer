package news

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/DimwitLabs/ebenezer/internal/openrouter"
)

func TestQueryUsesFullName(t *testing.T) {
	cases := map[string]string{
		"HINDUSTAN AERONAUTICS LTD.": "Hindustan Aeronautics",
		"Sula Vineyards Limited":     "Sula Vineyards",
		"ITC LTD":                    "Itc",
	}
	for in, want := range cases {
		if got := Query(in); got != want {
			t.Errorf("%q: got %q", in, got)
		}
	}
}

func TestMergeFoldsNearDuplicates(t *testing.T) {
	items := Merge([]Item{
		{Scrips: []string{"ITC"}, Title: "ITC declares interim dividend of Rs 6.5 per share", Source: "Mint"},
		{Scrips: []string{"ITCHOTELS"}, Title: "ITC declares interim dividend of Rs 6.5 per share today", Source: "ET"},
		{Scrips: []string{"ITC"}, Title: "ITC declares interim dividend of Rs 6.5 per share", Source: "BSE filing"},
	})
	if len(items) != 2 || items[0].Also != 1 || len(items[0].Scrips) != 2 {
		t.Fatalf("got %+v", items)
	}
}

func TestPartialJudgeOverride(t *testing.T) {
	j, err := LoadJudge(json.RawMessage(`{"persona":"Be brief."}`))
	if err != nil {
		t.Fatal(err)
	}
	if j.Persona != "Be brief." || len(j.Categories) == 0 {
		t.Fatalf("got %+v", j)
	}
	for _, title := range []string{"Closure of Trading Window", "Compliance under Regulation 74 (5)", "Half-Yearly Report", "Appointment of Scrutinizer"} {
		if !j.Routine(title) {
			t.Fatalf("routine filing not matched: %s", title)
		}
	}
	if j.Routine("Board approves dividend of Rs 5") {
		t.Fatal("dividend counted as routine")
	}
}

func TestJudgeAppliesVerdictsAndDuplicates(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		content := `{"items":[{"id":1,"verdict":"signal","about":["ITC"],"category":"dividend","reason":"Pays 6.5 a share.","dup_of":null},
			{"id":2,"verdict":"signal","about":["ITC"],"category":"dividend","reason":"Same.","dup_of":1}]}`
		json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": content}}}})
	}))
	defer srv.Close()
	j, _ := LoadJudge(nil)
	ai := AI{Client: openrouter.Client{HTTP: srv.Client(), Key: "k", URL: srv.URL}, Model: "m"}
	items := []Item{
		{Scrips: []string{"ITC"}, Title: "ITC dividend", Source: "Mint"},
		{Scrips: []string{"ITC"}, Title: "Dividend from ITC", Source: "ET"},
		{Scrips: []string{"ITC"}, Title: "Trading window closure", Source: "BSE filing", Routine: true},
	}
	out, err := ai.Judge(context.Background(), j, items, []Scrip{{Code: "ITC", Name: "ITC LTD", Quantity: 10}}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if len(out) != 2 || out[0].Verdict != "signal" || out[0].Also != 1 || out[1].Verdict != "routine" {
		t.Fatalf("got %+v", out)
	}
}

func TestLiveCollect(t *testing.T) {
	if os.Getenv("EBENEZER_LIVE") == "" {
		t.Skip("set EBENEZER_LIVE=1")
	}
	j, _ := LoadJudge(nil)
	f := NewFetcher()
	rep, err := f.Collect(context.Background(), []Scrip{{Code: "ITC", Name: "ITC LTD.", BSECode: "500875", Quantity: 1}}, Options{WindowDays: 7, PerScrip: 6, Judge: j}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("fetched %d, kept %d, failed %v", rep.Fetched, len(rep.Items), rep.Failed)
	for _, it := range rep.Items {
		t.Logf("%s | %s | routine=%v", it.Source, it.Title, it.Routine)
	}
	if rep.Fetched == 0 {
		t.Fatal("nothing fetched")
	}
}

func TestFilingOnlyAllowsExchangePDFs(t *testing.T) {
	for link, want := range map[string]bool{
		"https://www.bseindia.com/xml-data/corpfiling/AttachLive/x.pdf": true,
		"https://nsearchives.nseindia.com/corporate/x.PDF":              true,
		"http://www.bseindia.com/x.pdf":                                 false,
		"https://www.bseindia.com/x.html":                               false,
		"https://evil.example/x.pdf":                                    false,
		"https://www.bseindia.com.evil.example/x.pdf":                   false,
	} {
		if Filing(link) != want {
			t.Errorf("Filing(%q) = %v", link, !want)
		}
	}
}

type countingTransport struct{ hits atomic.Int32 }

func (c *countingTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	c.hits.Add(1)
	time.Sleep(50 * time.Millisecond)
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`<rss><channel></channel></rss>`)), Header: http.Header{}, Request: r}, nil
}

func TestPortfoliosReadingOneScripAtOnceFetchItOnce(t *testing.T) {
	tr := &countingTransport{}
	f := &Fetcher{HTTP: &http.Client{Transport: tr}}
	sc := Scrip{Code: "TCS", Name: "Tata Consultancy Services"}
	var wg sync.WaitGroup
	for range 3 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := f.Bing(context.Background(), sc, 3, 6, time.Now()); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if _, err := f.Bing(context.Background(), sc, 3, 2, time.Now()); err != nil {
		t.Fatal(err)
	}
	if got := tr.hits.Load(); got != 2 {
		t.Fatalf("fetched %d times, want each of the two searches once", got)
	}
}

type feedTransport string

func (f feedTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(f))), Header: http.Header{}, Request: r}, nil
}

func TestFilingsReadBSEFeedForOneScrip(t *testing.T) {
	feed := "\xef\xbb\xbf" + `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>BSE</title>
<item><title>ITC Ltd (500875)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/a.pdf</link><scripcode>500875</scripcode><description>Outcome of Board Meeting&lt;BR&gt;held today</description><pubDate>09-Dec-2026 21:50:45</pubDate></item>
<item><title>SAIL (500113)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/b.pdf</link><scripcode>500113</scripcode><description>Offer for sale</description><pubDate>09-Dec-2026 21:47:13</pubDate></item>
<item><title>ITC Ltd (500875)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/</link><scripcode>500875</scripcode><description>Clarification sought on price movement</description><pubDate>09-Dec-2026 18:05:00</pubDate></item>
<item><title>ITC Ltd (500875)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/</link><scripcode>500875</scripcode><description>Second clarification</description><pubDate>09-Dec-2026 19:10:00</pubDate></item>
<item><title>ITC Ltd (500875)</title><link></link><scripcode>500875</scripcode><description>Too old</description><pubDate>01-Nov-2026 10:00:00</pubDate></item>
</channel></rss>`
	f := &Fetcher{HTTP: &http.Client{Transport: feedTransport(feed)}}
	now := time.Date(2026, 12, 9, 22, 0, 0, 0, time.UTC)
	got, err := f.Filings(context.Background(), Scrip{Code: "ITC", BSECode: "500875"}, 7, 5, now, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 3 || got[1].Link == got[2].Link || !strings.HasPrefix(got[1].Link, "https://www.bseindia.com/corporates/ann.html#500875-") {
		t.Fatalf("filings without a file name need links of their own: %+v", got)
	}
	if got[0].Link != "https://www.bseindia.com/xml-data/corpfiling/AttachLive/a.pdf" || !strings.HasPrefix(got[0].Title, "Outcome of Board Meeting") || got[0].Published.Format("2006-01-02 15:04") != "2026-12-09 21:50" {
		t.Fatalf("got %+v", got)
	}
}

type siteTransport map[string]string

func (s siteTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	body, ok := s[r.URL.Host+r.URL.Path]
	if !ok {
		return &http.Response{StatusCode: http.StatusNotFound, Body: http.NoBody, Header: http.Header{}, Request: r}, nil
	}
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}, Request: r}, nil
}

func TestBingKeepsOnlyStoriesTheirOwnPageDatesInsideTheWindow(t *testing.T) {
	item := func(title, path string) string {
		return `<item><title>` + title + `</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fpaper.example%2f` + path + `&amp;c=1</link><description>What happened.</description><pubDate>Wed, 09 Dec 2026 16:05:35 GMT</pubDate><News:Source>Paper</News:Source></item>`
	}
	pages := siteTransport{
		"www.bing.com/news/search": `<rss xmlns:News="https://www.bing.com/news"><channel>` + item("Fresh story", "fresh") + item("IPO to open on October 21", "october") +
			item("Share price live", "quote") + item("Gone", "gone") + `</channel></rss>`,
		"paper.example/fresh":   `<html><head><meta property="article:published_time" content="2026-12-09T10:00:00+05:30"></head></html>`,
		"paper.example/october": `<script type="application/ld+json">{"datePublished": "2026-10-14T09:30:00+05:30"}</script>`,
		"paper.example/quote":   `<html><body>₹1,234.50</body></html>`,
	}
	f := &Fetcher{HTTP: &http.Client{Transport: pages}}
	now := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	got, err := f.Bing(context.Background(), Scrip{Code: "JIO", Name: "Jio Platforms Ltd"}, 7, 5, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Title != "Fresh story" || got[0].Link != "https://paper.example/fresh" || got[0].Source != "Paper" ||
		got[0].Published.UTC().Format("2006-01-02 15:04") != "2026-12-09 04:30" {
		t.Fatalf("want only the story its page dates this week, dated by the page: %+v", got)
	}
}

func TestPageDateReadsTheFormsPublishersUse(t *testing.T) {
	for page, want := range map[string]string{
		`<meta property="article:published_time" content="2026-12-11T15:00:00Z">`:     "2026-12-11 15:00",
		`<meta content="2026-12-11T15:00:00+0530" property="article:published_time">`: "2026-12-11 09:30",
		`<meta itemprop="datePublished" content="Fri, 11 Dec 2026 15:00:00">`:         "2026-12-11 09:30",
		`{"@type":"NewsArticle","datePublished":"2026-12-11T15:00:00.000"}`:           "2026-12-11 09:30",
		`<time class="x" datetime="2026-12-11 15:00:00">11 Dec</time>`:                "2026-12-11 09:30",
		`<meta property="article:published_time" content="yesterday">`:                "0001-01-01 00:00",
		`<p>no date here</p>`: "0001-01-01 00:00",
	} {
		if got := PageDate([]byte(page)).UTC().Format("2006-01-02 15:04"); got != want {
			t.Errorf("PageDate(%s) = %s, want %s", page, got, want)
		}
	}
}

func TestStoryPagesAreOnlyReadFromPublicHTTPSAddresses(t *testing.T) {
	for link, want := range map[string]string{
		"http://www.bing.com/news/apiclick.aspx?url=https%3a%2f%2fpaper.example%2fa%3fb%3d1&c=2": "https://paper.example/a?b=1",
		"http://www.bing.com/news/apiclick.aspx?url=http%3a%2f%2fpaper.example%2fa":              "",
		"http://www.bing.com/news/apiclick.aspx?c=2":                                             "",
		"https://paper.example/a": "https://paper.example/a",
	} {
		if got := articleLink(link); got != want {
			t.Errorf("articleLink(%q) = %q, want %q", link, got, want)
		}
	}
	for address, public := range map[string]bool{"127.0.0.1:443": false, "10.0.0.5:443": false, "192.168.1.1:80": false, "169.254.169.254:80": false, "[::1]:443": false, "[::ffff:10.0.0.5]:443": false, "93.184.216.34:443": true} {
		if err := publicOnly("tcp", address, nil); (err == nil) != public {
			t.Errorf("publicOnly(%s) = %v", address, err)
		}
	}
}
