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

// A data attribute, not a class: React owns the root's className and rewrites it (e.g. when select mode toggles).
const HIDE_ATTR = "data-lv-bars";
const HIDE_STEP = 8; // px of downward movement (past the bars' height) before the bars slide away
const SHOW_STEP = 20; // px of upward movement before they come back, so a resting finger does not toggle them
// The bars stay while something that belongs to them or sits above them is in use: the focused search field, a sheet, a menu or a dialog.
// An opened but unfocused search (empty or with a query) does not hold them.
const HOLD_OPEN = ".lv-msearch :focus, .lv-app.lv-open, .lv-dlg-scrim, [data-lv-modal]";

// On a phone the top bar and the chip row slide away when the page is scrolled down and come back on the way up.
// It toggles one data attribute on the app root, only when the state flips; the slide itself is a transform (see shelf.css).
function useHideBarsOnScroll(barRef: RefObject<HTMLElement | null>, chipsRef: RefObject<HTMLElement | null>, view: ViewId) {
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
      if (next) root.setAttribute(HIDE_ATTR, "off");
      else root.removeAttribute(HIDE_ATTR);
    };
    const held = () => {
      const active = document.activeElement;
      // Only keyboard focus on the bar holds it: a tapped button keeps focus while the page scrolls.
      // The chips row counts too: a keyboard-focused chip must not end up off-screen.
      return (
        Boolean(document.querySelector(HOLD_OPEN)) ||
        (active instanceof HTMLElement && (bar.contains(active) || Boolean(chipsRef.current?.contains(active))) && active.matches(":focus-visible"))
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

    // The focused search field pins the bars. Scrolling the results with a finger is a sign the user is done typing: drop the focus.
    let touchAt = 0;
    let touchY = 0;
    let dragged = false; // a finger actually moved (a tap on a button is not a scroll)
    const onTouch = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest(".lv-msearch")) return; // tapping or dragging in the field itself
      if (e.type === "touchstart") {
        touchY = window.scrollY;
        dragged = false;
      } else if (e.type === "touchmove") dragged = true;
      if (dragged) touchAt = performance.now();
    };
    const dropSearchFocus = (y: number) => {
      const active = document.activeElement;
      if (!phone.matches || !(active instanceof HTMLElement) || !active.matches(".lv-msearch :focus")) return;
      if (!dragged || performance.now() - touchAt > 1500) return; // not from a touch (the keyboard opening moves the page too)
      const barsHeight = bar.offsetHeight + (chipsRef.current?.offsetHeight ?? 0);
      if (y > barsHeight && y - touchY >= HIDE_STEP) active.blur();
    };

    const onFrame = () => {
      frame = 0;
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      dropSearchFocus(y);
      if (settle()) return;
      if (y < 0 || y > max) return; // rubber-band overscroll on iOS: not a deliberate scroll
      const barsHeight = bar.offsetHeight + (chipsRef.current?.offsetHeight ?? 0);
      if (y < barsHeight) {
        set(false);
        anchor = y;
      } else if (y > anchor) {
        if (hidden) anchor = y;
        else if (y - anchor >= HIDE_STEP) {
          set(true);
          anchor = y;
        }
      } else if (y < anchor) {
        if (!hidden) anchor = y;
        else if (anchor - y >= SHOW_STEP) {
          set(false);
          anchor = y;
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    // onFrame settles first, so a scroll that arrives in the same frame as a change is not lost.
    const onChange = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    // A breakpoint change or rotation moves the page without the user scrolling: start over, bars shown.
    let width = window.innerWidth;
    let reset = 0;
    const onReset = () => {
      if (reset) return;
      reset = requestAnimationFrame(() => {
        reset = 0;
        set(false);
        anchor = window.scrollY;
      });
    };
    const onResize = () => {
      if (window.innerWidth === width) return; // the browser's own address bar changing height is not a resize of the layout
      width = window.innerWidth;
      onReset();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onChange);
    document.addEventListener("touchstart", onTouch, { passive: true });
    document.addEventListener("touchmove", onTouch, { passive: true });
    document.addEventListener("touchend", onTouch, { passive: true });
    phone.addEventListener("change", onChange);
    phone.addEventListener("change", onReset);
    window.addEventListener("resize", onResize);
    // A sheet, menu or dialog opening (or the search field appearing) brings the bars back at once.
    const observer = new MutationObserver(onChange);
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("focusin", onChange);
      document.removeEventListener("touchstart", onTouch);
      document.removeEventListener("touchmove", onTouch);
      document.removeEventListener("touchend", onTouch);
      phone.removeEventListener("change", onChange);
      phone.removeEventListener("change", onReset);
      window.removeEventListener("resize", onResize);
      if (reset) cancelAnimationFrame(reset);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      root.removeAttribute(HIDE_ATTR);
    };
  }, [barRef, chipsRef, view]); // a new view starts with the bars shown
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
  useHideBarsOnScroll(barRef, chipsRef, view);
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
        <button type="button" className={search ? "lv-ib lv-on" : "lv-ib"} aria-label="Search" aria-pressed={searchOpen || !!search} onClick={() => {
            onToggleSearch();
            if (search) window.scrollTo({ top: 0 }); // a query is active: bring its field into view
          }}>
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
