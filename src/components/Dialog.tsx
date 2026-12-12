import { tr } from "../i18n/index";
import { useEffect, useRef, type ReactNode } from "react";
import { useWorkout } from "../workout/context";
/** Native modal provides focus trapping, inert background, and Escape handling. */
export function Dialog({
  title,
  children,
  onClose,
  wide = false,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  locked?: boolean;
}) {
  const { error, setError } = useWorkout();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`companion-dialog ${wide ? "wide" : ""}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label={tr("Close dialog")}
          disabled={locked}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {error && (
        <div className="form-error" role="alert">
          <p>{tr(error)}</p>
          <button className="text-button" onClick={() => setError("")}>
            {tr("Dismiss error")}
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}
