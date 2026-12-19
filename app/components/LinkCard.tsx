"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { CircleAlert, CircleCheck, ChevronRight, EllipsisVertical, ExternalLink, FileText, ImageOff, Link2, LoaderCircle } from "lucide-react";
import { getDomain } from "@/lib/utils";
import { effectiveTranscriptState, formatShortDate, hasExpiringPreview } from "@/lib/links";
import { summaryHit } from "@/lib/text";
import { categoryVars } from "./categoryStyle";
import { useImageRepair } from "./imageRepair";
import type { Link } from "./types";

const LONG_PRESS_MS = 450;

export type CardContext = {
  picked: Set<string>;
  /** Phone "Select" mode: a tap on a card picks it and never opens the link. */
  selecting: boolean;
  query: string;
  colorOf: (categoryId: string | null) => string;
  onPick: (id: string) => void;
  onOpenSheet: (id: string) => void;
  onOpenMenu: (id: string) => void;
  /** Links whose transcription request is in flight. */
  transcribing: Set<string>;
  /** Links whose last transcription attempt failed before the server returned a link (no stored status). */
  failedIds: Set<string>;
};

type Props = CardContext & { link: Link };

// A press that starts on one of these keeps its own tap and does not start the long-press.
const OWN_TAP = ".lv-row-more, .lv-bsel, .lv-over";

export function LinkCard({ link, picked, selecting, query, colorOf, onPick, onOpenSheet, onOpenMenu, transcribing, failedIds }: Props) {
  const color = colorOf(link.categoryId);
  const isPicked = picked.has(link.id);
  const stored = effectiveTranscriptState(link, failedIds.has(link.id));
  const state = transcribing.has(link.id) && stored !== "ready" ? "working" : stored;
  const domain = getDomain(link.url);
  const hit = summaryHit(link, query);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);

  useEffect(
    () => () => {
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );

  // Long-press anywhere on the card (picture, title and label included) opens the action menu.
  function startLongPress(e: PointerEvent) {
    longPressFired.current = false;
    if ((e.target as Element).closest(OWN_TAP)) return;
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      onOpenMenu(link.id);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(15);
    }, LONG_PRESS_MS);
  }

  function cancelLongPress() {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  // Swallow the click that follows a long press so the link doesn't open; in Select mode a tap picks the card.
  function handleClickCapture(e: MouseEvent) {
    if (longPressFired.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressFired.current = false;
      return;
    }
    if (selecting && !(e.target as Element).closest("[data-pick], [data-menu]")) {
      e.preventDefault();
      e.stopPropagation();
      onPick(link.id);
    }
  }

  function handleContextMenu(e: MouseEvent) {
    e.preventDefault();
    if (longPressFired.current) return;
    onOpenMenu(link.id);
  }

  const cls = ["lv-card", link.checked && "lv-is-done", isPicked && "lv-picked"].filter(Boolean).join(" ");

  return (
    <article
      className={cls}
      style={{ ...categoryVars(color), touchAction: "manipulation" } as CSSProperties}
      onPointerDown={startLongPress}
      onPointerUp={cancelLongPress}
      onPointerMove={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onPointerLeave={cancelLongPress}
      onClickCapture={handleClickCapture}
      onContextMenu={handleContextMenu}
    >
      <Thumb key={link.metaImage ?? ""} linkId={link.id} src={link.metaImage} domain={domain}>
        {link.checked && (
          <span className="lv-done">
            <span>
              <CircleCheck />
              Done
            </span>
          </span>
        )}
        <span className="lv-edge" />
        <a className="lv-cover" href={link.url} target="_blank" rel="noopener noreferrer" draggable={false} aria-label={`Open ${link.title}`}>
          <ExternalLink />
        </a>
        <button
          type="button"
          className="lv-over lv-sel"
          data-pick
          aria-label={`Select ${link.title}`}
          aria-pressed={isPicked}
          onClick={(e) => {
            e.stopPropagation();
            onPick(link.id);
          }}
        >
          <span />
        </button>
        <button
          type="button"
          className="lv-over lv-more"
          data-menu
          aria-label="More actions"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(link.id);
          }}
        >
          <EllipsisVertical />
        </button>
      </Thumb>

      <h3 dir="auto">
        <a href={link.url} target="_blank" rel="noopener noreferrer" draggable={false}>
          {link.title}
        </a>
      </h3>

      {hit && (
        <p className={state === "none" ? "lv-hit lv-up" : "lv-hit"} dir="auto">
          {hit.cutStart && "…"}
          {hit.pieces.map((p, i) => {
            const text = p.mark ? <mark>{p.text}</mark> : p.text;
            return p.tag ? <bdi key={i}>{text}</bdi> : <span key={i}>{text}</span>;
          })}
          {hit.cutEnd && "…"}
        </p>
      )}

      <div className="lv-meta">
        <span className="lv-dd">
          <span className="lv-dom">{domain}</span>
          <span className="lv-dt">· {formatShortDate(link.createdAt)}</span>
        </span>
        <button
          type="button"
          className="lv-row-more"
          data-menu
          aria-label="More actions"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(link.id);
          }}
        >
          <EllipsisVertical />
        </button>
        <button
          type="button"
          className="lv-bsel"
          data-pick
          aria-label={`Select ${link.title}`}
          aria-pressed={isPicked}
          onClick={(e) => {
            e.stopPropagation();
            onPick(link.id);
          }}
        >
          <span />
        </button>
      </div>

      {state !== "none" && (
        <button type="button" className={`lv-st lv-${state}`} onClick={() => onOpenSheet(link.id)}>
          {state === "ready" && <FileText />}
          {state === "failed" && <CircleAlert />}
          {state === "working" && <LoaderCircle />}
          {state === "ready" ? "Transcript" : state === "failed" ? "Failed" : "Transcribing"}
          <ChevronRight className="lv-go" />
        </button>
      )}
    </article>
  );
}

// The picture box. A link with no stored picture, or one whose stored picture fails to load,
// shows a neutral "no preview" tile with one muted icon (the domain is printed under the card).
function Thumb({ linkId, src, domain, children }: { linkId: string; src: string | null; domain: string; children: ReactNode }) {
  const [broken, setBroken] = useState(false);
  const { imgRef, onLoad } = useImageRepair(linkId, src, broken);
  const showTile = !src || broken;
  const Icon = hasExpiringPreview(domain) ? ImageOff : Link2;
  return (
    <div className={showTile ? "lv-thumb lv-nop" : "lv-thumb"}>
      <span className="lv-np" aria-hidden="true">
        <Icon />
      </span>
      {src && !broken && (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={imgRef} src={src} alt="" loading="lazy" draggable={false} onLoad={onLoad} onError={() => setBroken(true)} />
      )}
      {children}
    </div>
  );
}
