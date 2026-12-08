const TAIL = 8;

// Long names are cut in the middle, the way macOS does, so both the start and the end stay readable.
export function Middle({ text }: { text: string }) {
  const cut = Math.max(0, text.length - TAIL);
  return (
    <span
      className="mid"
      // The full name is offered only when it was cut, so a name shown whole never gets a tooltip of itself.
      onMouseEnter={(e) => {
        const start = e.currentTarget.firstElementChild as HTMLElement;
        e.currentTarget.title = start.scrollWidth > start.clientWidth ? text : "";
      }}
    >
      <span>{text.slice(0, cut)}</span>
      <span>{text.slice(cut)}</span>
    </span>
  );
}
