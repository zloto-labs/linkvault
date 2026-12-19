import type { Link } from "@/app/components/types";

const ACTIVE_TRANSCRIPTION_STATUSES = new Set([
  "downloading",
  "pending",
  "queued",
  "splitting",
  "processing",
  "transcribing",
  "running",
]);

export function isTranscriptionActive(status: string) {
  return ACTIVE_TRANSCRIPTION_STATUSES.has(status.toLowerCase());
}

export type TranscriptState = "ready" | "failed" | "working" | "none";

type TranscriptFields = Pick<Link, "transcriptionStatus" | "transcriptText">;

// What a card and the link sheet show about a link's transcript.
export function transcriptState(link: TranscriptFields): TranscriptState {
  const status = link.transcriptionStatus.toLowerCase();
  if (status === "completed" && Boolean(link.transcriptText)) return "ready";
  if (status === "failed" || status === "error") return "failed";
  if (isTranscriptionActive(status)) return "working";
  return "none";
}

// A start that failed before the server returned a link leaves the stored status at "none": with such an error, the link counts as failed.
export function effectiveTranscriptState(link: TranscriptFields, startFailed: boolean): TranscriptState {
  const state = transcriptState(link);
  return state === "none" && startFailed ? "failed" : state;
}

// The label in the action menu, as the product has always worded it.
export function transcriptionMenuLabel(link: Pick<Link, "transcriptionStatus">, startFailed = false) {
  const status = link.transcriptionStatus.toLowerCase();
  if (status === "completed") return "Transcript ready";
  if (status === "failed" || status === "error" || status === "cancelled" || (startFailed && !isTranscriptionActive(status))) return "Retry transcription";
  if (isTranscriptionActive(status)) return "Transcribing…";
  return "Transcribe video";
}

// The transcript is stored as one block (often with the line breaks of the captions it came
// from), so it is shown as paragraphs of about three sentences.
export function transcriptParagraphs(text: string, sentencesPerParagraph = 3): string[] {
  const sentences = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += sentencesPerParagraph) {
    out.push(sentences.slice(i, i + sentencesPerParagraph).join(" "));
  }
  return out;
}

// The provider's raw error without its "ERROR: [code] name:" prefix and "(caused by ...)" tail.
export function cleanTranscriptionError(error: string): string {
  return error
    .replace(/^ERROR:\s*\[[^\]]+\]\s*[\w-]+:\s*/, "")
    .replace(/\s*\(caused by[\s\S]*$/, "")
    .trim();
}

// What went wrong, in plain words, read from the product's stored error.
export function transcriptionFailureText(error: string | null | undefined): string {
  const e = error ?? "";
  if (/TRAFFIC_EXHAUSTED|proxy/i.test(e)) {
    return "The video could not be downloaded: the download proxy refused the request because it is out of traffic. Retry once the proxy has traffic again.";
  }
  if (/status 400|publicly accessible/i.test(e)) {
    return "The video could not be downloaded from its link. Check that the video is public, then run it again with Retry transcription.";
  }
  return "Run it again with Retry transcription.";
}

// "17 Dec". Dates are shown in the viewer's time zone.
export function formatShortDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// Sites whose stored preview images expire: their cards show a "no image" icon instead of a link icon.
const EXPIRING_IMAGE_HOSTS =
  /(^|\.)(instagram\.com|facebook\.com|fb\.watch|threads\.(com|net)|x\.com|twitter\.com)$/;

export function hasExpiringPreview(domain: string): boolean {
  return EXPIRING_IMAGE_HOSTS.test(domain);
}
