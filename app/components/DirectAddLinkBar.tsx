"use client";

import { useRef, useState } from "react";
import { Check, ClipboardPaste, LoaderCircle, Plus } from "lucide-react";
import type { Link } from "./types";

type Props = {
  onSave: (url: string) => Promise<Link>;
};

// One-click capture: paste a link and save it to Uncategorized (the category picker follows).
export function DirectAddLinkBar({ onSave }: Props) {
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handlePaste() {
    try {
      if (typeof navigator.clipboard?.readText !== "function") {
        setError("Clipboard access unavailable — paste with Ctrl/Cmd+V");
        return;
      }
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        setError(null);
        setSaved(false);
      }
    } catch {
      setError("Clipboard access denied — paste with Ctrl/Cmd+V");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) {
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      await onSave(url);
      setUrl("");
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save link");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="lv-save">
      <form onSubmit={handleSubmit}>
        <div className="lv-field">
          <button type="button" className="lv-paste" onClick={handlePaste} disabled={saving} aria-label="Paste from clipboard" title="Paste from clipboard">
            <ClipboardPaste />
          </button>
          <input
            ref={inputRef}
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
              setSaved(false);
            }}
            placeholder="Paste a link to save"
            aria-label="Link to save"
            disabled={saving}
          />
        </div>
        <button type="submit" className={saving ? "lv-primary lv-busy" : "lv-primary"} disabled={saving} aria-label="Save link">
          {saving ? <LoaderCircle /> : saved ? <Check /> : <Plus />}
          <span className="lv-lbl">Save link</span>
        </button>
      </form>
      {error && (
        <p className="lv-save-msg lv-bad" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="lv-save-msg lv-ok" role="status">
          Saved to Uncategorized
        </p>
      )}
    </div>
  );
}
