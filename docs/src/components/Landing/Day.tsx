import { type CSSProperties, useEffect, useRef } from "react";

import { Snaps } from ".";

import "../../css/day.css";

const STEPS = [
  "See where you stand",
  "Look back with the Past",
  "Look ahead with the Future",
  "See where it sits",
  "Sort signal from humbug",
  "Ask me anything",
  "Say what you spent",
  "Catch your habits",
  "Mind your cards",
  "Fix what went in wrong",
];
const TABS = [
  ["today", "Today"],
  ["portfolio", "Portfolio"],
  ["expenses", "Expenses"],
  ["news", "News"],
  ["ask", "Ask Me"],
  ["data", "Data"],
];

// The notes on each screen are placed in pixels for a stage this wide, so a smaller window scales the whole frame instead of reflowing it.
const STAGE_WIDTH = 932;
const FRAME_HEIGHT = 680;
const STICKY_PADDING = 48;
const RAIL_AND_GAP = 248;

function walk(act: HTMLElement) {
  const steps = act.querySelector<HTMLElement>(".steps")!;
  const now = act.querySelector<HTMLElement>(".now")!;
  const frame = act.querySelector<HTMLElement>(".frame")!;
  const screens = Array.from(act.querySelectorAll<HTMLElement>(".screen"));
  const tabs = Array.from(act.querySelectorAll<HTMLElement>(".tbs span"));
  // Must stay just past day.css's 62em breakpoint: under it the frame reflows and is never scaled.
  const wide = matchMedia("(min-width: 62.01em)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let timers: ReturnType<typeof setInterval>[] = [];
  let shown = -1;

  const top = () => act.getBoundingClientRect().top + scrollY;
  const span = () => act.offsetHeight - innerHeight;

  function typeInto(el: HTMLElement, screen: HTMLElement) {
    const text = el.dataset.text ?? "";
    if (calm) {
      el.textContent = text;
      return screen.classList.add("typed-done");
    }
    let n = 0;
    el.textContent = "";
    const t = setInterval(() => {
      el.textContent = text.slice(0, ++n);
      if (n >= text.length) {
        clearInterval(t);
        screen.classList.add("typed-done");
      }
    }, 45);
    timers.push(t);
  }

  function countUp(el: HTMLElement) {
    const to = Number(el.dataset.count);
    const from = performance.now();
    const t = setInterval(() => {
      const k = Math.min((performance.now() - from) / 900, 1);
      el.textContent = (to * (1 - (1 - k) ** 3)).toFixed(2);
      if (k === 1) clearInterval(t);
    }, 30);
    timers.push(t);
  }

  function show(i: number) {
    if (i === shown) return;
    shown = i;
    timers.forEach(clearInterval);
    timers = [];
    const s = screens[i];
    for (const o of screens) {
      o.classList.toggle("on", o === s);
      o.classList.remove("typed-done");
    }
    Array.from(steps.children).forEach((b, n) => (n === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
    now.textContent = STEPS[i];
    for (const t of tabs) t.classList.toggle("on", t.dataset.tab === s.dataset.tab);
    s.querySelectorAll<HTMLElement>(".typed").forEach((t) => typeInto(t, s));
    if (!calm) s.querySelectorAll<HTMLElement>("[data-count]").forEach(countUp);
  }

  function pick(e: MouseEvent) {
    const i = Array.from(steps.children).indexOf((e.target as HTMLElement).closest("button")!);
    if (i < 0) return;
    scrollTo({ top: top() + (span() * (i + 0.2)) / screens.length });
  }

  function onScroll() {
    const at = Math.min(Math.max((scrollY - top()) / span(), 0), 0.9999);
    show(Math.floor(at * screens.length));
  }

  function fit() {
    if (!wide.matches) {
      frame.style.removeProperty("zoom");
      return onScroll();
    }
    const box = frame.parentElement!;
    frame.style.setProperty("zoom", String(Math.min(1, (box.clientHeight - STICKY_PADDING) / FRAME_HEIGHT, (box.clientWidth - RAIL_AND_GAP) / STAGE_WIDTH)));
    onScroll();
  }

  steps.addEventListener("click", pick);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", fit);
  shown = -1;
  show(0);
  fit();
  return () => {
    steps.removeEventListener("click", pick);
    removeEventListener("scroll", onScroll);
    removeEventListener("resize", fit);
    timers.forEach(clearInterval);
  };
}

export default function Day() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => walk(root.current!), []);
  return (
    <section className="day" id="day" ref={root} aria-label="A day with me" style={{ "--n": STEPS.length } as CSSProperties}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <symbol id="ghost" viewBox="0 0 24 24">
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M12 3a7 7 0 0 0-7 7v11l2.3-2 2.4 2 2.3-2 2.3 2 2.4-2L19 21V10a7 7 0 0 0-7-7zM9.5 9.3a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6zm5 0a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"
          />
        </symbol>
      </svg>
      <Snaps stages={STEPS.length} />
      <div className="sticky">
        <div className="rail">
          <h2 className="kick">A Day With Me</h2>
          <p className="now" aria-hidden="true">
            {STEPS[0]}
          </p>
          <div className="steps">
            {STEPS.map((name, i) => (
              <button key={name} type="button" aria-current={i === 0 ? "step" : undefined}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="frame">
          <div className="top" aria-hidden="true">
            <span className="mark">E</span>
            <b>Ebenezer</b>
            <span className="tbs">
              {TABS.map(([id, name]) => (
                <span key={id} data-tab={id} className={id === "today" ? "on" : undefined}>
                  {name}
                </span>
              ))}
            </span>
            <span className="ms eye">visibility</span>
            <span className="who">AK</span>
          </div>
          <div className="stage">
          <div className="screen on" data-tab="today">
            <div className="draw" aria-hidden="true">
            <div className="rw"><h4>Today</h4><div className="seg"><span><svg><use href="#ghost" /></svg>Past</span><span className="on"><svg><use href="#ghost" /></svg>Present</span><span><svg><use href="#ghost" /></svg>Future</span></div></div>
            <div className="g g-hero">
              <div className="hero-c">
                <small>Net worth</small>
                <strong className="big">₹<span data-count="48.64">48.64</span>L</strong>
                <span className="delta"><i className="ms">north_east</i>+₹11.32L above the ₹40.54L you put in</span>
                <div className="alloc"><i style={{ flex: "46", background: "#1b6b4f" }}></i><i style={{ flex: "30", background: "#b07cc6" }}></i><i style={{ flex: "19", background: "#c98a2b" }}></i><i style={{ flex: "3", background: "#1d9bb8" }}></i><i style={{ flex: "2", background: "#a84a5c" }}></i></div>
                <div className="legend"><span><i style={{ background: "#1b6b4f" }}></i>Stocks <b>46%</b></span><span><i style={{ background: "#b07cc6" }}></i>Mutual Funds <b>30%</b></span><span><i style={{ background: "#c98a2b" }}></i>Bullion <b>19%</b></span><span><i style={{ background: "#1d9bb8" }}></i>Savings <b>3%</b></span><span><i style={{ background: "#a84a5c" }}></i>Deposits <b>2%</b></span></div>
              </div>
              <div className="note-c">
                <div className="by"><span className="mark">E</span><span><b>Ebenezer’s note</b><small>Prices from 11 Dec</small></span></div>
                <b className="say">Your funds and gold are carrying the house. Your stocks, the biggest part of it, are not.</b>
                <p><i className="ms">trending_down</i>Stocks earn +6.2% a year against +13.5% in the Nifty 50.</p>
                <p><i className="ms">diamond</i>Gold is +33% above what you paid.</p>
                <p><i className="ms">credit_card</i>Your Reserve bill of ₹21,880 is due on 15 Dec.</p>
              </div>
            </div>
            <div className="g g4 stats">
              <div><small>Wealth XIRR</small><b className="up">+9.4%</b><small>a year, every rupee counted</small></div>
              <div><small>Same money in Nifty 50</small><b className="up">+13.8%</b><small>a year, on the same days</small></div>
              <div><small>After 5.5% inflation</small><b className="up">+3.7%</b><small>a year, in today’s rupees</small></div>
              <div><small>You owe</small><b>₹3.21L</b><small>against ₹51.86L owned</small></div>
            </div>
            <div className="g g-hero row3"><div className="xirr"><div className="rw"><h4>XIRR Over The Years</h4><small>You, solid · Nifty 50, dashed</small></div><svg viewBox="0 0 500 90" preserveAspectRatio="none"><path className="dash" d="M0 30 L100 84 L200 12 L300 34 L400 40 L500 42" /><path className="line draw" d="M0 14 L100 80 L200 44 L300 52 L400 60 L500 64" /></svg></div><div className="cardc mini-news"><div className="rw"><h4>News</h4><small>All news →</small></div><p><b>Neel Textiles wins export order worth a fifth of last year’s revenue</b><small>NEELTEX · An order this size moves the year’s earnings.</small></p><p><b>Suvidha Pharma gets regulator’s nod for its Baddi plant</b><small>SUVIDHA · The plant can now sell what it makes.</small></p></div></div>
            </div>
            <div className="pin" style={{ left: "340px", top: "92px" }}><b>One Number, Then Why</b>What you own less what you owe, against every rupee you put in.</div>
            <div className="pin" style={{ left: "300px", bottom: "40px" }}><b>The Honest Comparison</b>Your return next to the same money in the index on the same days. I do not round in your favour.</div>
          </div>
          <div className="screen" data-tab="today">
            <div className="draw" aria-hidden="true">
            <div className="rw"><h4>Today</h4><div className="seg"><span className="on"><svg><use href="#ghost" /></svg>Past</span><span><svg><use href="#ghost" /></svg>Present</span><span><svg><use href="#ghost" /></svg>Future</span></div></div>
            <div className="g g-hero">
              <div className="hero-c tall">
                <small>Net worth</small>
                <strong className="big">₹48.64L</strong>
                <span className="delta"><i className="ms">north_east</i>+₹11.32L above the ₹40.54L you put in</span>
                <div className="panel past">
                  <div className="yax"><span>₹60L</span><span>₹40L</span><span>₹20L</span><span>₹0</span></div>
                  <svg viewBox="0 0 600 150" preserveAspectRatio="none"><path className="area" d="M0 62 L40 58 L80 61 L120 55 L160 48 L200 60 L240 70 L280 76 L320 66 L360 54 L400 50 L440 52 L480 58 L520 46 L560 40 L600 44 L600 150 L0 150Z" /><path className="line" d="M0 62 L40 58 L80 61 L120 55 L160 48 L200 60 L240 70 L280 76 L320 66 L360 54 L400 50 L440 52 L480 58 L520 46 L560 40 L600 44" /><path className="dash" d="M0 78 L600 74" /></svg>
                  <div className="xax"><span>Jun</span><span>Jul</span><span>Aug</span><span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span></div>
                </div>
              </div>
              <div className="note-c">
                <div className="by"><span className="mark">E</span><span><b>Ebenezer’s note</b><small>Prices from 11 Dec</small></span></div>
                <b className="say">Your funds and gold are carrying the house. Your stocks, the biggest part of it, are not.</b>
                <p><i className="ms">trending_down</i>Stocks earn +6.2% a year against +13.5% in the Nifty 50.</p>
                <p><i className="ms">diamond</i>Gold is +33% above what you paid.</p>
                <p><i className="ms">credit_card</i>Your Reserve bill of ₹21,880 is due on 15 Dec.</p>
              </div>
            </div>
            <div className="g g4 stats">
              <div><small>Wealth XIRR</small><b className="up">+9.4%</b><small>a year, every rupee counted</small></div>
              <div><small>Same money in Nifty 50</small><b className="up">+13.8%</b><small>a year, on the same days</small></div>
              <div><small>After 5.5% inflation</small><b className="up">+3.7%</b><small>a year, in today’s rupees</small></div>
              <div><small>You owe</small><b>₹3.21L</b><small>against ₹51.86L owned</small></div>
            </div>
            </div>
            <div className="pin" style={{ left: "316px", top: "84px" }}><b>The Ghost Of Money Past</b>Your worth on every day you have held it, so you can see what the bad months actually did.</div>
            <div className="pin" style={{ left: "110px", top: "330px" }}><b>Dashed Is What You Put In</b>The gap between the two lines is all the market ever gave you.</div>
          </div>
          <div className="screen" data-tab="today">
            <div className="draw" aria-hidden="true">
            <div className="rw"><h4>Today</h4><div className="seg"><span><svg><use href="#ghost" /></svg>Past</span><span><svg><use href="#ghost" /></svg>Present</span><span className="on"><svg><use href="#ghost" /></svg>Future</span></div></div>
            <div className="g g-hero">
              <div className="hero-c tall">
                <small>Net worth</small>
                <strong className="big">₹48.64L</strong>
                <span className="delta"><i className="ms">north_east</i>+₹11.32L above the ₹40.54L you put in</span>
                <div className="fut">
                  <div className="ft" style={{ "--w": "97%", "--c": "#1b6b4f" } as CSSProperties}><i></i><span style={{ left: "26%" }}>₹76.13L <small>in 5y</small></span><span style={{ left: "50%" }}>₹1.19Cr <small>in 10y</small></span><span className="end" style={{ left: "97%" }}>₹2.92Cr <small>in 20y</small></span></div>
                  <div className="ft" style={{ "--w": "59%", "--c": "#3d5a6c" } as CSSProperties}><i></i><span style={{ left: "16%" }}>₹63.58L <small>in 5y</small></span><span className="up" style={{ left: "30%" }}>₹83.10L <small>in 10y</small></span><span style={{ left: "58%" }}>₹1.42Cr <small>in 20y</small></span></div>
                  <div className="ft" style={{ "--w": "40%", "--c": "#c8761f" } as CSSProperties}><i></i><span style={{ left: "11%" }}>₹58.25L <small>in 5y</small></span><span className="up" style={{ left: "21%" }}>₹69.75L <small>in 10y</small></span><span style={{ left: "40%" }}>₹99.99L <small>in 20y</small></span></div>
                  <em>Today ₹48.64L</em>
                </div>
                <div className="legend"><span><i style={{ background: "#1b6b4f" }}></i>At your +9.4%</span><span><i style={{ background: "#3d5a6c" }}></i>At 5.5%, just keeping up</span><span><i style={{ background: "#c8761f" }}></i>What that buys, in today’s money</span></div>
              </div>
              <div className="note-c">
                <div className="by"><span className="mark">E</span><span><b>Ebenezer’s note</b><small>Prices from 11 Dec</small></span></div>
                <b className="say">Your funds and gold are carrying the house. Your stocks, the biggest part of it, are not.</b>
                <p><i className="ms">trending_down</i>Stocks earn +6.2% a year against +13.5% in the Nifty 50.</p>
                <p><i className="ms">diamond</i>Gold is +33% above what you paid.</p>
                <p><i className="ms">credit_card</i>Your Reserve bill of ₹21,880 is due on 15 Dec.</p>
              </div>
            </div>
            <div className="g g4 stats">
              <div><small>Wealth XIRR</small><b className="up">+9.4%</b><small>a year, every rupee counted</small></div>
              <div><small>Same money in Nifty 50</small><b className="up">+13.8%</b><small>a year, on the same days</small></div>
              <div><small>After 5.5% inflation</small><b className="up">+3.7%</b><small>a year, in today’s rupees</small></div>
              <div><small>You owe</small><b>₹3.21L</b><small>against ₹51.86L owned</small></div>
            </div>
            </div>
            <div className="pin" style={{ left: "316px", top: "84px" }}><b>If Nothing New Goes In</b>Three roads from today: at your own pace, at inflation’s, and what your pace buys in today’s money.</div>
            <div className="pin" style={{ left: "322px", top: "352px" }}><b>The Sobering Bar</b>The orange one. ₹2.92Cr in twenty years buys what ₹99.99L buys now.</div>
          </div>
          <div className="screen" data-tab="portfolio">
            <div className="draw" aria-hidden="true">
            <div className="cols"><div className="cardc"><div className="rw"><h4>Where The Money Sits</h4><small>6 sections · priced 11 Dec</small></div>
            <div className="tree">
              <div style={{ background: "#b5e2bb", color: "#0d2a14", gridArea: "a" }}><span>Stocks</span><b>46%<small>₹23.82L</small></b></div>
              <div style={{ background: "#9de2e2", color: "#062a2a", gridArea: "b" }}><span>Mutual Funds</span><b>30%<small>₹15.68L</small></b></div>
              <div style={{ background: "#add9fb", color: "#0a2540", gridArea: "c" }}><span>Bullion</span><b>19%<small>₹9.88L</small></b></div>
              <div className="sm" style={{ background: "#d6cbfb", color: "#221a44", gridArea: "d" }}><span>Savings</span><b>3%</b></div>
              <div className="sm" style={{ background: "#f5c1df", color: "#40102c", gridArea: "e" }}><span>Deposits</span><b>2%</b></div>
            </div>
            </div><div className="cardc"><div className="rw"><h4>Against Nifty 50</h4><small>same rupees, same days</small></div>
            <div className="vs">
              <div><span>Stocks<small>+6.2% vs +13.5%</small></span><i><em className="down" style={{ width: "44%" }}></em></i></div>
              <div><span>Mutual Funds<small>+11.8% vs +13.1%</small></span><i><em className="down" style={{ width: "8%" }}></em></i></div>
              <div><span>Bullion<small>+15.8% vs +12.1%</small></span><i><em className="up" style={{ width: "22%" }}></em></i></div>
              <div><span>Deposits<small>+7.1% vs +13.4%</small></span><i><em className="down" style={{ width: "38%" }}></em></i></div>
            </div>
            <small className="foot">Savings and loans have no return to compare.</small></div></div>
            </div>
            <div className="pin" style={{ left: "44px", top: "150px" }}><b>Everything You Own</b>Shares, funds, gold, savings, deposits, bonds, coins and loans, each kept its own way and priced each evening.</div>
            <div className="pin" style={{ right: "40px", bottom: "76px" }}><b>Red Is What It Cost You</b>Each section against the same rupees put into the index on the same days.</div>
          </div>
          <div className="screen" data-tab="news">
            <div className="draw" aria-hidden="true">
            <div className="rw"><h4>News</h4><div className="chips"><span className="on">Unread 9</span><span>Signal 8</span><span>Humbug 6</span></div></div>
            <ul className="news">
              <li><span className="tk">NEELTEX</span><div><b>Neel Textiles wins export order worth a fifth of last year’s revenue</b><small>An order this size moves the year’s earnings, not just the share price.</small></div><time>BSE · 3 h ago</time></li>
              <li className="hum"><span className="tk">KIRAN</span><div><b>Is Kiran Power the next multibagger? Analysts weigh in</b><small>A headline written to be clicked.</small></div><time>2 h ago</time><em className="stamp">Humbug</em></li>
              <li><span className="tk">SUVIDHA</span><div><b>Suvidha Pharma gets regulator’s nod for its Baddi plant</b><small>The plant can now sell what it makes, which it could not last week.</small></div><time>BSE · 7 h ago</time></li>
              <li className="hum"><span className="tk">MADHUR</span><div><b>Five food stocks to watch this week: what the charts say</b><small>Lines on a picture are not news.</small></div><time>9 h ago</time><em className="stamp">Humbug</em></li>
              <li><span className="tk">MADHUR</span><div><b>Madhur Foods to raise biscuit prices by 4% from November</b><small>A price rise on the main line, which helps margins if volumes hold.</small></div><time>2 d ago</time></li>
              <li><span className="tk">PARVAT</span><div><b>Parvat Logistics September volumes up 14% on year</b><small>Real tonnage, up on last year. That is what pays the bills.</small></div><time>1 d ago</time></li>
              <li><span className="tk">KIRAN</span><div><b>Kiran Power completes commissioning of 120 MW solar park</b><small>New capacity running, which earns from this quarter on.</small></div><time>BSE · 3 d ago</time></li>
            </ul>
            </div>
            <div className="pin" style={{ right: "32px", top: "150px" }}><b>Signal Or Humbug</b>Only stories about what you hold, each judged in one line. The rest is stamped and set aside.</div>
            <div className="pin" style={{ right: "32px", top: "400px" }}><b>Filings First</b>Exchange filings come with their PDF. Every story is dated from its own page, so old news cannot pass as new.</div>
          </div>
          <div className="screen" data-tab="ask">
            <div className="draw" aria-hidden="true">
            <div className="askc">
              <p className="me"><span className="typed" data-text="Where am I losing to the index?"></span></p>
              <div className="eb after">
                <b>In your stocks, and mostly in one of them.</b>
                <div className="mini"><span>Suvidha Pharma</span><i><em className="down" style={{ width: "78%" }}></em></i><b className="down">−9.1 pts</b></div>
                <div className="mini"><span>Kiran Power</span><i><em className="down" style={{ width: "34%" }}></em></i><b className="down">−4.0 pts</b></div>
                <div className="mini"><span>Neel Textiles</span><i><em className="up" style={{ width: "26%" }}></em></i><b className="up">+3.1 pts</b></div>
                <small>From 31 dated buys and sells, against the Nifty 50 on the same days.</small>
              </div>
              <div className="sugg"><span><i className="ms">trending_up</i>Is HODL working for me?</span><span><i className="ms">savings</i>How much is sitting idle?</span><span><i className="ms">credit_score</i>What does my debt cost me?</span></div>
              <span className="field">Ask about your money<i className="ms">arrow_upward</i></span>
            </div>
            </div>
            <div className="pin" style={{ right: "40px", top: "96px" }}><b>It Reads Your Ledger</b>The same rows you can see, worked out by me. The model only puts it into words.</div>
            <div className="pin" style={{ right: "40px", bottom: "96px" }}><b>Your Key, Your Choice</b>Any model on OpenRouter, or none at all. Each portfolio decides.</div>
          </div>
          <div className="screen" data-tab="expenses">
            <div className="draw" aria-hidden="true">
            <div className="g g-spend">
              <div className="chatc">
                <p className="me"><span className="typed" data-text="524 noodles delivery, everyday card"></span></p>
                <div className="eb after"><b>Noodles delivery · ₹524</b><small>Food delivery · Everyday. The sixth this month.</small></div>
                <div className="eb after late"><b>Pharmacy · ₹640</b><small>Yesterday · missing how you paid</small><div className="chips"><span><i className="ms">credit_card</i>Everyday</span><span><i className="ms">credit_card</i>Harvest</span><span><i className="ms">payments</i>Cash</span></div></div>
                <span className="field">A spend, or a question about them<i className="ms">arrow_upward</i></span>
              </div>
              <div className="ledger">
                <div className="rw"><h4>Ledger</h4><b>₹55,046</b></div>
                <small className="when">Today</small>
                <div className="sp new"><i className="ms" style={{ background: "#b07cc6" }}>delivery_dining</i><span>Noodles delivery<small>Food delivery · Everyday</small></span><b>₹524</b></div>
                <div className="sp"><i className="ms" style={{ background: "#a84a5c" }}>shopping_bag</i><span>School shoes<small>Shopping · Reserve</small></span><b>₹3,237</b></div>
                <small className="when">Yesterday</small>
                <div className="sp"><i className="ms" style={{ background: "#1d9bb8" }}>local_pharmacy</i><span>Pharmacy<small>Medical</small></span><b>₹640</b></div>
                <small className="when">Fri, 11 Dec</small>
                <div className="sp"><i className="ms" style={{ background: "#1b6b4f" }}>shopping_cart</i><span>Vegetables<small>Groceries · Cash</small></span><b>₹276</b></div>
                <div className="sp"><i className="ms" style={{ background: "#1b6b4f" }}>directions_car</i><span>Car service<small>Car</small></span><b>₹4,850</b></div>
              </div>
            </div>
            </div>
            <div className="pin" style={{ left: "36px", bottom: "96px" }}><b>Say It Like To A Friend</b>A line is enough. I pick the category and the card, and ask only when I cannot tell.</div>
            <div className="pin" style={{ right: "36px", bottom: "36px" }}><b>Or Bring The Statement</b>Bank and card statements import too. PDFs are read in your browser, never uploaded.</div>
          </div>
          <div className="screen" data-tab="expenses">
            <div className="draw" aria-hidden="true">
            <div className="rw"><h4>Trends</h4><div className="seg small"><span>1M</span><span className="on">3M</span><span>6M</span><span>1Y</span></div></div>
            <div className="cols trends"><div className="qwrap"><div className="quad">
              <div style={{ background: "#d2edfa" }}><small>Occasional big ones<b>₹43,741</b></small></div>
              <div style={{ background: "#c3f3d9" }}><small>Regular big spends<b>₹21,681</b></small></div>
              <div style={{ background: "#fdefd0" }}><small>Odds and ends<b>₹1,225</b></small></div>
              <div style={{ background: "#d8eadf" }}><small>Habits that add up<b>₹8,280</b></small></div>
              <span className="bub" style={{ "--d": "92px", left: "24%", top: "7%", background: "#646a00" } as CSSProperties}><i className="ms">home</i>Rent<small>₹32,000</small></span>
              <span className="bub" style={{ "--d": "40px", left: "4%", top: "12%", background: "#1b6b4f" } as CSSProperties}><i className="ms">directions_car</i></span>
              <span className="bub" style={{ "--d": "30px", left: "5%", top: "24%", background: "#a84a5c" } as CSSProperties}><i className="ms">fitness_center</i></span>
              <span className="bub" style={{ "--d": "30px", left: "15%", top: "21%", background: "#b07cc6" } as CSSProperties}><i className="ms">wifi</i></span>
              <span className="bub" style={{ "--d": "58px", left: "55%", top: "10%", background: "#a84a5c" } as CSSProperties}><i className="ms">shopping_bag</i></span>
              <span className="bub" style={{ "--d": "60px", left: "66%", top: "27%", background: "#1b6b4f" } as CSSProperties}><i className="ms">shopping_cart</i></span>
              <span className="bub" style={{ "--d": "28px", left: "5%", top: "60%", background: "#a84a5c" } as CSSProperties}><i className="ms">local_taxi</i></span>
              <span className="bub" style={{ "--d": "28px", left: "14%", top: "58%", background: "#1d9bb8" } as CSSProperties}><i className="ms">local_pharmacy</i></span>
              <span className="bub" style={{ "--d": "32px", left: "56%", top: "68%", background: "#c98a2b" } as CSSProperties}><i className="ms">restaurant</i></span>
              <span className="bub" style={{ "--d": "44px", left: "76%", top: "64%", background: "#b07cc6" } as CSSProperties}><i className="ms">delivery_dining</i></span>
            </div>
            <div className="axis"><span><b>Rarely</b> less than once a week</span><span><b>Often</b> once a week or more</span></div></div>
            <div className="hero-c sum"><div className="by"><span className="ms">receipt_long</span><b>Everything</b><small>12 categories</small></div><strong className="big">₹74,927</strong><small>34 spends, usually ₹2,204 each, in the four weeks to 13 Dec</small><svg viewBox="0 0 300 60" preserveAspectRatio="none"><path className="area" d="M0 12 L40 10 L80 11 L120 24 L160 24 L200 28 L230 18 L260 52 L290 12 L300 8 L300 60 L0 60Z" /><path className="line" d="M0 12 L40 10 L80 11 L120 24 L160 24 L200 28 L230 18 L260 52 L290 12 L300 8" /></svg><dl><dt>Spends</dt><dd>23 → <b>34</b></dd><dt>Usually</dt><dd>₹2,541 → <b>₹2,204</b></dd><dt>In all</dt><dd>₹58,433 → <b>₹74,927</b></dd></dl><h5>Biggest Spends</h5><dl><dt>Rent for the flat</dt><dd>₹32,000</dd><dt>Monthly groceries</dt><dd>₹7,708</dd><dt>Car service</dt><dd>₹4,850</dd></dl></div></div>
            </div>
            <div className="pin" style={{ left: "32px", top: "232px" }}><b>How Often, How Much</b>Every category placed by how often you pay and how much each time. Rent is big and rare. Lunch is neither.</div>
            <div className="pin" style={{ left: "286px", bottom: "64px" }}><b>Habits That Add Up</b>The bottom right is where the money quietly goes: small, and every week.</div>
          </div>
          <div className="screen" data-tab="expenses">
            <div className="draw" aria-hidden="true">
            <div className="hero-c strip-c"><small>Owed on cards</small><strong className="big">₹80,125</strong><span className="delta"><i className="ms">event</i>₹21,880 due by 15 Dec</span></div>
            <div className="g g3 ccs">
              <div><div className="cc" style={{ background: "linear-gradient(135deg, #2a3154, #55608a)" }}><small>Peepal Bank</small><b>Everyday</b><i className="chip"></i><span className="due">Due 25 Dec</span><em>VISA</em></div><p><b>₹39,599</b> of ₹2,50,000 used</p><i className="use"><em style={{ width: "16%" }}></em></i><small>Last statement ₹38,420, due 25 Dec</small><dl><dt>Left to spend</dt><dd>₹2,10,401</dd><dt>Statement on</dt><dd>5th of the month</dd></dl></div>
              <div><div className="cc" style={{ background: "linear-gradient(135deg, #6d2430, #a8565f)" }}><small>Kestrel Bank</small><b>Harvest</b><i className="chip"></i><span className="due">Statement in 5 days</span><em className="mc"></em></div><p><b>₹11,720</b> of ₹1,20,000 used</p><i className="use"><em style={{ width: "10%" }}></em></i><small>Last statement ₹14,260, paid</small><dl><dt>Left to spend</dt><dd>₹1,08,280</dd><dt>Statement on</dt><dd>18th of the month</dd></dl></div>
              <div><div className="cc" style={{ background: "linear-gradient(135deg, #9a9ca3, #e4e5ea 55%, #a9abb3)", color: "#1c1d22" }}><small>Lotus Bank</small><b>Reserve</b><i className="chip"></i><span className="due">Due 15 Dec, pay in full</span><em>◐</em></div><p><b>₹28,806</b> owed</p><i className="use"><em className="warn" style={{ width: "76%" }}></em></i><small>Last statement ₹21,880, due in full 15 Dec</small><dl><dt>Repayment</dt><dd>In full each month</dd><dt>Statement on</dt><dd>25th of the month</dd></dl></div>
            </div>
            </div>
            <div className="pin" style={{ left: "330px", top: "36px" }}><b>Every Due Date</b>Statements, dues and what each card has spent this cycle. All of it is counted in what you owe.</div>
            <div className="pin" style={{ right: "20px", bottom: "14px" }}><b>I Only Keep Count</b>I never touch your bank. Paying the bill is up to you; mark it paid when you have.</div>
          </div>
          <div className="screen" data-tab="data">
            <div className="draw" aria-hidden="true">
            <div className="selbar"><b>2 selected</b><span>Change</span><span className="quiet">Remove</span></div>
            <div className="strip"><b>42 Rows From tradebook.csv</b><span>Undo import</span></div>
            <ul className="rows">
              <li className="on"><i className="box on"></i><span>9 Dec</span><b>NEELTEX</b><em>Buy</em><span>40</span><span>412.50</span></li>
              <li className="on"><i className="box on"></i><span>9 Dec</span><b>PARVAT</b><em>Buy</em><span>25</span><span>1,180.00</span></li>
              <li><i className="box"></i><span>4 Dec</span><b>MADHUR</b><em className="sell">Sell</em><span>10</span><span>2,945.10</span></li>
              <li><i className="box"></i><span>28 Nov</span><b>KIRAN</b><em>Buy</em><span>120</span><span>86.40</span></li>
              <li><i className="box"></i><span>21 Nov</span><b>SUVIDHA</b><em>Buy</em><span>15</span><span>1,502.75</span></li>
              <li><i className="box"></i><span>14 Nov</span><b>NEELTEX</b><em>Buy</em><span>60</span><span>398.20</span></li>
              <li><i className="box"></i><span>3 Nov</span><b>PARVAT</b><em className="sell">Sell</em><span>12</span><span>1,144.00</span></li>
              <li><i className="box"></i><span>27 Oct</span><b>MADHUR</b><em>Buy</em><span>8</span><span>2,810.55</span></li>
              <li><i className="box"></i><span>20 Oct</span><b>KIRAN</b><em>Buy</em><span>200</span><span>81.90</span></li>
            </ul>
            </div>
            <div className="pin" style={{ left: "330px", top: "132px" }}><b>Undo An Import</b>Open an import to see only its rows, and take them all out in one go.</div>
            <div className="pin" style={{ left: "330px", top: "360px" }}><b>Statements Stay Put</b>PDFs are read in your browser, on your device. Only the rows reach your server.</div>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
}
