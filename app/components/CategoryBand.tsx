"use client";

import type { CSSProperties, ReactNode } from "react";
import { Download, Ellipsis } from "lucide-react";
import { DirectAddLinkBar } from "./DirectAddLinkBar";
import { categoryLabel } from "./categoryStyle";
import type { Category, Link } from "./types";

type Props = {
  title: string;
  /** The open category, for its swatch; null on All links, Uncategorized and Search. */
  category: Category | null;
  color: string;
  sub: ReactNode;
  kids: { category: Category; count: number }[];
  /** A query is active: the band reads "Search" and the Save field is hidden. */
  qmode: boolean;
  exportHref: string | null;
  selecting: boolean;
  onToggleSelect: () => void;
  onOpenCategory: (id: string) => void;
  onCategoryActions: (() => void) | null;
  onSaveLink: (url: string) => Promise<Link>;
};

// The coloured band at the top of the page: the signature of the design. A tint of the category colour with a 4px line across the top.
export function CategoryBand({
  title,
  category,
  color,
  sub,
  kids,
  qmode,
  exportHref,
  selecting,
  onToggleSelect,
  onOpenCategory,
  onCategoryActions,
  onSaveLink,
}: Props) {
  return (
    <section className={exportHref || onCategoryActions ? "lv-band" : "lv-band lv-noexp"} style={{ "--c": color } as CSSProperties}>
      <div className={qmode ? "lv-band-in lv-qmode" : "lv-band-in"}>
        <div>
          <h1>
            {category && <span className="lv-swatch" />}
            <span dir="auto">{title}</span>
          </h1>
          <p className="lv-sub">{sub}</p>
        </div>
        <div className="lv-band-tools">
          <button type="button" className="lv-ghost lv-selbtn" aria-pressed={selecting} onClick={onToggleSelect}>
            {selecting ? "Cancel" : "Select"}
          </button>
          {exportHref && (
            <a
              className="lv-ghost"
              href={exportHref}
              download
              aria-label="Download transcripts"
              title="Download every transcript in this category as one text file"
            >
              <Download />
              <span>Download transcripts</span>
            </a>
          )}
          {onCategoryActions && (
            <button type="button" className="lv-ghost lv-icon" aria-label="Category actions" title="Category actions" onClick={onCategoryActions}>
              <Ellipsis />
            </button>
          )}
        </div>
        {!qmode && kids.length > 0 && (
          <div className="lv-kids" aria-label="Subcategories">
            {kids.map(({ category: kid, count }) => (
              <button key={kid.id} type="button" className="lv-kid" style={{ "--c": kid.color } as CSSProperties} onClick={() => onOpenCategory(kid.id)}>
                <i />
                <span className="lv-cl">
                  <span dir="auto">{categoryLabel(kid)}</span>
                  <small>{count}</small>
                </span>
              </button>
            ))}
          </div>
        )}
        {!qmode && <DirectAddLinkBar onSave={onSaveLink} />}
      </div>
    </section>
  );
}
