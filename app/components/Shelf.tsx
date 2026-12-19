"use client";

import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { categoryLabel, categoryVars, UNCATEGORIZED_COLOR } from "./categoryStyle";
import { LinkCard, type CardContext } from "./LinkCard";
import type { Category, Link } from "./types";

// A grid of cards. Each card spans five rows of the grid and lines its parts up on them
// (picture, title, domain line, status line, search snippet), so a row of cards is as tall as its tallest part.
export function LinkGrid({ links, cards, empty }: { links: Link[]; cards: CardContext; empty?: string }) {
  return (
    <section className="lv-grid" aria-live="polite">
      {links.length > 0 ? links.map((link) => <LinkCard key={link.id} link={link} {...cards} />) : <div className="lv-empty">{empty}</div>}
    </section>
  );
}

type ShelfProps = {
  /** null: the Uncategorized shelf. */
  category: Category | null;
  /** Name with its parent in front, as on the phone chips. */
  parent: Category | null;
  countText: string;
  links: Link[];
  seeAll: boolean;
  /** Search results are drawn as a grid; the home page as one row of cards. */
  variant: "row" | "grid";
  cards: CardContext;
  onOpenCategory: (id: string) => void;
};

export function Shelf({ category, parent, countText, links, seeAll, variant, cards, onOpenCategory }: ShelfProps) {
  const color = category?.color ?? UNCATEGORIZED_COLOR;
  const id = category?.id ?? "none";
  const rowRef = useRef<HTMLDivElement>(null);
  const cardIds = links.map((l) => l.id).join();

  // On a computer the row shows as many cards as fit; the ones that wrap are clipped, so keyboard focus must skip them.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const fit = () => {
      const cardEls = [...row.querySelectorAll<HTMLElement>(".lv-card")];
      cardEls.forEach((c) => {
        c.inert = false;
      });
      if (window.matchMedia("(max-width: 860px)").matches || !cardEls.length) return;
      const top = cardEls[0].offsetTop;
      cardEls.forEach((c) => {
        if (c.offsetTop > top + 1) c.inert = true;
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [cardIds]);

  return (
    <section className="lv-shelf" style={categoryVars(color)}>
      <div className="lv-shelf-head">
        <button type="button" className="lv-tag" dir="auto" onClick={() => onOpenCategory(id)}>
          {parent && `${parent.name} › `}
          {category ? categoryLabel(category) : "Uncategorized"}
        </button>
        <span className="lv-n">{countText}</span>
        {seeAll && (
          <button type="button" className="lv-open" onClick={() => onOpenCategory(id)}>
            See all
            <ChevronRight />
          </button>
        )}
      </div>
      {variant === "row" ? (
        <div className="lv-shelf-row" ref={rowRef}>
          {links.map((link) => (
            <LinkCard key={link.id} link={link} {...cards} />
          ))}
        </div>
      ) : (
        <LinkGrid links={links} cards={cards} />
      )}
    </section>
  );
}
