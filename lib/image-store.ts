import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { put } from "@vercel/blob";
import { isAllowedRemoteUrl, isPrivateAddress, needsNoCopy } from "./image-hosts.ts";

const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Raster formats only: SVG can carry script, so it is never copied.
const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export type ImageStoreDeps = {
  put: (
    path: string,
    body: Blob,
    opts: { access: "public"; contentType: string; addRandomSuffix: false; allowOverwrite: true },
  ) => Promise<{ url: string }>;
  fetch: typeof fetch;
  lookup: (host: string) => Promise<{ address: string }[]>;
};

const defaultDeps: ImageStoreDeps = {
  put: (path, body, opts) => put(path, body, opts),
  fetch: (input, init) => fetch(input, init),
  lookup: (host) => lookup(host, { all: true }),
};

/** Resolve the host and refuse when any answer is a non-public address. */
export async function hostResolvesPublic(
  url: string,
  resolve: ImageStoreDeps["lookup"] = defaultDeps.lookup,
): Promise<boolean> {
  if (!isAllowedRemoteUrl(url)) return false;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(host) || host.includes(":")) return !isPrivateAddress(host);
  try {
    const answers = await resolve(host);
    return answers.length > 0 && answers.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

async function readLimited(res: Response): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_BYTES) return null;
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function fetchImage(sourceUrl: string, deps: ImageStoreDeps): Promise<{ bytes: Uint8Array; type: string } | null> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = sourceUrl;
  // Redirects are followed by hand so every hop passes the same address check.
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await hostResolvesPublic(url, deps.lookup))) return null;
    const res = await deps.fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
      redirect: "manual",
      signal,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return null;
      try {
        url = new URL(loc, url).toString();
      } catch {
        return null;
      }
      continue;
    }
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!EXT_BY_TYPE[type]) return null;
    const bytes = await readLimited(res);
    if (!bytes || bytes.byteLength === 0) return null;
    return { bytes, type };
  }
  return null;
}

/**
 * Keep our own copy of a picture. Returns the permanent Blob URL, the source unchanged when it
 * already cannot expire, or null on any failure (callers keep the old URL).
 */
export async function copyImageToBlob(
  sourceUrl: string,
  linkId: string,
  deps: ImageStoreDeps = defaultDeps,
): Promise<string | null> {
  try {
    if (needsNoCopy(sourceUrl)) return sourceUrl;
    if (deps === defaultDeps && !process.env.BLOB_READ_WRITE_TOKEN) return null;
    const img = await fetchImage(sourceUrl, deps);
    if (!img) return null;
    const hash = createHash("sha1").update(sourceUrl).digest("hex");
    const path = `links/${linkId}/${hash}.${EXT_BY_TYPE[img.type]}`;
    const blob = await deps.put(path, new Blob([img.bytes as BlobPart], { type: img.type }), {
      access: "public",
      contentType: img.type,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return blob.url;
  } catch {
    return null;
  }
}
