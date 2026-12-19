"use client";

import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";

type Props = {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  /** Accessible name; the phone and computer fields are told apart by it in tests. */
  label?: string;
};

// The search field. A × clears the query (and keeps focus in the field).
export function SearchBar({ value, onChange, autoFocus = false, label = "Search" }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [autoFocus]);

  return (
    <label className="lv-search">
      <Search />
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Results are live. On the phone layout Enter means "done typing": drop the keyboard. On desktop the
          // field keeps focus, and Enter while an IME is composing only confirms the composition.
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          if (window.matchMedia("(max-width: 860px)").matches) e.currentTarget.blur();
        }}
        placeholder="Search titles, links and summaries"
        aria-label={label}
      />
      <button
        type="button"
        className="lv-clr"
        aria-label="Clear search"
        title="Clear search"
        onClick={() => {
          onChange("");
          inputRef.current?.focus();
        }}
      >
        <X />
      </button>
    </label>
  );
}
