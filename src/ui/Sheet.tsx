import { createContext, type ReactNode, use, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "./cx";
import { KeyboardDownIcon } from "./icons";
import { useKeyboardArea } from "./useKeyboardArea";

const ActionsSlot = createContext<HTMLElement | null>(null);

function hideKeyboard() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/**
 * Bottom sheet over a dimmed backdrop. Tap outside or press Escape to close. While the on-screen
 * keyboard is open the sheet fits above it, and a tap outside only hides the keyboard, so typed
 * values are not lost.
 */
export function Sheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const keyboard = useKeyboardArea(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // The sheet got shorter: keep the field being edited in view.
  const height = keyboard?.height;
  useEffect(() => {
    const box = scroller.current;
    const field = document.activeElement;
    if (height === undefined || !box || !field || !box.contains(field)) return;
    const b = box.getBoundingClientRect();
    const f = field.getBoundingClientRect();
    if (f.bottom > b.bottom - 8) box.scrollTop += f.bottom - b.bottom + 8;
    else if (f.top < b.top) box.scrollTop -= b.top - f.top;
  }, [height]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end"
      style={keyboard ? { top: keyboard.top, height: keyboard.height, bottom: "auto" } : undefined}
    >
      <button
        type="button"
        aria-label={keyboard ? "Hide keyboard" : "Close"}
        className="absolute inset-0 touch-none bg-black/40"
        onClick={keyboard ? hideKeyboard : onClose}
      />
      <div
        className={cx(
          "relative flex flex-col rounded-t-md border-t border-line bg-paper",
          keyboard ? "max-h-[calc(100%-2rem)]" : "max-h-[85dvh]",
        )}
      >
        <div
          ref={scroller}
          className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-4 pt-4"
        >
          <ActionsSlot value={slot}>{children}</ActionsSlot>
        </div>
        <div className={cx("shrink-0 touch-none", !keyboard && "pb-safe")}>
          <div className="flex items-center gap-2 border-t border-line px-4 py-2 not-has-[button]:hidden">
            <div ref={setSlot} className="min-w-0 flex-1" />
            {keyboard && (
              <button
                type="button"
                aria-label="Hide keyboard"
                onClick={hideKeyboard}
                className="-mr-2 grid size-11 shrink-0 place-items-center text-ink-2 active:opacity-60"
              >
                <KeyboardDownIcon />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The sheet's main action, always visible under its scrolling content (and above the keyboard). */
export function SheetActions({ children }: { children: ReactNode }) {
  const slot = use(ActionsSlot);
  return slot && createPortal(children, slot);
}
