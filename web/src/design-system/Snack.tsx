import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Action = { label: string; run: () => void };
type Say = (message: string, error?: boolean, action?: Action) => void;

const SnackContext = createContext<Say>(() => {});

// The snackbar is a manual popover so it shows above an open modal dialog, which sits in the top layer.
function Bar({ message, error, action }: { message: string; error: boolean; action?: Action }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    try {
      el?.showPopover();
    } catch {
      // Already showing, or popovers are unsupported; it still renders in place.
    }
    return () => {
      try {
        el?.hidePopover();
      } catch {
        return;
      }
    };
  }, [message]);
  return (
    <div ref={ref} popover="manual" className={`snack${error ? " err" : ""}`} aria-hidden={action ? undefined : "true"}>
      {error && (
        <span className="ms" aria-hidden="true">
          error
        </span>
      )}
      {action ? <span aria-hidden="true">{message}</span> : message}
      {action && (
        <button type="button" className="snack-a" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  );
}

export function SnackProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<{ message: string; error: boolean; action?: Action } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback<Say>((message, error = false, action) => {
    clearTimeout(timer.current);
    // An action is done once, and the snack goes with it.
    setSnack({ message, error, action: action && { label: action.label, run: () => (setSnack(null), action.run()) } });
    timer.current = setTimeout(() => setSnack(null), error || action ? 6000 : 3500);
  }, []);
  return (
    <SnackContext.Provider value={say}>
      {children}
      {snack && <Bar message={snack.message} error={snack.error} action={snack.action} />}
      {/* Live regions announce changes, not arrivals, so these stay mounted and only their text changes. */}
      <p className="sr" role="status">
        {snack && !snack.error ? snack.message : ""}
      </p>
      <p className="sr" role="alert">
        {snack?.error ? snack.message : ""}
      </p>
    </SnackContext.Provider>
  );
}

export const useSnack = () => useContext(SnackContext);
