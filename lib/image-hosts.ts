// Pure picture-URL helpers (no Node-only imports, so the browser can use them too).

const BLOB_HOST = /(^|\.)public\.blob\.vercel-storage\.com$/;
const PERMANENT_HOSTS = new Set(["i.ytimg.com", "img.youtube.com"]);
// CDNs that sign picture URLs; the signature expires after days.
const EXPIRING_HOSTS =
  /(^|\.)(instagram\.com|cdninstagram\.com|fbcdn\.net|facebook\.com|fbsbx\.com|threads\.(com|net)|twimg\.com|x\.com|twitter\.com)$/;

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isBlobUrl(url: string | null | undefined): boolean {
  const h = url ? hostOf(url) : null;
  return !!h && BLOB_HOST.test(h);
}

export function isPermanentImageUrl(url: string | null | undefined): boolean {
  const h = url ? hostOf(url) : null;
  return !!h && PERMANENT_HOSTS.has(h);
}

/** True when the picture already lives somewhere that does not expire. */
export function needsNoCopy(url: string | null | undefined): boolean {
  return isBlobUrl(url) || isPermanentImageUrl(url);
}

export function isExpiringImageUrl(url: string | null | undefined): boolean {
  const h = url ? hostOf(url) : null;
  return !!h && EXPIRING_HOSTS.test(h);
}

/** Loaded fine from an expiring host and not yet copied: worth copying now, while it still works. */
export function shouldCopyWhileAlive(url: string | null | undefined): boolean {
  return !!url && isExpiringImageUrl(url) && !isBlobUrl(url);
}

function ipv4Private(a: number, b: number, c = -1): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) || // 192.0.0.0/24 IETF protocol, 192.0.2.0/24 TEST-NET-1
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isNat64(ip: string): boolean {
  const parts = ip.split(":");
  return parseInt(parts[0] || "0", 16) === 0x64 && parseInt(parts[1] || "0", 16) === 0xff9b;
}

/** True for loopback, private, link-local, CGNAT, multicast and unspecified addresses (v4 and v6). */
export function isPrivateAddress(address: string): boolean {
  const ip = address.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return ipv4Private(Number(v4[1]), Number(v4[2]), Number(v4[3]));
  if (!ip.includes(":")) return true; // not an IP at all: refuse
  const mapped = ip.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (mapped) return ipv4Private(Number(mapped[1]), Number(mapped[2]), Number(mapped[3]));
  const mappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    return ipv4Private(hi >> 8, hi & 255, parseInt(mappedHex[2], 16) >> 8);
  }
  if (ip === "::" || ip === "::1") return true;
  const first = parseInt(ip.split(":")[0] || "0", 16);
  return (
    (first & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (first & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (first & 0xffc0) === 0xfec0 || // fec0::/10 site-local (deprecated)
    (first & 0xff00) === 0xff00 || // multicast
    first === 0x2002 || // 2002::/16 6to4 (embeds an arbitrary IPv4)
    (first === 0x64 && isNat64(ip)) || // 64:ff9b::/96 NAT64 (embeds an arbitrary IPv4)
    first === 0 // ::/8 incl. ::x.x.x.x
  );
}

/** Shape check before any network: http(s) only, standard ports, no credentials, no obvious local names. */
export function isAllowedRemoteUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
  // A literal IP is judged right here; names are judged after DNS resolution.
  if (/^[\d.]+$/.test(h) || h.startsWith("[")) return !isPrivateAddress(h);
  return true;
}
