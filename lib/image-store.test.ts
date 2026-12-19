import test from "node:test";
import http from "node:http";
import assert from "node:assert/strict";
import {
  isAllowedRemoteUrl,
  isBlobUrl,
  isExpiringImageUrl,
  isPermanentImageUrl,
  isPrivateAddress,
  needsNoCopy,
  shouldCopyWhileAlive,
} from "./image-hosts.ts";
import {
  copyImageToBlob,
  coverPath,
  deleteLinkImages,
  hostResolvesPublic,
  pinnedGet,
  resolvePublicAddress,
  sniffImageType,
  type ImageStoreDeps,
} from "./image-store.ts";
import { findRepairImage, type RepairDeps } from "./image-repair.ts";
import { isGenericSiteImage, isLoginUrl, looksLikeLoginWall, shouldRejectRefreshImage } from "./login-wall.ts";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const AVIF = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

test("Blob and YouTube thumbnail hosts are never copied", () => {
  assert.equal(isBlobUrl("https://abc123.public.blob.vercel-storage.com/links/x/y.jpg"), true);
  assert.equal(isBlobUrl("https://public.blob.vercel-storage.com.evil.com/a.jpg"), false);
  assert.equal(isBlobUrl("https://evilpublic.blob.vercel-storage.com.example/a.jpg"), false);
  assert.equal(isPermanentImageUrl("https://i.ytimg.com/vi/abc/maxresdefault.jpg"), true);
  assert.equal(isPermanentImageUrl("https://img.youtube.com/vi/abc/0.jpg"), true);
  assert.equal(isPermanentImageUrl("https://ytimg.com.evil.com/a.jpg"), false);
  assert.equal(needsNoCopy("https://i.ytimg.com/vi/abc/0.jpg"), true);
  assert.equal(needsNoCopy("https://scontent.cdninstagram.com/a.jpg"), false);
  assert.equal(needsNoCopy(null), false);
  assert.equal(needsNoCopy("not a url"), false);
});

test("expiring CDN hosts are recognised", () => {
  for (const u of [
    "https://scontent-iad3-1.cdninstagram.com/v/t51/a.jpg?oe=1",
    "https://scontent.fcdn.fbcdn.net/a.jpg",
    "https://external-iad.fbcdn.net/a.jpg",
    "https://www.facebook.com/a.jpg",
    "https://www.threads.com/a.jpg",
    "https://pbs.twimg.com/media/a.jpg",
    "https://x.com/a.jpg",
    "https://twitter.com/a.jpg",
  ]) {
    assert.equal(isExpiringImageUrl(u), true, u);
  }
  assert.equal(isExpiringImageUrl("https://example.com/a.jpg"), false);
  assert.equal(isExpiringImageUrl("https://notx.com/a.jpg"), false);
  assert.equal(isExpiringImageUrl("https://i.ytimg.com/a.jpg"), false);
  assert.equal(shouldCopyWhileAlive("https://pbs.twimg.com/a.jpg"), true);
  assert.equal(shouldCopyWhileAlive("https://abc.public.blob.vercel-storage.com/a.jpg"), false);
  assert.equal(shouldCopyWhileAlive(null), false);
});

test("SSRF guard refuses private, loopback and link-local addresses", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "::", "fe80::1", "fc00::1", "fd12::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "[::1]"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  // only 192.0.0.0/24 and 192.0.2.0/24 are special inside 192.0.0.0/16
  for (const ip of ["192.0.0.1", "192.0.2.5", "::ffff:192.0.2.5", "64:ff9b::7f00:1", "64:ff9b::10.0.0.1", "0064:ff9b::1", "2002:7f00:1::", "2002::1", "fec0::1", "feff::1"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ["192.0.1.1", "192.0.3.9", "192.1.0.1", "8.8.8.8", "172.32.0.1", "93.184.216.34", "2606:4700:4700::1111", "2001:db8::1", "64:ff9a::1"]) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
  for (const ip of ["8.8.8.8", "172.32.0.1", "93.184.216.34", "2606:4700:4700::1111"]) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test("only plain public http(s) URLs pass the shape check", () => {
  assert.equal(isAllowedRemoteUrl("https://example.com/a.jpg"), true);
  assert.equal(isAllowedRemoteUrl("http://example.com:80/a.jpg"), true);
  for (const u of ["ftp://example.com/a", "file:///etc/passwd", "javascript:1", "https://localhost/a", "https://foo.localhost/a", "https://printer.local/a", "http://127.0.0.1/a", "http://169.254.169.254/latest", "http://[::1]/a", "https://example.com:8443/a", "https://u:p@example.com/a", "nonsense"]) {
    assert.equal(isAllowedRemoteUrl(u), false, u);
  }
});

test("a name is refused when any DNS answer is private", async () => {
  assert.equal(await hostResolvesPublic("https://ok.test/a.jpg", async () => [{ address: "93.184.216.34" }]), true);
  assert.equal(await hostResolvesPublic("https://bad.test/a.jpg", async () => [{ address: "93.184.216.34" }, { address: "10.0.0.5" }]), false);
  assert.equal(await hostResolvesPublic("https://gone.test/a.jpg", async () => { throw new Error("ENOTFOUND"); }), false);
  assert.equal(await hostResolvesPublic("https://x.test/a.jpg", async () => []), false);
});

function deps(over: Partial<ImageStoreDeps> & { puts?: string[] } = {}): ImageStoreDeps {
  return {
    put: async (path) => {
      over.puts?.push(path);
      return { url: `https://abc.public.blob.vercel-storage.com/${path}` };
    },
    list: async () => [],
    del: async () => {},
    fetch: async () => new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } }),
    lookup: async () => [{ address: "93.184.216.34" }],
    ...over,
  };
}

test("copy skips Blob and YouTube sources without touching put", async () => {
  const puts: string[] = [];
  const d = deps({ puts, fetch: async () => { throw new Error("must not fetch"); } });
  assert.equal(await copyImageToBlob("https://i.ytimg.com/vi/a/0.jpg", "L1", d), "https://i.ytimg.com/vi/a/0.jpg");
  assert.equal(await copyImageToBlob("https://abc.public.blob.vercel-storage.com/x.jpg", "L1", d), "https://abc.public.blob.vercel-storage.com/x.jpg");
  assert.deepEqual(puts, []);
});

test("copy stores an image at a deterministic path and returns the Blob URL", async () => {
  const puts: string[] = [];
  const url = await copyImageToBlob("https://pbs.twimg.com/a.jpg?sig=1", "L1", deps({ puts }));
  assert.equal(puts.length, 1);
  assert.equal(puts[0], "links/L1/cover.jpg");
  assert.match(url ?? "", /^https:\/\/abc\.public\.blob\.vercel-storage\.com\/links\/L1\/cover\.jpg\?v=[0-9a-f]{10}$/);
  const again: string[] = [];
  const url2 = await copyImageToBlob("https://pbs.twimg.com/b.jpg?sig=2", "L1", deps({ puts: again }));
  assert.deepEqual(again, puts); // same fixed path for the same link, whatever the source
  assert.equal(url2, url); // same bytes, same version suffix
  const png = await copyImageToBlob("https://pbs.twimg.com/c", "L1", deps({ fetch: async () => new Response(PNG, { headers: { "content-type": "image/png" } }) }));
  assert.match(png ?? "", /cover\.png\?v=/);
  assert.notEqual(png?.split("?v=")[1], url?.split("?v=")[1]);
});

test("copy returns null for non-images, SVG, oversize, private targets, bad redirects and put failures", async () => {
  const puts: string[] = [];
  const lying = deps({ puts, fetch: async () => new Response("<html>not an image", { headers: { "content-type": "image/png" } }) });
  assert.equal(await copyImageToBlob("https://example.com/liar.png", "L", lying), null); // bad magic bytes
  const html = deps({ puts, fetch: async () => new Response("<html>", { headers: { "content-type": "text/html" } }) });
  assert.equal(await copyImageToBlob("https://example.com/a", "L", html), null);
  const svg = deps({ puts, fetch: async () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }) });
  assert.equal(await copyImageToBlob("https://example.com/a.svg", "L", svg), null);
  const big = deps({ puts, fetch: async () => new Response(new Uint8Array(6 * 1024 * 1024), { headers: { "content-type": "image/png" } }) });
  assert.equal(await copyImageToBlob("https://example.com/a.png", "L", big), null);
  assert.equal(await copyImageToBlob("http://169.254.169.254/a.png", "L", deps({ puts })), null);
  const priv = deps({ puts, lookup: async () => [{ address: "10.0.0.1" }] });
  assert.equal(await copyImageToBlob("https://example.com/a.png", "L", priv), null);
  const redirect = deps({ puts, fetch: async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret.png" } }) });
  assert.equal(await copyImageToBlob("https://example.com/a.png", "L", redirect), null);
  const notFound = deps({ puts, fetch: async () => new Response("", { status: 404 }) });
  assert.equal(await copyImageToBlob("https://example.com/a.png", "L", notFound), null);
  const putFails = deps({ put: async () => { throw new Error("blob down"); } });
  assert.equal(await copyImageToBlob("https://example.com/a.png", "L", putFails), null);
  assert.deepEqual(puts, []);
});

test("coverPath is one fixed path per link", () => {
  assert.equal(coverPath("abc", "jpg"), "links/abc/cover.jpg");
  assert.equal(coverPath("abc", "webp"), "links/abc/cover.webp");
  assert.notEqual(coverPath("abc", "jpg"), coverPath("abd", "jpg"));
});

test("magic bytes decide the real format", () => {
  assert.deepEqual(sniffImageType(JPEG), { type: "image/jpeg", ext: "jpg" });
  assert.deepEqual(sniffImageType(PNG), { type: "image/png", ext: "png" });
  assert.deepEqual(sniffImageType(GIF), { type: "image/gif", ext: "gif" });
  assert.deepEqual(sniffImageType(WEBP), { type: "image/webp", ext: "webp" });
  assert.deepEqual(sniffImageType(AVIF), { type: "image/avif", ext: "avif" });
  assert.equal(sniffImageType(new Uint8Array([1, 2, 3])), null);
  assert.equal(sniffImageType(new TextEncoder().encode("<svg xmlns=''/>")), null);
  assert.equal(sniffImageType(new Uint8Array([0xff, 0xd8])), null);
  assert.equal(sniffImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])), null); // RIFF WAVE
});

test("the stored extension follows the real bytes, not the claimed type", async () => {
  const puts: string[] = [];
  const d = deps({ puts, fetch: async () => new Response(PNG, { headers: { "content-type": "image/jpeg" } }) });
  assert.match((await copyImageToBlob("https://example.com/a.jpg", "L", d)) ?? "", /cover\.png\?v=/);
  assert.deepEqual(puts, ["links/L/cover.png"]);
});

test("replacing a picture with another extension deletes the old blob; same extension keeps the file", async () => {
  const deleted: string[][] = [];
  const existing = [
    { url: "https://x.public.blob.vercel-storage.com/links/L/cover.jpg", pathname: "links/L/cover.jpg" },
    { url: "https://x.public.blob.vercel-storage.com/links/L/0123abcd.png", pathname: "links/L/0123abcd.png" },
  ];
  const prefixes: string[] = [];
  const d = deps({
    list: async (p) => { prefixes.push(p); return existing; },
    del: async (urls) => { deleted.push(urls); },
    fetch: async () => new Response(PNG, { headers: { "content-type": "image/png" } }),
  });
  await copyImageToBlob("https://example.com/a.png", "L", d);
  assert.deepEqual(prefixes, ["links/L/"]);
  assert.deepEqual(deleted, [[existing[0].url, existing[1].url]]); // new path is cover.png: both old ones go
  const deleted2: string[][] = [];
  const same = deps({ list: async () => [existing[0]], del: async (u) => { deleted2.push(u); } });
  await copyImageToBlob("https://example.com/a.jpg", "L", same);
  assert.deepEqual(deleted2, []);
  // a failing sweep never fails the copy
  const sweepFails = deps({ list: async () => { throw new Error("list down"); } });
  assert.match((await copyImageToBlob("https://example.com/a.jpg", "L", sweepFails)) ?? "", /cover\.jpg/);
});

test("deleting a link removes every blob under its prefix", async () => {
  const deleted: string[][] = [];
  const all = [{ url: "u1", pathname: "links/L/cover.jpg" }, { url: "u2", pathname: "links/L/old.png" }];
  await deleteLinkImages("L", deps({ list: async () => all, del: async (u) => { deleted.push(u); } }));
  assert.deepEqual(deleted, [["u1", "u2"]]);
  const none: string[][] = [];
  await deleteLinkImages("L", deps({ list: async () => [], del: async (u) => { none.push(u); } }));
  assert.deepEqual(none, []);
});

test("the connection is pinned to the validated address (DNS rebinding)", async () => {
  let lookups = 0;
  const seen: string[] = [];
  const d = deps({
    // first answer is public; a later lookup would be private: the fetch must use the first one
    lookup: async () => (++lookups === 1 ? [{ address: "93.184.216.34" }] : [{ address: "10.0.0.1" }]),
    fetch: async (_url, _init, address) => {
      seen.push(address);
      return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
    },
  });
  assert.ok(await copyImageToBlob("https://rebind.example/a.jpg", "L", d));
  assert.deepEqual(seen, ["93.184.216.34"]);
  assert.equal(lookups, 1);
  assert.equal(await resolvePublicAddress("http://8.8.8.8/a.png"), "8.8.8.8");
  assert.equal(await resolvePublicAddress("http://10.0.0.1/a.png"), null);
  // each redirect hop is resolved and pinned on its own
  const hops: string[] = [];
  const answers: Record<string, string> = { "a.test": "93.184.216.34", "b.test": "8.8.4.4" };
  const redirecting = deps({
    lookup: async (h) => [{ address: answers[h] }],
    fetch: async (url, _i, address) => {
      hops.push(`${new URL(url).hostname}@${address}`);
      return url.includes("a.test")
        ? new Response(null, { status: 302, headers: { location: "https://b.test/x.jpg" } })
        : new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
    },
  });
  assert.ok(await copyImageToBlob("https://a.test/x.jpg", "L", redirecting));
  assert.deepEqual(hops, ["a.test@93.184.216.34", "b.test@8.8.4.4"]);
});

test("login walls and generic site pictures are recognised", () => {
  const link = "https://www.instagram.com/p/ABC123/";
  assert.equal(isLoginUrl("https://www.instagram.com/accounts/login/?next=/p/ABC123/"), true);
  assert.equal(isLoginUrl("https://www.facebook.com/login.php"), true);
  assert.equal(isLoginUrl("https://www.facebook.com/loginfoo/x"), false);
  assert.equal(isLoginUrl("https://www.facebook.com/login/?next=x"), true);
  assert.equal(isLoginUrl("https://www.facebook.com/checkpoint/1501092823525282/"), true);
  assert.equal(looksLikeLoginWall({ linkUrl: link, finalUrl: "https://www.instagram.com/accounts/login/?next=%2Fp%2FABC123%2F" }), true);
  assert.equal(looksLikeLoginWall({ linkUrl: link, finalUrl: "https://www.facebook.com/checkpoint/123" }), true);
  assert.equal(looksLikeLoginWall({ linkUrl: link, finalUrl: link, ogUrl: "https://www.instagram.com/accounts/login/" }), true);
  assert.equal(looksLikeLoginWall({ linkUrl: link, finalUrl: link, canonical: "https://www.instagram.com/accounts/login/" }), true);
  assert.equal(looksLikeLoginWall({ linkUrl: link, finalUrl: link, ogUrl: link, canonical: "https://instagram.com/p/ABC123" }), false);
  assert.equal(looksLikeLoginWall({ linkUrl: link, finalUrl: null }), false);
  // a link that is itself a login URL is not judged by that
  assert.equal(looksLikeLoginWall({ linkUrl: "https://example.com/login", finalUrl: "https://example.com/login", ogUrl: "https://example.com/login" }), false);
  for (const u of [
    "https://static.cdninstagram.com/rsrc.php/v3/yz/r/abc.png",
    "https://www.facebook.com/images/fb_icon_325x325.png",
    "https://static.xx.fbcdn.net/rsrc.php/v3/y4/r/x.png",
    "https://abs.twimg.com/responsive-web/client-web/icon-ios.png",
    "https://www.threads.com/static/images/og.png",
  ]) {
    assert.equal(isGenericSiteImage(u), true, u);
  }
  for (const u of ["https://scontent.cdninstagram.com/v/t51/a.jpg", "https://pbs.twimg.com/media/a.jpg", "https://scontent.xx.fbcdn.net/v/a.jpg", "not a url", ""]) {
    assert.equal(isGenericSiteImage(u), false, u);
  }
  assert.equal(isGenericSiteImage(null), false);
});

function repairDeps(over: Partial<RepairDeps> = {}): RepairDeps & { copied: string[] } {
  const copied: string[] = [];
  return {
    copied,
    copy: async (src) => { copied.push(src); return `https://b.public.blob.vercel-storage.com/links/L/cover.jpg?v=1`; },
    fetchOg: async () => ({ image: "https://scontent.cdninstagram.com/new.jpg", finalUrl: "https://www.instagram.com/p/A/" }),
    ...over,
  };
}
const LINK = { url: "https://www.instagram.com/p/A/", metaImage: "https://scontent.cdninstagram.com/old.jpg" };

test("repair: login wall and generic pictures are failures and are never copied", async () => {
  const wall = repairDeps({
    copy: async (src) => { wall.copied.push(src); return src.includes("old") ? null : "BLOB"; },
    fetchOg: async () => ({ image: "https://scontent.cdninstagram.com/logo.jpg", finalUrl: "https://www.instagram.com/accounts/login/?next=/p/A/" }),
  });
  const r1 = await findRepairImage(LINK, wall, new AbortController().signal);
  assert.deepEqual(r1, { ok: false, reason: "login-wall" });
  assert.deepEqual(wall.copied, [LINK.metaImage]); // only the stored picture was tried
  const generic = repairDeps({
    copy: async (src) => { generic.copied.push(src); return src.includes("old") ? null : "BLOB"; },
    fetchOg: async () => ({ image: "https://static.cdninstagram.com/rsrc.php/v3/x.png", finalUrl: LINK.url }),
  });
  assert.deepEqual(await findRepairImage(LINK, generic, new AbortController().signal), { ok: false, reason: "generic" });
  assert.deepEqual(generic.copied, [LINK.metaImage]);
});

test("repair: stored picture still alive is copied; a fresh og:image is the fallback", async () => {
  const d = repairDeps();
  assert.deepEqual(await findRepairImage(LINK, d, new AbortController().signal), { ok: true, image: "https://b.public.blob.vercel-storage.com/links/L/cover.jpg?v=1" });
  assert.deepEqual(d.copied, [LINK.metaImage]);
  const fallback = repairDeps({
    copy: async (src) => (src.includes("old") ? null : "BLOB2"),
  });
  assert.deepEqual(await findRepairImage(LINK, fallback, new AbortController().signal), { ok: true, image: "BLOB2" });
  const none = repairDeps({ copy: async () => null, fetchOg: async () => null });
  assert.deepEqual(await findRepairImage(LINK, none, new AbortController().signal), { ok: false, reason: "none" });
});

test("repair: one overall deadline cuts every step", async () => {
  // a slow host that only gives up when the shared signal aborts
  const hang = (sig: AbortSignal) => new Promise<never>((_, rej) => sig.addEventListener("abort", () => rej(new Error("aborted"))));
  const deadline = AbortSignal.timeout(60);
  const t0 = Date.now();
  const slow = repairDeps({ copy: (_s, sig) => hang(sig), fetchOg: (_u, sig) => hang(sig) });
  assert.deepEqual(await findRepairImage(LINK, slow, deadline), { ok: false, reason: "timeout" });
  assert.ok(Date.now() - t0 < 1000);
  // already expired before the og step: no further network
  const ac = new AbortController();
  let ogCalls = 0;
  const expired = repairDeps({ copy: async () => { ac.abort(); return null; }, fetchOg: async () => { ogCalls++; return null; } });
  assert.deepEqual(await findRepairImage(LINK, expired, ac.signal), { ok: false, reason: "timeout" });
  assert.equal(ogCalls, 0);
});

test("pinnedGet connects to the given address while keeping the real Host header", async () => {
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "image/png");
    res.setHeader("x-host", String(req.headers.host));
    res.end(Buffer.from(PNG));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  try {
    // "pinned.invalid" does not resolve anywhere: only the pinned address can make this work
    const res = await pinnedGet(`http://pinned.invalid:${port}/a.png`, { headers: {}, signal: AbortSignal.timeout(3000) }, "127.0.0.1");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-host"), `pinned.invalid:${port}`);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), PNG);
  } finally {
    server.close();
  }
});

test("a status outside 200-599 rejects cleanly instead of throwing", async () => {
  const server = http.createServer((_req, res) => {
    res.statusCode = 999;
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  try {
    await assert.rejects(
      pinnedGet(`http://pinned.invalid:${port}/a.png`, { headers: {}, signal: AbortSignal.timeout(3000) }, "127.0.0.1"),
    );
  } finally {
    server.close();
  }
});

test("an IPv4 answer is preferred over IPv6, and every answer is still validated", async () => {
  const lk = (a: { address: string; family: number }[]) => async () => a;
  assert.equal(
    await resolvePublicAddress("https://example.com/a.png", lk([{ address: "2606:2800:220:1::1", family: 6 }, { address: "93.184.216.34", family: 4 }])),
    "93.184.216.34",
  );
  assert.equal(
    await resolvePublicAddress("https://example.com/a.png", lk([{ address: "2606:2800:220:1::1", family: 6 }])),
    "2606:2800:220:1::1",
  );
  assert.equal(
    await resolvePublicAddress("https://example.com/a.png", lk([{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }])),
    null,
  );
});

test("refresh: generic logos and login walls are rejected, real pictures pass", () => {
  const link = "https://www.instagram.com/p/abc/";
  assert.equal(shouldRejectRefreshImage({ linkUrl: link, image: "https://static.cdninstagram.com/rsrc.php/logo.png" }), true);
  assert.equal(
    shouldRejectRefreshImage({ linkUrl: link, image: "https://cdn.example.com/x.jpg", finalUrl: "https://www.instagram.com/accounts/login/" }),
    true,
  );
  assert.equal(shouldRejectRefreshImage({ linkUrl: link, image: "https://cdn.example.com/x.jpg", finalUrl: link }), false);
});
