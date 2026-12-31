import { Button, Icon, IconButton, Menu, MenuDivider, MenuItem, NavigationBar, NavigationBarItem, NavigationRail, NavigationRailItem } from "@dimwitlabs/youdimwit";
import { useEffect, useState, type CSSProperties, type MouseEvent } from "react";
import { matchPath, Outlet, useLocation, useNavigate } from "react-router-dom";

import { get, patch, type Portfolio } from "../lib/api";
import { short } from "../lib/format";
import { useMedia } from "../lib/hooks";
import { portfolioPath, useSession, useTo } from "../lib/session";
import BugDialog from "./BugDialog";
import PrivacyDialog from "./Privacy";
import { Badge } from "../design-system/Badge";
import GroupDialog from "./GroupDialog";
import { applySeed, applyTheme, reportPalette, savedTheme, type Theme } from "../lib/theme";
import { morph } from "../design-system/motion";

const NAV = [
  { to: "/", icon: "today", label: "Today" },
  { to: "/portfolio", icon: "account_balance_wallet", label: "Portfolio" },
  { to: "/expenses", icon: "receipt_long", label: "Expenses", end: true },
  { to: "/expenses/cards", icon: "credit_card", label: "Cards" },
  { to: "/news", icon: "newspaper", label: "News" },
  { to: "/ask", icon: "forum", label: "Ask" },
  { to: "/data", icon: "table_chart", label: "Data" },
  { to: "/settings", icon: "settings", label: "Settings" },
];

const NEXT_THEME: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const THEME_ICON: Record<Theme, string> = { system: "contrast", light: "light_mode", dark: "dark_mode" };

function people(names: string[], me?: string): string {
  const others = names.filter((n) => n !== me);
  if (others.length === 0) return "Just you";
  if (others.length === 1) return `You and ${others[0]}`;
  return `You, ${others[0]} and ${others.length - 1} more`;
}

export default function AppShell() {
  const { portfolios, portfolio, choose, signOut, user, replace } = useSession();
  const [theme, setTheme] = useState<Theme>(savedTheme);
  const [reporting, setReporting] = useState(false);
  const [grouping, setGrouping] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [worth, setWorth] = useState<Record<string, number>>({});

  useEffect(() => {
    if (portfolio?.color) applySeed(portfolio.color);
  }, [portfolio?.color]);

  // The emailed report uses colours computed here, so missing or stale saved ones are quietly backfilled.
  useEffect(() => {
    if (!portfolio) return;
    const palette = reportPalette(portfolio.color);
    const saved = portfolio.settings.palette ?? {};
    if (Object.keys(palette).every((k) => saved[k] === palette[k])) return;
    patch<Portfolio>(`/portfolios/${portfolio.id}`, { palette })
      .then(replace)
      .catch(() => {});
  }, [portfolio, replace]);
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const to = useTo();

  const switchTo = (id: string) => {
    const next = portfolios.find((p) => p.id === id);
    if (!next) return;
    choose(id);
    const screen = pathname.startsWith("/p/") ? pathname.split("/").slice(3).join("/") : "";
    navigate(portfolioPath(next.slug, screen ? `/${screen}` : "/"));
  };

  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  // The kit's links move without a view transition, so a plain click is followed here; a modified one is left to the browser.
  const follow = (href: string) => (e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(href, { viewTransition: true });
  };
  const compact = useMedia("(max-width: 53.75em)");
  const wide = useMedia("(min-width: 75em)");
  // Cards has no place of its own on a phone, so there it belongs to Expenses.
  const screens = compact ? NAV.filter((n) => n.to !== "/expenses/cards") : NAV;
  const item = (n: (typeof NAV)[number]) => {
    const href = to(n.to);
    const end = n.to === "/" || (n.end && !compact);
    return { icon: <Icon>{n.icon}</Icon>, label: n.label, href, active: !!matchPath({ path: href, end }, pathname), onClick: follow(href) };
  };

  const cycleTheme = () => {
    const t = NEXT_THEME[theme];
    morph(() => applyTheme(t));
    setTheme(t);
  };

  const loadWorth = () =>
    portfolios.forEach((p) =>
      get<{ netWorth: number }>(`/portfolios/${p.id}/summary`)
        .then((s) => setWorth((w) => ({ ...w, [p.id]: s.netWorth })))
        .catch(() => {}),
    );

  return (
    <div className="app">
      {compact ? (
        <NavigationBar aria-label="Screens" className="rail" horizontal={false}>
          {screens.map((n) => (
            <NavigationBarItem key={n.to} {...item(n)} />
          ))}
        </NavigationBar>
      ) : (
        <NavigationRail
          aria-label="Screens"
          className="rail"
          expanded={wide}
          brand={
            <>
              <img className="logo" src="/favicon.svg" alt="" />
              <span className="word">
                Ebenezer
                <small>Version {__VERSION__}</small>
              </span>
            </>
          }
          footer={
            <>
              <button type="button" className="guard ydw-state ydw-focus" onClick={() => setKeeping(true)} title="How your data is kept">
                <span className="ms" aria-hidden="true">
                  shield_lock
                </span>
                <span className="lbl">
                  <b>Private By Design</b>
                  <span>How your data is kept</span>
                </span>
              </button>
              <NavigationRailItem
                icon={<Icon>{user?.isOwner ? "admin_panel_settings" : "person"}</Icon>}
                label={user?.name ?? ""}
                href="/admin"
                active={pathname.startsWith("/admin")}
                onClick={follow("/admin")}
              />
            </>
          }
        >
          {screens.map((n) => (
            <NavigationRailItem key={n.to} {...item(n)} />
          ))}
        </NavigationRail>
      )}
      <div className="main">
        <header className="bar">
          <span className="anchor">
            <Menu
              baseline
              aria-label="Portfolios"
              className="pfmenu"
              trigger={(t) => (
                <Button
                  {...t}
                  variant="outlined"
                  className="pf"
                  onClick={loadWorth}
                  aria-label="Switch portfolio"
                  icon={
                    <span className="pfi ms" style={{ "--sw": portfolio?.color } as CSSProperties}>
                      {portfolio?.icon ?? "account_balance_wallet"}
                    </span>
                  }
                >
                  <span className="pfn">{portfolio?.name ?? "Portfolio"}</span>
                  <Icon className="caret">unfold_more</Icon>
                </Button>
              )}
            >
              {portfolios.map((p) => (
                <MenuItem
                  key={p.id}
                  selected={p.id === portfolio?.id}
                  single
                  check="end"
                  onSelect={() => switchTo(p.id)}
                  icon={
                    <span className="pfi ms" style={{ "--sw": p.color } as CSSProperties}>
                      {p.icon}
                    </span>
                  }
                  label={p.name}
                  supporting={
                    <>
                      {p.settings.parts?.length ? `${p.settings.parts.length} portfolios` : people(p.people ?? [], user?.name)}
                      {worth[p.id] !== undefined && (worth[p.id] === 0 ? " · nothing in it yet" : ` · ${short(worth[p.id])}`)}
                    </>
                  }
                />
              ))}
              <MenuDivider />
              <MenuItem icon={<Icon>add</Icon>} label="New portfolio" onSelect={() => navigate("/welcome")} />
              {portfolios.filter((p) => !p.settings.parts?.length).length >= 2 && <MenuItem icon={<Icon>join</Icon>} label="New grouped portfolio" onSelect={() => setGrouping(true)} />}
            </Menu>
          </span>
          {!!portfolio?.settings.parts?.length && (
            <Badge className="grp" tone="new" icon="join" title={`A read-only view of ${portfolio.settings.parts.length} portfolios`}>
              <span className="lbl">Grouped</span>
            </Badge>
          )}
          <div className="r">
            <IconButton
              className="admin-btn"
              onClick={() => navigate("/admin")}
              aria-label="Your account and this Ebenezer"
              title="Your account and this Ebenezer"
              icon={<Icon>{user?.isOwner ? "admin_panel_settings" : "person"}</Icon>}
            />
            <IconButton onClick={() => setReporting(true)} aria-label="Report a bug" title="Report a bug" icon={<Icon>bug_report</Icon>} />
            <IconButton onClick={cycleTheme} aria-label={`Theme: ${theme}`} title={`Theme: ${theme}`} icon={<Icon>{THEME_ICON[theme]}</Icon>} />
            <IconButton onClick={signOut} aria-label="Sign out" title="Sign out" icon={<Icon>logout</Icon>} />
          </div>
        </header>
        <main className="view">
          <Outlet />
        </main>
        {reporting && <BugDialog onClose={() => setReporting(false)} />}
        {grouping && <GroupDialog onClose={() => setGrouping(false)} />}
        {keeping && <PrivacyDialog onClose={() => setKeeping(false)} />}
      </div>
    </div>
  );
}
