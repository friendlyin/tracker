import { useEffect, useState } from "react";

/** What is left of the screen above the on-screen keyboard, in layout viewport pixels. */
export interface KeyboardArea {
  top: number;
  height: number;
}

/** Browser bars and rounding also shrink the visual viewport a little; a keyboard takes more. */
const MIN_KEYBOARD = 120;

/**
 * The visible area while the on-screen keyboard is open, else null. iOS and Chrome on Android lay the
 * keyboard over the page: fixed elements and `dvh` keep their size and end up behind it. Only the
 * visual viewport shrinks (and moves, when iOS pans to the focused field).
 */
export function useKeyboardArea(active: boolean): KeyboardArea | null {
  const [area, setArea] = useState<KeyboardArea | null>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!active || !view) return;
    const read = () => {
      // Pinch zoom shrinks the visual viewport too.
      const covered = document.documentElement.clientHeight - view.height * view.scale;
      const open = covered > MIN_KEYBOARD && view.scale < 1.05;
      setArea((a) => {
        if (!open) return null;
        const next = { top: Math.max(0, view.offsetTop), height: view.height };
        return a && a.top === next.top && a.height === next.height ? a : next;
      });
    };
    read();
    view.addEventListener("resize", read);
    view.addEventListener("scroll", read);
    return () => {
      view.removeEventListener("resize", read);
      view.removeEventListener("scroll", read);
      setArea(null);
    };
  }, [active]);
  return area;
}
