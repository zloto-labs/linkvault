"use client";

import { Trash2 } from "lucide-react";
import { Dialog } from "./Dialog";
import { categoryLabel } from "./categoryStyle";
import type { Category } from "./types";

type Props = {
  category: Category;
  onDelete: () => void;
  onClose: () => void;
};

// The "…" menu on a category page. Deleting a category leaves its links in Uncategorized, as before.
export function CategoryActions({ category, onDelete, onClose }: Props) {
  return (
    <Dialog label="Category actions" title={categoryLabel(category)} onClose={onClose}>
      <div className="lv-dlg-list">
        <button
          type="button"
          className="lv-danger"
          onClick={() => {
            onClose();
            if (confirm(`Delete category "${category.name}"? Links will be uncategorized.`)) onDelete();
          }}
        >
          <Trash2 />
          Delete category
        </button>
      </div>
    </Dialog>
  );
}
