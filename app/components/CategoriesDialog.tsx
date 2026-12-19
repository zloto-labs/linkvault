"use client";

import { FolderPlus } from "lucide-react";
import { categoryTree } from "@/lib/categories";
import type { ViewId } from "@/lib/categories";
import { Dialog } from "./Dialog";
import { categoryLabel, UNCATEGORIZED_COLOR } from "./categoryStyle";
import type { Category } from "./types";

type Props = {
  view: ViewId;
  categories: Category[];
  totalLinks: number;
  counts: Map<string | null, number>;
  onSelect: (view: ViewId) => void;
  onNewCategory: () => void;
  onClose: () => void;
};

// Every category with its colour, count and nesting (the phone's list button and the sidebar's "All categories").
export function CategoriesDialog({ view, categories, totalLinks, counts, onSelect, onNewCategory, onClose }: Props) {
  const row = (id: ViewId, name: string, n: number, color: string, depth = 0) => (
    <button
      key={id}
      type="button"
      className="lv-catrow"
      style={{ "--c": color, paddingLeft: 16 + depth * 20 } as React.CSSProperties}
      aria-current={view === id}
      onClick={() => {
        onClose();
        onSelect(id);
      }}
    >
      <span className="lv-dot" style={{ background: color }} />
      <span dir="auto">{name}</span>
      <span className="lv-n">{n}</span>
    </button>
  );
  return (
    <Dialog label="Categories" title="Categories" onClose={onClose}>
      <div className="lv-dlg-list lv-catlist">
        {row("all", "All links", totalLinks, "#71717a")}
        {row("none", "Uncategorized", counts.get(null) ?? 0, UNCATEGORIZED_COLOR)}
        {categoryTree(categories).map(({ category, depth }) => row(category.id, categoryLabel(category), counts.get(category.id) ?? 0, category.color, depth))}
        <button
          type="button"
          onClick={() => {
            onClose();
            onNewCategory();
          }}
        >
          <FolderPlus />
          New category
        </button>
      </div>
    </Dialog>
  );
}
