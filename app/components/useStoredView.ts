"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { ViewId } from "@/lib/categories";

const STORAGE_KEY = "linkvault:ui-state";
const listeners = new Set<() => void>();
// The last choice made in this tab, so the view still changes when storage is unavailable.
let chosen: ViewId | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// The saved view: "all", "none" (Uncategorized) or a category id. The previous version of the
// page saved a list of filtered category ids ("" meaning Uncategorized); a single one is carried over.
function read(): ViewId {
  if (chosen) return chosen;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return "all";
    const parsed = JSON.parse(raw) as { view?: unknown; activeCategoryIds?: unknown };
    if (typeof parsed.view === "string" && parsed.view) return parsed.view;
    if (Array.isArray(parsed.activeCategoryIds) && parsed.activeCategoryIds.length === 1) {
      const id = parsed.activeCategoryIds[0];
      if (typeof id === "string") return id || "none";
    }
  } catch {
    // storage unavailable or unreadable: start on All links
  }
  return "all";
}

// Which part of the library the page shows, remembered between visits.
export function useStoredView(): [ViewId, (view: ViewId) => void] {
  const view = useSyncExternalStore<ViewId>(subscribe, read, () => "all");
  const setView = useCallback((next: ViewId) => {
    chosen = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ view: next }));
    } catch {
      // storage unavailable: the choice lasts until the page is reloaded
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [view, setView];
}
