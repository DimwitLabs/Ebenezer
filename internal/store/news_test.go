package store

import (
	"context"
	"testing"
	"time"
)

func TestNewsMarksAreEachPersonsOwnAndGoWithTheStory(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	me, _ := st.CreateUser(ctx, "me@example.com", "Me", "hash")
	asha, _ := st.CreateUser(ctx, "asha@example.com", "Asha", "hash")
	mine, err := st.CreatePortfolio(ctx, me, "Mine", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	hers, err := st.CreatePortfolio(ctx, asha, "Hers", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []*Portfolio{mine, hers} {
		if err := st.SaveNews(ctx, p.ID, []NewsItem{{Link: "https://example.com/a", Title: "A", Scrips: []string{}, About: []string{}}, {Link: "https://example.com/b", Title: "B", Scrips: []string{}, About: []string{}}}); err != nil {
			t.Fatal(err)
		}
	}
	marked := func(userID, portfolioID string) []NewsItem {
		t.Helper()
		items, err := st.News(ctx, portfolioID, time.Now().AddDate(0, 0, -1), 10)
		if err != nil || len(items) != 2 {
			t.Fatalf("news = %v, %v", items, err)
		}
		if err := st.MarkedNews(ctx, userID, items); err != nil {
			t.Fatal(err)
		}
		if items[0].Title != "A" {
			items[0], items[1] = items[1], items[0]
		}
		return items
	}
	a, b := marked(me.ID, mine.ID)[0].ID, marked(me.ID, mine.ID)[1].ID
	theirs := marked(asha.ID, hers.ID)[0].ID
	yes, no := true, false

	if err := st.MarkNews(ctx, me.ID, mine.ID, []int64{a, b, theirs}, &yes, nil); err != nil {
		t.Fatal(err)
	}
	if err := st.MarkNews(ctx, me.ID, mine.ID, []int64{a}, nil, &yes); err != nil {
		t.Fatal(err)
	}
	if err := st.MarkNews(ctx, me.ID, mine.ID, []int64{b}, &no, nil); err != nil {
		t.Fatal(err)
	}
	if got := marked(me.ID, mine.ID); !got[0].Read || !got[0].Saved || got[1].Read || got[1].Saved {
		t.Fatalf("my marks = %+v", got)
	}
	if got := marked(asha.ID, mine.ID); got[0].Read || got[0].Saved {
		t.Fatalf("my marks showed for someone else: %+v", got)
	}
	if got := marked(me.ID, hers.ID); got[0].Read {
		t.Fatalf("a story of another portfolio was marked: %+v", got)
	}

	if err := st.MarkNews(ctx, asha.ID, hers.ID, []int64{theirs}, &yes, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := st.pool.Exec(ctx, st.q(`DELETE FROM {s}.news WHERE id = $1`), a); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteUser(ctx, asha.ID); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := st.pool.QueryRow(ctx, st.q(`SELECT count(*) FROM {s}.news_marks`)).Scan(&left); err != nil || left != 1 {
		t.Fatalf("marks left = %d, %v; want only the one on story B", left, err)
	}
}

func TestANewsDigestIsOnePerPortfolioAndOverwritten(t *testing.T) {
	st, _ := openTwice(t)
	ctx := context.Background()
	me, _ := st.CreateUser(ctx, "me@example.com", "Me", "hash")
	p, err := st.CreatePortfolio(ctx, me, "Mine", "INR", 4)
	if err != nil {
		t.Fatal(err)
	}
	if d, err := st.NewsDigest(ctx, p.ID); d != nil || err != nil {
		t.Fatalf("a digest before any was written: %+v, %v", d, err)
	}
	for _, d := range []NewsDigest{{Text: "first", Sees: "one", Signal: 1, Noise: 2}, {Text: "second", Sees: "two", Signal: 3, Noise: 4}} {
		if err := st.SaveNewsDigest(ctx, p.ID, d); err != nil {
			t.Fatal(err)
		}
	}
	d, err := st.NewsDigest(ctx, p.ID)
	if err != nil || d == nil || d.Text != "second" || d.Sees != "two" || d.Signal != 3 || d.Noise != 4 || d.GeneratedAt.IsZero() {
		t.Fatalf("digest = %+v, %v", d, err)
	}
}
