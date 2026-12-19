// Text helpers for titles, summaries and transcripts that can be Hebrew or English.

const HEBREW = /[\u0590-\u05FF]/g;
const LATIN = /[A-Za-z]/g;

// Direction from the letters. Used where dir="auto" cannot see the language, for example when
// hashtags are isolated in their own <bdi>.
export function textDir(text: string | null | undefined): "rtl" | "ltr" {
  const t = text ?? "";
  const hebrew = (t.match(HEBREW) ?? []).length;
  const latin = (t.match(LATIN) ?? []).length;
  return hebrew > 0 && hebrew >= latin ? "rtl" : "ltr";
}

export type TextPiece = { text: string; tag: boolean; mark: boolean };

// Splits text so each #hashtag is its own piece (drawn in a <bdi>, so "#Obsidian" does not turn
// into "Obsidian#" inside Hebrew text). Optionally marks the part that matches `query`.
export function splitHashtags(text: string, query = ""): TextPiece[] {
  const pieces: TextPiece[] = [];
  const q = query.trim().toLowerCase();
  const matchAt = q ? text.toLowerCase().indexOf(q) : -1;
  const matchEnd = matchAt < 0 ? -1 : matchAt + q.length;
  const push = (from: number, to: number, tag: boolean) => {
    if (to <= from) return;
    const a = Math.max(from, matchAt);
    const b = Math.min(to, matchEnd);
    if (matchAt < 0 || b <= a) {
      pieces.push({ text: text.slice(from, to), tag, mark: false });
      return;
    }
    if (a > from) pieces.push({ text: text.slice(from, a), tag, mark: false });
    pieces.push({ text: text.slice(a, b), tag, mark: true });
    if (to > b) pieces.push({ text: text.slice(b, to), tag, mark: false });
  };
  let pos = 0;
  for (const m of text.matchAll(/#[^\s#<&…]+/g)) {
    push(pos, m.index, false);
    push(m.index, m.index + m[0].length, true);
    pos = m.index + m[0].length;
  }
  push(pos, text.length, false);
  return pieces;
}

export type SummaryHit = { pieces: TextPiece[]; cutStart: boolean; cutEnd: boolean };

// A snippet of the summary to show under a search result, only when the summary is what matched
// (not the title or the link). It starts about 15 characters before the match.
export function summaryHit(
  link: { title: string; url: string; summary: string | null },
  query: string,
): SummaryHit | null {
  const q = query.trim();
  if (!q || !link.summary) return null;
  const ql = q.toLowerCase();
  if (link.title.toLowerCase().includes(ql) || link.url.toLowerCase().includes(ql)) return null;
  const i = link.summary.toLowerCase().indexOf(ql);
  if (i < 0) return null;
  const start = Math.max(0, i - 15);
  const end = Math.min(link.summary.length, i + q.length + 70);
  const slice = link.summary.slice(start, end);
  return {
    pieces: splitHashtags(slice, q),
    cutStart: start > 0,
    cutEnd: end < link.summary.length,
  };
}
