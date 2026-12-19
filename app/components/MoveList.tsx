"use client";

import { Check, FolderPlus } from "lucide-react";
import { categoryTree } from "@/lib/categories";
import { categoryLabel } from "./categoryStyle";
import type { Category } from "./types";

type Props = {
  categories: Category[];
  /** Id of the category that holds the link now; null: Uncategorized; undefined: none is marked. */
  activeId?: string | null;
  disabled?: boolean;
  onPick: (categoryId: string | null) => void;
  onNew: () => void;
};

// The Move list: a dot in the category colour, nesting indented, a check on the current one.
export function MoveList({ categories, activeId, disabled, onPick, onNew }: Props) {
  return (
    <div className="lv-dlg-list">
      <button type="button" disabled={disabled} onClick={onNew}>
        <FolderPlus />
        New category
      </button>
      <button type="button" disabled={disabled} onClick={() => onPick(null)}>
        <span className="lv-dot" style={{ background: "var(--unc)" }} />
        Uncategorized
        {activeId === null && <Check className="lv-tick" />}
      </button>
      {categoryTree(categories).map(({ category, depth }) => (
        <button
          key={category.id}
          type="button"
          disabled={disabled}
          style={{ paddingLeft: 16 + depth * 20 }}
          onClick={() => onPick(category.id)}
        >
          <span className="lv-dot" style={{ background: category.color }} />
          <span dir="auto">{categoryLabel(category)}</span>
          {activeId === category.id && <Check className="lv-tick" />}
        </button>
      ))}
      {categories.length === 0 && <p className="lv-dlg-empty">No categories yet.</p>}
    </div>
  );
}
