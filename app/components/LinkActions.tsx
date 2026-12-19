"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { buildExternalAppUrl, isYouTubeUrl } from "@/lib/youtube-url";
import { LinkActionsMenu } from "./LinkActionsMenu";
import type { Category, Link } from "./types";

export type MenuTarget = { id: string; view: "actions" | "move" };

type Props = {
  target: MenuTarget | null;
  links: Link[];
  categories: Category[];
  /** The link whose sheet is open, if any: its menu has no "Details" row. */
  sheetLinkId: string | null;
  transcribingIds: Set<string>;
  /** Links whose last transcription start failed without a link in the response. */
  failedIds: Set<string>;
  onClose: () => void;
  onOpenSheet: (id: string) => void;
  onShowTranscript: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (link: Link) => void;
  onMove: (id: string, categoryId: string | null) => void;
  onToggleChecked: (id: string, checked: boolean) => void;
  onRefresh: (link: Link) => Promise<void> | void;
  onTranscribe: (link: Link) => void;
  onCategoryCreated: (category: Category) => void;
};

// Runs the action menu for one link at a time and shows the short "Link copied" and
// "Refreshing preview…" notices. The handlers are the ones the link card always had.
export function LinkActions({
  target,
  links,
  categories,
  sheetLinkId,
  transcribingIds,
  failedIds,
  onClose,
  onOpenSheet,
  onShowTranscript,
  onDelete,
  onEdit,
  onMove,
  onToggleChecked,
  onRefresh,
  onTranscribe,
  onCategoryCreated,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const link = target ? links.find((l) => l.id === target.id) : undefined;

  function flash(setter: (v: boolean) => void) {
    setter(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(false);
      setCopyError(false);
    }, 1500);
  }

  async function copyToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      flash(setCopied);
    } catch {
      flash(setCopyError);
    }
  }

  async function handleShare(l: Link) {
    onClose();
    const payload = { title: l.title, url: l.url };
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share(payload);
        return;
      } catch {
        // user cancelled or share failed; fall through to clipboard
      }
    }
    await copyToClipboard(l.url);
  }

  async function handleRefresh(l: Link) {
    onClose();
    setRefreshing(true);
    try {
      await onRefresh(l);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <>
      {target && link && (
        <LinkActionsMenu
          key={`${link.id}:${target.view}`}
          link={link}
          categories={categories}
          initialView={target.view}
          onDetails={
            sheetLinkId === link.id
              ? undefined
              : () => {
                  onClose();
                  onOpenSheet(link.id);
                }
          }
          onShowTranscript={() => {
            onClose();
            onShowTranscript(link.id);
          }}
          onClose={onClose}
          onEdit={() => {
            onClose();
            onEdit(link);
          }}
          onOpenExternalApp={() => {
            onClose();
            window.location.assign(buildExternalAppUrl(link.url, window.navigator.userAgent));
          }}
          onCopyLink={() => {
            onClose();
            void copyToClipboard(link.url);
          }}
          onShare={() => void handleShare(link)}
          onDelete={() => {
            onClose();
            if (confirm(`Delete "${link.title}"?`)) onDelete(link.id);
          }}
          onPickCategory={(categoryId) => {
            onClose();
            if (categoryId !== (link.categoryId ?? null)) onMove(link.id, categoryId);
          }}
          onCategoryCreated={onCategoryCreated}
          onToggleChecked={() => {
            onClose();
            onToggleChecked(link.id, !link.checked);
          }}
          onRefresh={() => void handleRefresh(link)}
          onTranscribe={() => {
            onClose();
            onTranscribe(link);
          }}
          canTranscribe={isYouTubeUrl(link.url)}
          startFailed={failedIds.has(link.id)}
          transcribing={transcribingIds.has(link.id)}
        />
      )}

      {refreshing && (
        <div role="status" className="lv-toast">
          <Loader2 className="lv-spin" />
          Refreshing preview…
        </div>
      )}
      {copied && (
        <div role="status" className="lv-toast">
          <Check />
          Link copied
        </div>
      )}
      {copyError && (
        <div role="alert" className="lv-toast">
          Could not copy link to clipboard
        </div>
      )}
    </>
  );
}
