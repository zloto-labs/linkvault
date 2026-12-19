"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Bookmark,
  CircleCheck,
  Download,
  EllipsisVertical,
  ExternalLink,
  FileText,
  FolderInput,
  ImageOff,
  Link2,
  LoaderCircle,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { getDomain } from "@/lib/utils";
import { isYouTubeUrl } from "@/lib/youtube-url";
import {
  cleanTranscriptionError,
  formatShortDate,
  hasExpiringPreview,
  transcriptParagraphs,
  effectiveTranscriptState,
  transcriptionFailureText,
} from "@/lib/links";
import { splitHashtags, textDir } from "@/lib/text";
import { useImageRepair } from "./imageRepair";
import { categoryLabel, categoryVars, UNCATEGORIZED_COLOR } from "./categoryStyle";
import { useModalBackButton } from "./useModalBackButton";
import type { Category, Link } from "./types";

type Props = {
  /** The link shown; kept while the sheet slides out so it does not go blank. */
  link: Link | null;
  open: boolean;
  category: Category | null;
  transcribing: boolean;
  transcribeError: string | null;
  /** Changes each time the transcript should be scrolled into view. */
  scrollToTranscript: number;
  onClose: () => void;
  onMove: (id: string) => void;
  onMenu: (id: string) => void;
  onTranscribe: (link: Link) => void;
};

// Text with each #hashtag in its own <bdi>, so "#Obsidian" does not turn into "Obsidian#" inside Hebrew text.
function Hashtagged({ text }: { text: string }) {
  return (
    <>
      {splitHashtags(text).map((p, i) => (p.tag ? <bdi key={i}>{p.text}</bdi> : <span key={i}>{p.text}</span>))}
    </>
  );
}

// True when the element's content is cut off (by a line clamp or a single line).
function useIsCut(ref: React.RefObject<HTMLElement | null>, axis: "x" | "y", deps: unknown[]) {
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setCut(axis === "y" ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return cut;
}

// The link sheet: the item screen. Transcript, failure or progress, the summary and the facts, with one action that depends on the link's state.
export function LinkSheet({ link, open, category, transcribing, transcribeError, scrollToTranscript, onClose, onMove, onMenu, onTranscribe }: Props) {
  useModalBackButton(open, onClose);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // A dialog above the sheet handles Escape itself.
      if (e.key === "Escape" && !document.querySelector(".lv-dlg-scrim, [data-lv-modal]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // A new link starts at the top of the sheet.
  useEffect(() => {
    if (!open) return;
    sheetRef.current?.scrollTo({ top: 0 });
    sheetRef.current?.querySelector(".lv-sh-body")?.scrollTo({ top: 0 });
    sheetRef.current?.focus({ preventScroll: true });
  }, [open, link?.id]);

  // Declared after the reset above, so it wins when both run for the same opening.
  useEffect(() => {
    if (!open || !scrollToTranscript) return;
    sheetRef.current?.querySelector(".lv-sh-body h4")?.scrollIntoView({ block: "start" });
  }, [open, scrollToTranscript, link?.id]);

  const color = category?.color ?? UNCATEGORIZED_COLOR;
  return (
    <>
      <div className="lv-scrim" onClick={onClose} />
      <aside
        ref={sheetRef}
        className="lv-sheet"
        style={categoryVars(color)}
        aria-label="Link"
        role="dialog"
        aria-modal="true"
        aria-hidden={!open}
        tabIndex={-1}
        inert={!open}
      >
        {link && <SheetContent key={link.id} link={link} category={category} transcribing={transcribing} transcribeError={transcribeError} onClose={onClose} onMove={onMove} onMenu={onMenu} onTranscribe={onTranscribe} />}
      </aside>
    </>
  );
}

function SheetContent({
  link,
  category,
  transcribing,
  transcribeError,
  onClose,
  onMove,
  onMenu,
  onTranscribe,
}: Omit<Props, "open" | "link" | "scrollToTranscript"> & { link: Link }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sumRef = useRef<HTMLParagraphElement>(null);
  const [fullTitle, setFullTitle] = useState(false);
  const [fullSummary, setFullSummary] = useState(false);

  const state = effectiveTranscriptState(link, Boolean(transcribeError));
  const youtube = isYouTubeUrl(link.url);
  const domain = getDomain(link.url);
  const summary = link.summary?.trim() ? link.summary : null;
  const withState = state !== "none";
  const titleCut = useIsCut(titleRef, "y", [link.title, fullTitle]);
  const summaryCut = useIsCut(sumRef, "x", [summary, fullSummary, withState]);

  // The one action on this screen depends on the link's state.
  const busy = transcribing || state === "working";
  let primary: React.ReactNode;
  if (busy) {
    primary = (
      <span className="lv-busychip" role="status" dir="ltr">
        <LoaderCircle />
        Transcribing… <small>in the background</small>
      </span>
    );
  } else if (state === "ready") {
    primary = (
      <a className="lv-primary" href={`/api/links/${link.id}/transcript.txt?download=1`}>
        <Download />
        Download transcript
      </a>
    );
  } else if (youtube) {
    primary = (
      <button type="button" className="lv-primary" onClick={() => onTranscribe(link)}>
        {state === "failed" ? <RefreshCw /> : <FileText />}
        {state === "failed" ? "Retry transcription" : "Transcribe video"}
      </button>
    );
  } else {
    primary = (
      <a className="lv-primary" href={link.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink />
        Open source
      </a>
    );
  }
  const primaryIsOpenSource = !busy && state !== "ready" && !youtube;

  let body: React.ReactNode;
  if (state === "ready") {
    body = (
      <>
        <div className="lv-th">
          <h4>Transcript</h4>
          <a className="lv-tlink" href={`/links/${link.id}/transcript`} target="_blank" rel="noopener noreferrer">
            Open transcript page
            <ExternalLink />
          </a>
        </div>
        <div className="lv-prose" dir="auto">
          {transcriptParagraphs(link.transcriptText ?? "").map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
      </>
    );
  } else if (state === "failed") {
    const detail = link.transcriptionError ? cleanTranscriptionError(link.transcriptionError) : "";
    body = (
      <div className="lv-note lv-bad">
        <h3>Transcription failed</h3>
        {transcriptionFailureText(link.transcriptionError)}
        {detail && (
          <details className="lv-tech">
            <summary>Technical details</summary>
            <code>{detail}</code>
          </details>
        )}
      </div>
    );
  } else if (state === "working") {
    body = <p className="lv-cut lv-plain">The transcript appears here when it is ready.</p>;
  } else if (youtube) {
    body = (
      <>
        {summary && (
          <p className="lv-summary" dir={textDir(summary)}>
            <Hashtagged text={summary} />
          </p>
        )}
        <div className="lv-note">
          <h3>No transcript yet</h3>
          Transcribe the video to read it here and download it as text.
        </div>
      </>
    );
  } else {
    body = summary ? (
      <p className="lv-summary" dir={textDir(summary)}>
        <Hashtagged text={summary} />
      </p>
    ) : (
      <div className="lv-note">No summary was saved for this link.</div>
    );
  }

  return (
    <>
      <div className="lv-sh-bar">
        <span className="lv-tag" dir="auto">
          {category ? categoryLabel(category) : "Uncategorized"}
        </span>
        <span className="lv-dom">{domain}</span>
        <span className="lv-sp" />
        <button type="button" className="lv-ib" aria-label="Move to category" title="Move to category" onClick={() => onMove(link.id)}>
          <FolderInput />
        </button>
        <button type="button" className="lv-ib" aria-label="More actions" onClick={() => onMenu(link.id)}>
          <EllipsisVertical />
        </button>
        <button type="button" className="lv-ib" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="lv-sh-top">
        <div className="lv-sh-head">
          <SheetThumb key={link.metaImage ?? ""} linkId={link.id} src={link.metaImage} domain={domain} />
          <div>
            <h2 ref={titleRef} className={fullTitle ? "lv-full" : undefined} dir="auto">
              {link.title}
            </h2>
            {titleCut && !fullTitle && (
              <button type="button" className="lv-linkbtn" onClick={() => setFullTitle(true)}>
                Show full title
              </button>
            )}
            <div className="lv-facts">
              <span>
                <Bookmark />
                Saved {formatShortDate(link.createdAt)}
              </span>
              {state === "ready" && link.transcriptionCompletedAt && (
                <span className="lv-ok">
                  <FileText />
                  Transcribed {formatShortDate(link.transcriptionCompletedAt)}
                </span>
              )}
              {link.checked && (
                <span className="lv-ok">
                  <CircleCheck />
                  Done
                </span>
              )}
            </div>
            {withState && summary && (
              <>
                <p ref={sumRef} className={fullSummary ? "lv-sum-line lv-full" : "lv-sum-line"} dir={textDir(summary)}>
                  <Hashtagged text={summary} />
                </p>
                {summaryCut && !fullSummary && (
                  <button type="button" className="lv-linkbtn" onClick={() => setFullSummary(true)}>
                    More
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="lv-sh-actions">
          {primary}
          {!primaryIsOpenSource && (
            <a className="lv-ghost" href={link.url} target="_blank" rel="noopener noreferrer">
              {youtube ? <Play /> : <ExternalLink />}
              {youtube ? "Watch" : "Open source"}
            </a>
          )}
        </div>
        {transcribeError && (
          <p className="lv-sh-error" role="alert">
            {transcribeError}
          </p>
        )}
      </div>
      <div className="lv-sh-body">{body}</div>
    </>
  );
}

function SheetThumb({ linkId, src, domain }: { linkId: string; src: string | null; domain: string }) {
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
        <img ref={imgRef} src={src} alt="" draggable={false} onLoad={onLoad} onError={() => setBroken(true)} />
      )}
      <span className="lv-edge" />
    </div>
  );
}
