import { useSnackbar } from "@dimwitlabs/youdimwit";
import { useCallback } from "react";

export { SnackbarHost as SnackProvider } from "@dimwitlabs/youdimwit";

type Action = { label: string; run: () => void };
type Say = (message: string, error?: boolean, action?: Action) => void;

// Each message replaces the one on screen; an error or one with an action stays a little longer.
export function useSnack(): Say {
  const show = useSnackbar();
  return useCallback<Say>(
    (message, error = false, action) =>
      show(message, { tone: error ? "error" : undefined, action: action?.label, onAction: action?.run, duration: error || action ? 6000 : 3500, dismissible: false, replace: true }),
    [show],
  );
}
