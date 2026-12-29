import { Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface OrderItem {
  key: string;
  icon: string;
  title: string;
  detail: string;
}

/** Rows put in order by dragging the handle, or with the arrow keys while it is focused. */
export function OrderList({ label, items, onOrder, onRemove }: { label: string; items: OrderItem[]; onOrder: (keys: string[]) => void; onRemove: (key: string) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const focus = useRef<string | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; y: number; dy: number; step: number } | null>(null);
  const [said, setSaid] = useState("");

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || to === from) return;
    const keys = items.map((x) => x.key);
    keys.splice(to, 0, ...keys.splice(from, 1));
    setSaid(`${items[from].title}, ${to + 1} of ${items.length}`);
    onOrder(keys);
  };

  // Moving a row in the page drops its focus, so the handle takes it back.
  useLayoutEffect(() => {
    if (!focus.current) return;
    list.current?.querySelector<HTMLElement>(`[data-key="${focus.current}"] .ord-h`)?.focus();
    focus.current = null;
  }, [items]);

  const down = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    if (e.button !== 0) return;
    const rows = list.current!.children;
    const step = rows.length > 1 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top : 1;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, y: e.clientY, dy: 0, step });
  };
  const slide = (e: PointerEvent) => {
    if (!drag) return;
    const dy = Math.min((items.length - 1 - drag.from) * drag.step, Math.max(-drag.from * drag.step, e.clientY - drag.y));
    setDrag({ ...drag, dy, to: drag.from + Math.round(dy / drag.step) });
  };
  const drop = () => {
    if (drag) move(drag.from, drag.to);
    setDrag(null);
  };
  const keys = (e: KeyboardEvent, i: number) => {
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!by) return;
    e.preventDefault();
    if (items[i + by]) focus.current = items[i].key;
    move(i, i + by);
  };
  const shift = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.step;
    if (i < drag.from && i >= drag.to) return drag.step;
    return 0;
  };

  return (
    <>
      <ul className={`ord${drag ? " dragging" : ""}`} aria-label={label} ref={list}>
        {items.map((x, i) => (
          <li key={x.key} data-key={x.key} className={drag?.from === i ? "held" : undefined} style={drag ? { transform: `translateY(${shift(i)}px)` } : undefined}>
            <button
              type="button"
              className="ord-h"
              aria-label={`Move ${x.title}, ${i + 1} of ${items.length}. Use the up and down arrow keys.`}
              onPointerDown={(e) => down(e, i)}
              onPointerMove={slide}
              onPointerUp={drop}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => keys(e, i)}
            >
              <span className="ms" aria-hidden="true">
                drag_indicator
              </span>
            </button>
            <span className="ms ord-i" aria-hidden="true">
              {x.icon}
            </span>
            <span className="ord-t">
              <b>{x.title}</b>
              <span>{x.detail}</span>
            </span>
            <IconButton aria-label={`Leave out ${x.title}`} title="Leave out" onClick={() => onRemove(x.key)} icon={<Icon>close</Icon>} />
          </li>
        ))}
      </ul>
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
    </>
  );
}
