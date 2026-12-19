import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import { del, list, put } from "@vercel/blob";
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
  /** Lists stored blob URLs under a path prefix. */
  list: (prefix: string) => Promise<{ url: string; pathname: string }[]>;
  del: (urls: string[]) => Promise<void>;
  /** One GET with no redirect following. `address` is the already-checked IP the connection must use. */
  fetch: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }, address: string) => Promise<Response>;
  lookup: (host: string) => Promise<{ address: string; family?: number }[]>;
};

/**
 * GET over node:http(s) with the connection pinned to the address we validated. The URL keeps its
 * hostname, so the Host header and TLS SNI/certificate check are the real ones; only DNS is bypassed,
 * so a second DNS answer (rebinding) can never redirect the request to a private address.
 */
export function pinnedGet(
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
  address: string,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const family = address.includes(":") ? 6 : 4;
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "GET",
        headers: init.headers,
        signal: init.signal,
        lookup: ((_host: string, opts: { all?: boolean }, cb: (...args: unknown[]) => void) => {
          if (opts?.all) cb(null, [{ address, family }]);
          else cb(null, address, family);
        }) as never,
      },
      (res) => {
        try {
          const status = res.statusCode ?? 0;
          const headers = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
            else if (v !== undefined) headers.set(k, v);
          }
          const bodyless = status < 200 || status === 204 || status === 205 || status === 304 || (status >= 300 && status < 400);
          if (bodyless) res.resume();
          resolve(
            new Response(bodyless ? null : (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>), { status, headers }),
          );
        } catch (e) {
          res.destroy();
          reject(e);
        }
      },
    );
    req.on("error", reject);
    req.end();
  });
}

const defaultDeps: ImageStoreDeps = {
  put: (path, body, opts) => put(path, body, opts),
  list: async (prefix) => (await list({ prefix })).blobs.map((b) => ({ url: b.url, pathname: b.pathname })),
  del: (urls) => del(urls),
  fetch: pinnedGet,
  lookup: (host) => lookup(host, { all: true }),
};

/** Resolve the host; returns the address to connect to, or null when any answer is non-public. */
export async function resolvePublicAddress(
  url: string,
  resolve: ImageStoreDeps["lookup"] = defaultDeps.lookup,
): Promise<string | null> {
  if (!isAllowedRemoteUrl(url)) return null;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(host) || host.includes(":")) return isPrivateAddress(host) ? null : host;
  try {
    const answers = await resolve(host);
    if (answers.length === 0 || !answers.every((a) => !isPrivateAddress(a.address))) return null;
    return (answers.find((a) => a.family === 4) ?? answers[0]).address;
  } catch {
    return null;
  }
}

/** Resolve the host and refuse when any answer is a non-public address. */
export async function hostResolvesPublic(
  url: string,
  resolve: ImageStoreDeps["lookup"] = defaultDeps.lookup,
): Promise<boolean> {
  return (await resolvePublicAddress(url, resolve)) !== null;
}

/** The format the bytes really are (magic numbers), or null. Never trust the Content-Type alone. */
export function sniffImageType(b: Uint8Array): { type: string; ext: string } | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return { type: "image/jpeg", ext: "jpg" };
  if (b.length >= 4 && at(0, 0x89, 0x50, 0x4e, 0x47)) return { type: "image/png", ext: "png" };
  if (b.length >= 4 && at(0, 0x47, 0x49, 0x46, 0x38)) return { type: "image/gif", ext: "gif" }; // GIF8
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: "image/webp", ext: "webp" }; // RIFF....WEBP
  if (b.length >= 12 && at(4, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66)) return { type: "image/avif", ext: "avif" }; // ....ftypavif
  return null;
}

/** One fixed path per link, so replacing a picture overwrites instead of piling up files. */
export function coverPath(linkId: string, ext: string): string {
  return `links/${linkId}/cover.${ext}`;
}

export function linkImagePrefix(linkId: string): string {
  return `links/${linkId}/`;
}

/** Cache-busting suffix for the stored URL: the path no longer changes when the bytes do. */
export function versionOf(bytes: Uint8Array): string {
  return createHash("sha1").update(bytes).digest("hex").slice(0, 10);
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

async function fetchImage(
  sourceUrl: string,
  deps: ImageStoreDeps,
  outer?: AbortSignal,
): Promise<{ bytes: Uint8Array; type: string; ext: string } | null> {
  const own = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const signal = outer ? AbortSignal.any([own, outer]) : own;
  let url = sourceUrl;
  // Redirects are followed by hand so every hop passes the same address check.
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const address = await resolvePublicAddress(url, deps.lookup);
    if (!address) return null;
    const res = await deps.fetch(
      url,
      { headers: { "User-Agent": BROWSER_UA, "Accept-Encoding": "identity", Accept: "image/avif,image/webp,image/*,*/*;q=0.8" }, signal },
      address,
    );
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
    const real = sniffImageType(bytes);
    if (!real) return null;
    return { bytes, type: real.type, ext: real.ext };
  }
  return null;
}

/** Removes every stored blob of a link except `keepPathname`. Best effort. */
async function deleteStale(linkId: string, keepPathname: string | null, deps: ImageStoreDeps) {
  try {
    const all = await deps.list(linkImagePrefix(linkId));
    const stale = all.filter((b) => b.pathname !== keepPathname).map((b) => b.url);
    if (stale.length) await deps.del(stale);
  } catch {
    // leftovers are harmless; the next copy or the link delete sweeps them
  }
}

/** Deletes all of a link's stored pictures (used when the link is deleted). */
export async function deleteLinkImages(linkId: string, deps: ImageStoreDeps = defaultDeps): Promise<void> {
  if (deps === defaultDeps && !process.env.BLOB_READ_WRITE_TOKEN) return;
  await deleteStale(linkId, null, deps);
}

/**
 * Keep our own copy of a picture. Returns the permanent Blob URL, the source unchanged when it
 * already cannot expire, or null on any failure (callers keep the old URL).
 */
export async function copyImageToBlob(
  sourceUrl: string,
  linkId: string,
  deps: ImageStoreDeps = defaultDeps,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    if (needsNoCopy(sourceUrl)) return sourceUrl;
    if (deps === defaultDeps && !process.env.BLOB_READ_WRITE_TOKEN) return null;
    const img = await fetchImage(sourceUrl, deps, signal);
    if (!img) return null;
    const path = coverPath(linkId, img.ext);
    const blob = await deps.put(path, new Blob([img.bytes as BlobPart], { type: img.type }), {
      access: "public",
      contentType: img.type,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    // A different extension than before would leave the old file behind: sweep it.
    await deleteStale(linkId, path, deps);
    return `${blob.url}?v=${versionOf(img.bytes)}`;
  } catch {
    return null;
  }
}
