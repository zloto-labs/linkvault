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
          if (e.key === "Enter") e.currentTarget.blur(); // results are live: done typing, so the keyboard and the focus hold on the bars end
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
