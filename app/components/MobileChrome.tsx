"use client";

import { useEffect, useRef } from "react";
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
    row.querySelector('.lv-chip[aria-current="true"]')?.scrollIntoView({ inline: "start", block: "nearest" });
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
      <header className="lv-mbar">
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
