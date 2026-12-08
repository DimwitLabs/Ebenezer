import { useState } from "react";

import Chart, { token } from "../design-system/Chart";
import { ToggleChips } from "../design-system/Chips";
import Spinner from "../design-system/Spinner";
import type { Trend } from "../lib/api";
import { pct } from "../lib/format";
import { useInterval, useLoad } from "../lib/hooks";

/** Your XIRR at the end of each year and today, for everything or one section, beside the benchmark run on the same money. */
export default function XirrTrend({ portfolio, benchmark }: { portfolio: string; benchmark: string }) {
  const [section, setSection] = useState("all");
  const { data, error, reload } = useLoad<Trend>(`/portfolios/${portfolio}/xirr-trend?section=${section}`);
  useInterval(reload, data?.fetching ? 15000 : null);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner />;
  const points = data.points.filter((p) => p.xirr !== null);
  const label = (day: string, i: number) => (i === data.points.length - 1 ? "Now" : day.slice(0, 4));
  return (
    <>
      {data.options.length > 2 && <ToggleChips label="Show the XIRR of" radio options={data.options.map((o) => [o.id, o.name])} on={(id) => id === section} onPick={setSection} />}
      {points.length < 2 ? (
        <p className="help">
          {data.fetching ? "Getting the closing prices of past year ends; the line fills in over the next few minutes." : "The line starts once you have held something past a year end."}
        </p>
      ) : (
        <Chart
          height={240}
          deps={[data]}
          option={() => ({
            grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
            tooltip: { trigger: "axis", valueFormatter: (v: number | null) => (v === null ? "—" : pct(v)) },
            xAxis: { type: "category", data: data.points.map((p, i) => label(p.day, i)), axisLine: { lineStyle: { color: token("--line") } }, axisLabel: { color: token("--text3") } },
            yAxis: { type: "value", splitLine: { lineStyle: { color: token("--line") } }, axisLabel: { color: token("--text3"), formatter: (v: number) => pct(v, 0) } },
            series: [
              { name: "Your XIRR", type: "line", data: data.points.map((p) => p.xirr), symbolSize: 7, lineStyle: { width: 3, color: token("--seg1") }, itemStyle: { color: token("--seg1") } },
              {
                name: `${benchmark}, same money`,
                type: "line",
                data: data.points.map((p) => p.benchmark),
                symbolSize: 5,
                lineStyle: { width: 1.5, type: "dashed", color: token("--text2") },
                itemStyle: { color: token("--text2") },
              },
            ],
          })}
        />
      )}
      {points.length >= 2 && (
        <div className="allocl trend-key">
          <div>
            <i style={{ background: "var(--seg1)" }} />
            Your XIRR at each year end
          </div>
          <div>
            <i style={{ background: "var(--text2)" }} />
            {benchmark} on the same money
          </div>
        </div>
      )}
      {data.left.length > 0 && <p className="help">Leaves out {new Intl.ListFormat("en-GB").format(data.left)}, which have no past values to work from.</p>}
      {data.points.some((p) => p.unpriced > 0) && <p className="help">A holding with no close at a year end counts at what it cost.</p>}
    </>
  );
}
