"use client";

import { useEffect, useRef } from "react";

// One global stack across all modals on the page. We push a single synthetic
// history entry whenever at least one modal is open; back pops the entry and
// closes the topmost modal. When a modal opens on top of another (e.g. Edit
// from the long-press action menu, or AddCategoryModal stacked on the save
// modal), we reuse the existing synthetic entry instead of pushing another —
// otherwise the old modal's cleanup-back() would close the brand-new one.

type ModalEntry = {
  id: number;
  close: () => void;
  closedByPop: { current: boolean };
};

const stack: ModalEntry[] = [];
let synthInPlace = false;
let listenerInstalled = false;
let nextId = 1;

function installListener() {
  if (listenerInstalled || typeof window === "undefined") return;
  listenerInstalled = true;
  window.addEventListener("popstate", (e) => {
    // Landed on a modal entry (e.g. back from a page that was opened on top of one): keep it, pop nothing.
    if ((e.state as { lvModal?: unknown } | null)?.lvModal !== undefined) {
      synthInPlace = stack.length > 0;
      return;
    }
    synthInPlace = false;
    const top = stack.pop();
    if (!top) return;
    top.closedByPop.current = true;
    top.close();
    // If more modals are still mounted, restore the synthetic entry so the
    // next back press closes the next-topmost one.
    if (stack.length > 0) {
      try {
        window.history.pushState({ lvModal: "shared" }, "");
        synthInPlace = true;
      } catch {
        // ignore
      }
    }
  });
}

export function useModalBackButton(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    installListener();

    const id = nextId++;
    const closedByPop = { current: false };
    const entry: ModalEntry = {
      id,
      close: () => onCloseRef.current(),
      closedByPop,
    };
    stack.push(entry);

    // A reload keeps the history entry (and its state): reuse it instead of stacking another.
    const current = window.history.state as { lvModal?: unknown } | null;
    if (current && current.lvModal !== undefined) synthInPlace = true;

    if (!synthInPlace) {
      try {
        window.history.pushState({ lvModal: id }, "");
        synthInPlace = true;
      } catch {
        // ignore
      }
    }

    return () => {
      const idx = stack.findIndex((m) => m.id === id);
      if (idx >= 0) stack.splice(idx, 1);

      if (closedByPop.current) return;

      // Defer to the next microtask so a sibling modal mounting in the same
      // render commit (the "transition" case) can claim the synthetic entry
      // before we try to pop it.
      queueMicrotask(() => {
        if (stack.length === 0 && synthInPlace) {
          synthInPlace = false;
          // Only undo our own entry: when the page is leaving (a link inside a modal was followed)
          // the current entry is the new page's, and going back would undo the navigation.
          const state = window.history.state as { lvModal?: unknown } | null;
          if (!state || !("lvModal" in state)) return;
          try {
            window.history.back();
          } catch {
            // ignore
          }
        }
      });
    };
    // onClose is captured via ref so its identity doesn't re-trigger.
  }, [open]);
}
