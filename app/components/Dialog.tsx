"use client";

import { useEffect, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import { useModalBackButton } from "./useModalBackButton";

type Props = {
  onClose: () => void;
  /** Accessible name; also the head's title unless `title` is given. */
  label: string;
  /** Head with a title, an optional subtitle, an optional Back and a ×. Left out for the save-flow prompts. */
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  wide?: boolean;
  /** Stops the scrim, Escape, back and × from closing while something is saving. */
  locked?: boolean;
  children: ReactNode;
};

// The shelf design's dialog: a floating card on a computer, a bottom sheet on a phone. It is
// mounted only while open, and handles Escape and the phone's back button like the product's Modal.
export function Dialog({ onClose, label, title, subtitle, onBack, wide, locked, children }: Props) {
  const close = () => {
    if (!locked) onClose();
  };
  useModalBackButton(true, close);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || locked) return;
      if (onBack) onBack();
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack, onClose, locked]);

  return (
    <div
      className="lv-dlg-scrim lv-on"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className={wide ? "lv-dlg lv-wide" : "lv-dlg"} role="dialog" aria-modal="true" aria-label={label}>
        {title && (
          <div className="lv-dlg-head">
            {onBack && (
              <button type="button" aria-label="Back" onClick={onBack} disabled={locked}>
                <ArrowLeft />
              </button>
            )}
            <div className="lv-t">
              <b dir="auto">{title}</b>
              {subtitle && <small>{subtitle}</small>}
            </div>
            <button type="button" aria-label="Close" onClick={close} disabled={locked}>
              <X />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
