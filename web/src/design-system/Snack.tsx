import { SnackbarHost, useSnackbar } from "@dimwitlabs/youdimwit";
import { useCallback, useEffect, type ReactNode } from "react";

type Action = { label: string; run: () => void };
type Say = (message: string, error?: boolean, action?: Action) => void;

// shortcut: the kit's snackbar region is not in the top layer, so an open dialog would cover it; this shows it as a popover each time a snackbar arrives. Drop once the kit does.
function AboveDialogs() {
  useEffect(() => {
    const region = document.querySelector<HTMLElement>(".ydw-snackbar-region");
    if (!region?.showPopover) return;
    region.popover = "manual";
    const lift = () => {
      if (region.matches(":popover-open")) region.hidePopover();
      if (region.childElementCount) region.showPopover();
    };
    const seen = new MutationObserver(lift);
    seen.observe(region, { childList: true });
    return () => seen.disconnect();
  }, []);
  return null;
}

export function SnackProvider({ children }: { children: ReactNode }) {
  return (
    <SnackbarHost>
      {children}
      <AboveDialogs />
    </SnackbarHost>
  );
}

// Each message replaces the one on screen; an error or one with an action stays a little longer.
export function useSnack(): Say {
  const show = useSnackbar();
  return useCallback<Say>(
    (message, error = false, action) =>
      show(message, { tone: error ? "error" : undefined, action: action?.label, onAction: action?.run, duration: error || action ? 6000 : 3500, dismissible: false, replace: true }),
    [show],
  );
}
