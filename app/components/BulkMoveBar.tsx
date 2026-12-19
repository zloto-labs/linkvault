"use client";

import { useState } from "react";
import { FolderInput, Trash2, X } from "lucide-react";
import { Dialog } from "./Dialog";
import { Modal } from "./Modal";
import { MoveList } from "./MoveList";
import { AddCategoryModal } from "./AddCategoryModal";
import type { Category, Link } from "./types";

type Props = {
  selectedIds: string[];
  categories: Category[];
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClear: () => void;
  onMoved: (links: Link[]) => void;
  onDeleted: (ids: string[]) => void;
  onCategoryCreated: (category: Category) => void;
};

export function BulkMoveBar({ selectedIds, categories, busy, onBusy, onClear, onMoved, onDeleted, onCategoryCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function move(categoryId: string | null) {
    if (busy || selectedIds.length === 0) return;
    onBusy(true);
    setError(null);
    const moved: Link[] = [];
    let failed = 0;
    try {
      for (const id of selectedIds) {
        try {
          const response = await fetch(`/api/links/${encodeURIComponent(id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ categoryId }),
          });
          const data = await response.json();
          if (!response.ok || data.link?.id !== id || data.link.categoryId !== categoryId) throw new Error("Move failed");
          moved.push(data.link);
        } catch {
          failed += 1;
        }
      }
      onMoved(moved);
      if (failed) setError(`${moved.length} moved. ${failed} could not be moved and remain selected. Retry or choose another category.`);
      else setOpen(false);
    } finally {
      onBusy(false);
    }
  }

  async function deleteSelected() {
    if (busy || selectedIds.length === 0) return;
    onBusy(true);
    setError(null);
    const deleted: string[] = [];
    let failed = 0;
    try {
      for (const id of selectedIds) {
        try {
          const response = await fetch(`/api/links/${encodeURIComponent(id)}`, { method: "DELETE" });
          // Already-absent links count as deleted, allowing retries after a lost response.
          if (response.status !== 404) {
            const data = await response.json();
            if (!response.ok || data.ok !== true) throw new Error("Delete failed");
          }
          deleted.push(id);
        } catch {
          failed += 1;
        }
      }
      onDeleted(deleted);
      if (failed) setError(`${deleted.length} deleted. ${failed} could not be deleted and remain selected. You can retry.`);
      else setDeleteOpen(false);
    } finally {
      onBusy(false);
    }
  }

  const buttonClass = "rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-white/20 disabled:opacity-50";
  return (
    <>
      <div className="lv-bulk lv-on" role="region" aria-label="Selection">
        <span role="status">{selectedIds.length} selected</span>
        <button type="button" disabled={busy} onClick={() => { setError(null); setOpen(true); }}>
          <FolderInput />
          Move
        </button>
        <button type="button" disabled={busy} onClick={() => { setError(null); setDeleteOpen(true); }}>
          <Trash2 />
          Delete
        </button>
        <button type="button" className="lv-x" disabled={busy} onClick={onClear} aria-label="Clear selection">
          <X />
        </button>
      </div>
      <Modal open={deleteOpen} onClose={() => { if (!busy) setDeleteOpen(false); }} title={`Delete ${selectedIds.length} links?`}>
        <div className="space-y-4">
          <p className="text-sm">Permanently delete the {selectedIds.length} selected links? This cannot be undone.</p>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          {busy && <p role="status" className="text-sm">Deleting links…</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} className={buttonClass} onClick={() => setDeleteOpen(false)}>Cancel</button>
            <button type="button" disabled={busy} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={() => void deleteSelected()}>Delete {selectedIds.length} links</button>
          </div>
        </div>
      </Modal>
      {open && !creating && (
        <Dialog label={`Move ${selectedIds.length} links`} title={`Move ${selectedIds.length} links`} locked={busy} onClose={() => setOpen(false)}>
          {busy && <p role="status" className="lv-dlg-note">Moving links…</p>}
          {error && <p role="alert" className="lv-dlg-note lv-bad">{error}</p>}
          <MoveList categories={categories} disabled={busy} onPick={(id) => void move(id)} onNew={() => setCreating(true)} />
        </Dialog>
      )}
      <AddCategoryModal open={creating} onClose={() => setCreating(false)} categories={categories} onSaved={category => { onCategoryCreated(category); setCreating(false); void move(category.id); }} />
    </>
  );
}
