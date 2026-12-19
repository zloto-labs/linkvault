"use client";

import { useMemo, useState } from "react";
import { FileText, FolderPlus, Loader2 } from "lucide-react";
import { Dialog } from "./Dialog";
import { AddCategoryModal } from "./AddCategoryModal";
import { categoryLabel } from "./categoryStyle";
import type { Category, Link } from "./types";

type DirectTranscriptionPromptProps = {
  link: Link | null;
  starting: boolean;
  error: string | null;
  onStart: () => void;
  onSkip: () => void;
};

// After a YouTube link is filed: "Transcribe this video now?"
export function DirectTranscriptionPrompt({ link, starting, error, onStart, onSkip }: DirectTranscriptionPromptProps) {
  if (!link) return null;

  return (
    <Dialog label="Transcribe this video now?" onClose={onSkip} locked={starting}>
      <div className="lv-pk">
        <div className="lv-ic">
          <FileText />
        </div>
        <div className="lv-ok">Category selected</div>
        <h3>Transcribe this video now?</h3>
        <p>Get the transcript now, or later from the link menu. ElevenLabs transcribes the saved YouTube video in the background.</p>
        <div className="lv-src">
          <b dir="auto">{link.title}</b>
          <small>{link.url}</small>
        </div>
        {error && <p className="lv-pk-error" role="alert">{error}</p>}
        <div className="lv-foot">
          <button type="button" onClick={onSkip} disabled={starting}>
            Not now
          </button>
          <button type="button" className="lv-go" onClick={onStart} disabled={starting}>
            {starting && <Loader2 className="lv-spin" />}
            {starting ? "Starting…" : "Transcribe now"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

type DirectCategoryPickerProps = {
  link: Link | null;
  categories: Category[];
  assigningCategoryId: string | null;
  error: string | null;
  onAssign: (categoryId: string) => void;
  onCategoryCreated: (category: Category) => void;
  onSkip: () => void;
};

function directCategoryScore(category: Category, link: Link) {
  const haystack = `${link.title} ${link.url} ${link.summary ?? ""}`.toLowerCase();
  const categoryName = category.name.toLowerCase();
  let score = 0;

  if (haystack.includes(categoryName)) score += 4;
  for (const token of categoryName.split(/\s+/).filter((part) => part.length > 2)) {
    if (haystack.includes(token)) score += 1;
  }

  return score;
}

// After a save: "Move it to a category?", the categories sorted by how well they match the link.
export function DirectCategoryPicker({
  link,
  categories,
  assigningCategoryId,
  error,
  onAssign,
  onCategoryCreated,
  onSkip,
}: DirectCategoryPickerProps) {
  const [addingCategory, setAddingCategory] = useState(false);
  const suggestedCategories = useMemo(() => {
    if (!link) return categories;

    return [...categories].sort((a, b) => {
      const scoreDelta = directCategoryScore(b, link) - directCategoryScore(a, link);
      if (scoreDelta !== 0) return scoreDelta;
      return a.position - b.position;
    });
  }, [categories, link]);

  if (!link) return null;

  if (addingCategory) {
    return (
      <AddCategoryModal
        open
        categories={categories}
        onClose={() => setAddingCategory(false)}
        onSaved={(category) => {
          onCategoryCreated(category);
          setAddingCategory(false);
          onAssign(category.id);
        }}
      />
    );
  }

  const busy = assigningCategoryId !== null;
  return (
    <Dialog label="Move it to a category" wide onClose={onSkip} locked={busy}>
      <div className="lv-pk">
        <div className="lv-ok">Saved to Uncategorized</div>
        <h3>Move it to a category?</h3>
        <p>Choose a category to move it, or skip to leave it in Uncategorized.</p>
        <div className="lv-src">
          <b dir="auto">{link.title}</b>
          <small>{link.url}</small>
        </div>
        <button type="button" className="lv-newcat" onClick={() => setAddingCategory(true)} disabled={busy}>
          <FolderPlus />
          New category
        </button>
        {suggestedCategories.length > 0 ? (
          <div className="lv-cats">
            {suggestedCategories.map((category) => (
              <button key={category.id} type="button" onClick={() => onAssign(category.id)} disabled={busy}>
                <span dir="auto">{categoryLabel(category)}</span>
                {assigningCategoryId === category.id ? (
                  <Loader2 className="lv-spin" />
                ) : (
                  <i className="lv-dot" style={{ background: category.color }} aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className="lv-pk-empty">No categories yet — create one above, or leave this link in Uncategorized.</p>
        )}
        {error && <p className="lv-pk-error" role="alert">{error}</p>}
        <div className="lv-foot lv-one">
          <button type="button" onClick={onSkip} disabled={busy}>
            Leave in Uncategorized
          </button>
        </div>
      </div>
    </Dialog>
  );
}
