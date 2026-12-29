import { HeroCard, Tag } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

import type { StatItem } from "./Stat";

export interface HeroPill {
  icon: string;
  text: ReactNode;
  bad?: boolean;
}

interface Props {
  icon: string;
  title: string;
  meta: ReactNode;
  value?: ReactNode;
  pill?: HeroPill;
  pair?: StatItem[];
  sub?: ReactNode;
  stats?: StatItem[];
  foot: ReactNode;
  footIcon?: string;
}

// The pill is a Tag of its own, not the card's trend: that one always draws an arrow, and a pill here may be a due date.
export function Hero({ icon, title, meta, value, pill, pair, sub, stats = [], foot, footIcon = "info" }: Props) {
  return (
    <HeroCard
      className="s8"
      icon={icon}
      title={title}
      meta={meta}
      figure={
        pair ? undefined : (
          <>
            {value}
            {pill && (
              <Tag solid size="l" tone={pill.bad ? "negative" : "positive"} icon={pill.icon}>
                {pill.text}
              </Tag>
            )}
          </>
        )
      }
      pair={pair?.map((p) => ({ label: p.label as string, figure: p.value, hint: p.sub }))}
      sentence={sub}
      stats={stats.length > 0 ? stats.map((s) => ({ label: s.label as string, value: s.value })) : undefined}
      foot={foot}
      footIcon={footIcon}
    />
  );
}
