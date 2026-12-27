import { type RefObject, useEffect, useRef, useState } from "react";

// Must match the media query on .hold in landing.css; outside it the section is ordinary and nothing is pinned.
const ROOMY = "(min-width: 62.01em) and (min-height: 640px)";

// Starts at the last stage, which is what a page without script shows.
export function usePinned(stages: number): [RefObject<HTMLElement | null>, number, (i: number) => void] {
  const ref = useRef<HTMLElement>(null);
  const [stage, setStage] = useState(stages - 1);
  const go = useRef<(i: number) => void>(setStage);

  useEffect(() => {
    const el = ref.current!;
    const roomy = matchMedia(ROOMY);
    const bar = () => document.querySelector(".navbar")?.clientHeight ?? 0;
    const start = () => el.getBoundingClientRect().top + scrollY - bar();
    const span = () => el.offsetHeight - (innerHeight - bar());
    const onScroll = () => {
      if (!roomy.matches) return;
      const at = Math.min(Math.max((scrollY - start()) / span(), 0), 0.9999);
      setStage(Math.floor(at * stages));
    };
    // The 0.2 is where each stage stops, and must match the .snap rules in landing.css and day.css and the one in Day.tsx.
    go.current = (i) => (roomy.matches ? scrollTo({ top: start() + (span() * (i + 0.2)) / stages }) : setStage(i));
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    onScroll();
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, [stages]);

  return [ref, stage, (i) => go.current(i)];
}
