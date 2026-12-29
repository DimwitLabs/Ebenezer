import { FoldCard, Icon, Tag } from "@dimwitlabs/youdimwit";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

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

  // shortcut: the kit's FoldCard cannot be a link, so this borrows its class names; use FoldCard once it takes href.
  if (to)
    return (
      <section className="fold ydw-fold">
        <Link to={to} className="ydw-fold-head ydw-state ydw-focus">
          <span className="ydw-fold-lead">
            <Icon>{icon}</Icon>
          </span>
          <span className="ydw-fold-text">
            <span className="ydw-fold-title">{title}</span>
            {summary && <span className="ydw-fold-summary">{summary}</span>}
          </span>
          {tag}
          <Icon className="ydw-fold-chevron">chevron_right</Icon>
        </Link>
      </section>
    );
  return (
    <section className="fold" id={id}>
      <FoldCard icon={icon} title={title} summary={summary} badge={tag} open={open} onToggle={setOpen}>
        {open && <div className="fold-b">{children}</div>}
      </FoldCard>
    </section>
  );
}
