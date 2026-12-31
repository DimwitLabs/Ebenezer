import { FoldCard, Tag } from "@dimwitlabs/youdimwit";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

interface Props {
  id?: string;
  icon: string;
  title: string;
  summary?: string;
  badge?: string;
  to?: string;
  children?: ReactNode;
}

// Drafts live in the parent, so closing keeps them; buttons stay out of the header so it is one target.
export default function Fold({ id = "", icon, title, summary, badge, to, children }: Props) {
  const { hash } = useLocation();
  const [open, setOpen] = useState(hash === `#${id}`);
  useEffect(() => {
    if (!id || hash !== `#${id}`) return;
    setOpen(true);
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
  }, [hash, id]);
  const tag = badge && (
    <Tag size="s" tone="negative">
      {badge}
    </Tag>
  );

  if (to) return <FoldCard className="fold" icon={icon} title={title} summary={summary} summaryLines={2} badge={tag} href={to} />;
  return (
    <FoldCard className="fold" id={id} icon={icon} title={title} summary={summary} summaryLines={2} badge={tag} open={open} onToggle={setOpen} lazy>
      <div className="fold-b">{children}</div>
    </FoldCard>
  );
}
