"use client";

import { useEffect, useRef, type RefObject } from "react";
import { ListTree, Menu, Search } from "lucide-react";
import { categoryTree } from "@/lib/categories";
import type { ViewId } from "@/lib/categories";
import { Brand } from "./Sidebar";
import { SearchBar } from "./SearchBar";
import { categoryLabel, categoryVars, UNCATEGORIZED_COLOR } from "./categoryStyle";
import type { Category } from "./types";

type Props = {
  view: ViewId;
  categories: Category[];
  totalLinks: number;
  counts: Map<string | null, number>;
  search: string;
  searchOpen: boolean;
  onSearch: (value: string) => void;
  onToggleSearch: () => void;
  onSelect: (view: ViewId) => void;
  onAllCategories: () => void;
  onMenu: () => void;
};

// Width of the sticky list button's wrapper (16 + 44 + 8): the active chip lands right after it.
const LIST_BUTTON_SPACE = 68;

const HIDE_CLASS = "lv-bars-off";
const SCROLL_STEP = 8; // px of deliberate movement before the bars change
// The bars stay while something that belongs to them or sits above them is in use: the search field, a sheet, a menu or a dialog.
const HOLD_OPEN = ".lv-msearch, .lv-app.lv-open, .lv-dlg-scrim, [data-lv-modal]";

// On a phone the top bar and the chip row slide away when the page is scrolled down and come back on the way up.
// It toggles one class on the app root, only when the state flips; the slide itself is a transform (see shelf.css).
function useHideBarsOnScroll(barRef: RefObject<HTMLElement | null>, chipsRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const bar = barRef.current;
    const root = bar?.closest<HTMLElement>(".lv-app");
    if (!bar || !root) return;
    const phone = window.matchMedia("(max-width: 860px)");
    let hidden = false;
    let anchor = window.scrollY;
    let frame = 0;

    const set = (next: boolean) => {
      if (next === hidden) return;
      hidden = next;
      root.classList.toggle(HIDE_CLASS, next);
    };
    const held = () => {
      const active = document.activeElement;
      return (
        Boolean(document.querySelector(HOLD_OPEN)) || (active instanceof HTMLElement && active !== document.body && bar.contains(active))
      );
    };
    const settle = () => {
      if (!phone.matches || held()) {
        set(false);
        anchor = window.scrollY;
        return true;
      }
      return false;
    };

    const onFrame = () => {
      frame = 0;
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (y < 0 || y > max) return; // rubber-band overscroll on iOS: not a deliberate scroll
      if (settle()) return;
      const barsHeight = bar.offsetHeight + (chipsRef.current?.offsetHeight ?? 0);
      if (y < barsHeight) {
        set(false);
        anchor = y;
      } else if (y > anchor) {
        if (hidden) anchor = y;
        else if (y - anchor >= SCROLL_STEP) {
          set(true);
          anchor = y;
        }
      } else if (y < anchor) {
        if (!hidden) anchor = y;
        else if (anchor - y >= SCROLL_STEP) {
          set(false);
          anchor = y;
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    const onChange = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; settle(); });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onChange);
    phone.addEventListener("change", onChange);
    // A sheet, menu or dialog opening (or the search field appearing) brings the bars back at once.
    const observer = new MutationObserver(onChange);
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("focusin", onChange);
      phone.removeEventListener("change", onChange);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      root.classList.remove(HIDE_CLASS);
    };
  }, [barRef, chipsRef]);
}

// Phones: the top bar, the search field, and the sideways row of category chips that stays on top while scrolling.
export function MobileChrome({
  view,
  categories,
  totalLinks,
  counts,
  search,
  searchOpen,
  onSearch,
  onToggleSearch,
  onSelect,
  onAllCategories,
  onMenu,
}: Props) {
  const chipsRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  useHideBarsOnScroll(barRef, chipsRef);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const chips: { id: ViewId; label: string; color: string; count: number; parent?: string }[] = [
    { id: "all", label: "All", color: "#3f3f46", count: totalLinks },
    { id: "none", label: "Uncategorized", color: UNCATEGORIZED_COLOR, count: counts.get(null) ?? 0 },
    ...categoryTree(categories).map(({ category }) => ({
      id: category.id,
      label: categoryLabel(category),
      color: category.color,
      count: counts.get(category.id) ?? 0,
      parent: category.parentId ? byId.get(category.parentId)?.name : undefined,
    })),
  ];

  // Put the active chip right after the sticky list button; give the row room at its end so even the last chip can get there.
  useEffect(() => {
    const row = chipsRef.current;
    if (!row) return;
    const last = row.querySelector<HTMLElement>(".lv-chip:last-child");
    if (last && row.clientWidth) row.style.paddingRight = `${Math.max(16, row.clientWidth - LIST_BUTTON_SPACE - last.offsetWidth)}px`;
    // Sideways only: scrollIntoView could also move the page when the bars are slid away.
    const active = row.querySelector<HTMLElement>('.lv-chip[aria-current="true"]');
    if (active) row.scrollLeft = Math.max(0, active.offsetLeft - LIST_BUTTON_SPACE);
  }, [view, categories]);

  // The fade beside the list button shows only while chips slide under it.
  useEffect(() => {
    const row = chipsRef.current;
    if (!row) return;
    const update = () => {
      row.classList.toggle("lv-scrolled", row.scrollLeft > 4);
      const edge = row.getBoundingClientRect().left + LIST_BUTTON_SPACE;
      const landed = [...row.querySelectorAll<HTMLElement>(".lv-chip:not(.lv-all-cats)")].some(
        (c) => Math.abs(c.getBoundingClientRect().left - edge) < 3,
      );
      row.classList.toggle("lv-landed", landed);
    };
    row.addEventListener("scroll", update, { passive: true });
    update();
    return () => row.removeEventListener("scroll", update);
  }, [categories]);

  return (
    <>
      <header className="lv-mbar" ref={barRef}>
        <Brand onClick={() => onSelect("all")} />
        <button type="button" className={search ? "lv-ib lv-on" : "lv-ib"} aria-label="Search" aria-pressed={searchOpen || !!search} onClick={onToggleSearch}>
          <Search />
        </button>
        <button type="button" className="lv-ib" aria-label="Menu" onClick={onMenu}>
          <Menu />
        </button>
      </header>
      {(searchOpen || search) && (
        <div className="lv-msearch">
          <SearchBar value={search} onChange={onSearch} autoFocus={searchOpen && !search} label="Search" />
        </div>
      )}
      <div className="lv-chips" ref={chipsRef} aria-label="Categories">
        <span className="lv-all-wrap">
          <button type="button" className="lv-chip lv-all-cats" aria-label="All categories" onClick={onAllCategories}>
            <ListTree />
          </button>
        </span>
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className="lv-chip"
            style={categoryVars(c.color)}
            aria-current={view === c.id}
            onClick={() => onSelect(c.id)}
          >
            <i />
            <span className="lv-cl">
              <span dir="auto">
                {c.parent ? `${c.parent} › ` : ""}
                {c.label}
              </span>
              <small>{c.count}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
