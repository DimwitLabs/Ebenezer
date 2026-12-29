import { Button, Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import RunNow, { Status, useFinished, useJobs } from "../components/RunNow";
import FilingPDF from "../components/FilingPDF";
import Progress from "../design-system/Progress";
import { Badge } from "../design-system/Badge";
import { ToggleChips } from "../design-system/Chips";
import { Empty } from "../design-system/Empty";
import { PageHead } from "../design-system/PageHead";
import { useSnack } from "../design-system/Snack";
import NewsRead from "../components/NewsRead";
import Verdict from "../components/Verdict";
import { markNews, type NewsDigest, type NewsItem } from "../lib/api";
import { ago } from "../lib/format";
import { useInterval, useLoad } from "../lib/hooks";
import { inFilter, NEWS_FILTERS, newsCounts, unread, type NewsFilter } from "../lib/news";
import { usePortfolio, useTo } from "../lib/session";

function dayOf(iso: string | null): string {
  if (!iso) return "Undated";
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

// Stories arrive newest first, so each day's group keeps that order.
function byDay(items: NewsItem[]): [string, NewsItem[]][] {
  const out: [string, NewsItem[]][] = [];
  for (const n of items) {
    const day = dayOf(n.publishedAt);
    if (out.at(-1)?.[0] === day) out.at(-1)![1].push(n);
    else out.push([day, [n]]);
  }
  return out;
}

export default function NewsScreen() {
  const p = usePortfolio();
  const news = useLoad<NewsItem[]>(`/portfolios/${p.id}/news`);
  const jobs = useJobs();
  const job = jobs.data?.find((j) => j.name === "news");
  const digest = useLoad<NewsDigest | null>(`/portfolios/${p.id}/news/digest`);
  const [filter, setFilter] = useState<NewsFilter | null>(null);
  const navigate = useNavigate();
  const to = useTo();
  const say = useSnack();
  useFinished(job, news.reload);
  useFinished(job, digest.reload);
  useInterval(news.reload, job?.running ? 4000 : null);

  const all = news.data ?? [];
  const counts = newsCounts(all);
  // The screen opens on what is left to read, and on everything once that is nothing, rather than on an empty list.
  const shown: NewsFilter = filter ?? (counts.unread > 0 ? "unread" : "all");
  const items = all.filter((n) => inFilter(n, shown));
  const unreadShown = items.filter((n) => !n.read).map((n) => n.id);

  const mark = (ids: number[], change: { read?: boolean; saved?: boolean }) => {
    const was = new Map(all.filter((n) => ids.includes(n.id)).map((n) => [n.id, n]));
    // The filter in view is pinned, so marking the last unread story does not switch the list underneath the reader.
    setFilter(shown);
    news.setData((d) => d && d.map((n) => (was.has(n.id) ? { ...n, ...change } : n)));
    markNews(p.id, ids, change).catch((e: Error) => {
      news.setData((d) => d && d.map((n) => (was.has(n.id) ? { ...n, read: was.get(n.id)!.read, saved: was.get(n.id)!.saved } : n)));
      say(e.message, true);
    });
  };
  const opened = (n: NewsItem) => {
    if (!n.read) mark([n.id], { read: true });
  };
  const markAll = () => {
    mark(unreadShown, { read: true });
    say(`${unreadShown.length} ${unreadShown.length === 1 ? "story" : "stories"} marked read`, false, { label: "Undo", run: () => mark(unreadShown, { read: false }) });
  };

  return (
    <>
      <PageHead title="News" />
      <Status job={job}>
        <Button variant="text" onClick={() => navigate(to("/settings#news"))}>
          {p.settings.news.enabled ? `At ${p.settings.news.times.join(", ") || "no times"}` : "Schedule off"}
        </Button>
        <RunNow job={job} onDone={jobs.reload} label="Fetch now" />
      </Status>
      {job?.running && job.progress && <Progress done={job.progress.done} total={job.progress.total} label="Scrips read" />}
      <div className="newsbar">
        <ToggleChips label="Filter" radio options={NEWS_FILTERS.map(([f, label]) => [f, `${label} ${counts[f]}`])} on={(f) => shown === f} onPick={setFilter} />
        <Button variant="text" size="xs" onClick={markAll} disabled={unreadShown.length === 0} icon={<Icon>done_all</Icon>}>
          Mark all read
        </Button>
      </div>
      <NewsRead read={digest.data} />
      {items.length === 0 && (
        <div className="card">
          <Empty
            icon="newspaper"
            title={
              job?.running
                ? "I'm reading the first scrips. Stories appear here as I judge each few."
                : news.data?.length
                  ? "Nothing under this filter."
                  : "No news yet. Fetch now, or wait for the schedule."
            }
            line="I search news by each company's full name, never a bare ticker, and the AI judges it when a key is set."
          />
        </div>
      )}
      {byDay(items).map(([day, stories]) => (
        <section className="card newsday" key={day}>
          <div className="newsday-h">
            <b>{day}</b>
            <span>
              {stories.length} {stories.length === 1 ? "story" : "stories"}
              {shown !== "unread" && stories.some(unread) && ` · ${stories.filter(unread).length} unread`}
            </span>
          </div>
          {stories.map((n) => (
            <article className={`nrow${n.read ? " read" : ""}`} key={n.id}>
              <Badge tone="ok" title={n.scrips.join(", ")}>
                {n.scrips[0] ?? "News"}
                {n.scrips.length > 1 && ` +${n.scrips.length - 1}`}
              </Badge>
              <div className="nt">
                <a href={n.link} target="_blank" rel="noreferrer noopener" title={n.title} onClick={() => opened(n)} onAuxClick={() => opened(n)}>
                  {n.title}
                </a>
                <span>
                  {(shown === "all" || shown === "saved" || !n.verdict) && <Verdict verdict={n.verdict} judge={{ pid: p.id, id: n.id }} onJudged={news.reload} />}
                  {n.reason || n.snippet}
                </span>
              </div>
              <span className="nw">
                {n.source}
                <i>
                  {ago(n.publishedAt)}
                  {n.also > 0 && ` · +${n.also} similar`}
                </i>
              </span>
              <span className="nacts">
                <FilingPDF pid={p.id} item={n} onOpen={() => opened(n)} />
                <IconButton
                  onClick={() => mark([n.id], { saved: !n.saved })}
                  aria-label={n.saved ? "Saved for later; remove" : "Read later"}
                  title={n.saved ? "Saved for later" : "Read later"}
                  icon={<Icon className={n.saved ? "on" : undefined}>bookmark</Icon>}
                />
                <IconButton
                  onClick={() => mark([n.id], { read: !n.read })}
                  aria-label={n.read ? "Mark unread" : "Mark read"}
                  title={n.read ? "Mark unread" : "Mark read"}
                  icon={<Icon>{n.read ? "mark_email_unread" : "done"}</Icon>}
                />
              </span>
            </article>
          ))}
        </section>
      ))}
    </>
  );
}
