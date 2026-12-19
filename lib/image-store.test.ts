import test from "node:test";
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
import { copyImageToBlob, hostResolvesPublic, type ImageStoreDeps } from "./image-store.ts";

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
    fetch: async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } }),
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
  assert.match(puts[0], /^links\/L1\/[0-9a-f]{40}\.jpg$/);
  assert.equal(url, `https://abc.public.blob.vercel-storage.com/${puts[0]}`);
  const again: string[] = [];
  await copyImageToBlob("https://pbs.twimg.com/a.jpg?sig=1", "L1", deps({ puts: again }));
  assert.deepEqual(again, puts);
});

test("copy returns null for non-images, SVG, oversize, private targets, bad redirects and put failures", async () => {
  const puts: string[] = [];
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
