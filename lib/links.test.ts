import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanTranscriptionError,
  effectiveTranscriptState,
  formatShortDate,
  transcriptParagraphs,
  transcriptState,
  transcriptionFailureText,
  transcriptionMenuLabel,
} from "./links.ts";
import { splitHashtags, summaryHit, textDir } from "./text.ts";

test("transcript state follows the stored status", () => {
  assert.equal(transcriptState({ transcriptionStatus: "completed", transcriptText: "hi" }), "ready");
  assert.equal(transcriptState({ transcriptionStatus: "completed", transcriptText: null }), "none");
  assert.equal(transcriptState({ transcriptionStatus: "failed", transcriptText: null }), "failed");
  assert.equal(transcriptState({ transcriptionStatus: "error", transcriptText: null }), "failed");
  assert.equal(transcriptState({ transcriptionStatus: "processing", transcriptText: null }), "working");
  assert.equal(transcriptState({ transcriptionStatus: "idle", transcriptText: null }), "none");
});

test("action menu labels keep the product's wording", () => {
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "completed", transcriptText: "hi" }), "Transcript ready");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "failed", transcriptText: null }), "Retry transcription");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "cancelled", transcriptText: null }), "Retry transcription");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "queued", transcriptText: null }), "Transcribing…");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "idle", transcriptText: null }), "Transcribe video");
});

test("a start error makes a link with no stored status count as failed, and nothing else", () => {
  const none = { transcriptionStatus: "idle", transcriptText: null };
  assert.equal(effectiveTranscriptState(none, true), "failed");
  assert.equal(effectiveTranscriptState(none, false), "none");
  assert.equal(effectiveTranscriptState({ transcriptionStatus: "processing", transcriptText: null }, true), "working");
  assert.equal(effectiveTranscriptState({ transcriptionStatus: "completed", transcriptText: "hi" }, true), "ready");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "idle", transcriptText: null }, true), "Retry transcription");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "queued", transcriptText: null }, true), "Transcribing…");
  assert.equal(transcriptionMenuLabel({ transcriptionStatus: "completed", transcriptText: "hi" }, true), "Transcript ready");
});

test("the menu label follows the state the card shows: completed without text is not ready", () => {
  const noText = { transcriptionStatus: "completed", transcriptText: null };
  assert.equal(transcriptionMenuLabel(noText), "Transcribe video");
  assert.equal(transcriptionMenuLabel(noText, true), "Retry transcription");
  assert.equal(effectiveTranscriptState(noText, true), "failed");
});

test("paragraphs hold about three sentences and ignore caption line breaks", () => {
  const text = "One is here.\nTwo follows! Three? Four is next. Five ends.";
  assert.deepEqual(transcriptParagraphs(text), ["One is here. Two follows! Three?", "Four is next. Five ends."]);
  assert.deepEqual(transcriptParagraphs("   "), []);
});

test("provider errors are trimmed and explained", () => {
  assert.equal(
    cleanTranscriptionError("ERROR: [youtube] abc: Sign in (caused by HTTPError 429)"),
    "Sign in",
  );
  assert.match(transcriptionFailureText("TRAFFIC_EXHAUSTED"), /out of traffic/);
  assert.match(transcriptionFailureText("status 400"), /public/);
  assert.match(transcriptionFailureText(null), /Retry transcription/);
});

test("short dates read like 17 Dec", () => {
  assert.equal(formatShortDate("2026-12-17T12:00:00Z"), "17 Dec");
  assert.equal(formatShortDate(null), "");
  assert.equal(formatShortDate("nonsense"), "");
});

test("direction follows the letters", () => {
  assert.equal(textDir("שלום עולם"), "rtl");
  assert.equal(textDir("Hello"), "ltr");
  assert.equal(textDir("שלום #Obsidian hello"), "ltr");
  assert.equal(textDir(null), "ltr");
});

test("hashtags are split out and the match is marked", () => {
  const pieces = splitHashtags("About #Obsidian and notes", "obsid");
  assert.deepEqual(
    pieces.map((p) => [p.text, p.tag, p.mark]),
    [["About ", false, false], ["#", true, false], ["Obsid", true, true], ["ian", true, false], [" and notes", false, false]],
  );
});

test("a summary hit starts before the match and only shows when the summary matched", () => {
  const link = { title: "Title", url: "https://x.test", summary: "A long introduction before the keyword appears in this summary text." };
  const hit = summaryHit(link, "keyword");
  assert.ok(hit);
  assert.equal(hit.cutStart, true);
  assert.equal(hit.pieces.find((p) => p.mark)?.text, "keyword");
  assert.equal(summaryHit({ ...link, title: "keyword" }, "keyword"), null);
  assert.equal(summaryHit(link, ""), null);
});
