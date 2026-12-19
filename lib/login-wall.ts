// Decides when a re-fetched page or picture is a login wall or a site-wide placeholder instead of the
// link's own content. Pure, so it is unit-tested without a network.

const LOGIN_PATH = /(^|\/)(accounts\/login|login(?:\.php)?|checkpoint|i\/flow\/login)(\/|$)/i;

function parse(url: string | null | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function isLoginUrl(url: string | null | undefined): boolean {
  const u = parse(url);
  return !!u && LOGIN_PATH.test(u.pathname.replace(/^\//, ""));
}

function hostPath(u: URL): string {
  return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
}

/**
 * True when the page that answered is a login/checkpoint page: the request ended on one, or the page's
 * og:url / canonical points at one that is not the link itself.
 */
export function looksLikeLoginWall(page: {
  linkUrl: string;
  finalUrl?: string | null;
  ogUrl?: string | null;
  canonical?: string | null;
}): boolean {
  const link = parse(page.linkUrl);
  const linkIsLogin = isLoginUrl(page.linkUrl);
  if (!linkIsLogin && isLoginUrl(page.finalUrl)) return true;
  for (const declared of [page.ogUrl, page.canonical]) {
    const d = parse(declared);
    if (!d || !isLoginUrl(declared)) continue;
    if (!link || hostPath(d) !== hostPath(link)) return true;
  }
  return false;
}

// Site-wide pictures served instead of a post's own: logos, default avatars and app-shell assets.
const GENERIC_IMAGES: { host: RegExp; path: RegExp }[] = [
  { host: /(^|\.)static\.cdninstagram\.com$/, path: /^\/rsrc/ },
  { host: /(^|\.)(facebook|threads)\.(com|net)$/, path: /^\/(images\/fb_icon|static\/)/ },
  { host: /(^|\.)static\.xx\.fbcdn\.net$/, path: /^\/rsrc/ },
  { host: /(^|\.)abs\.twimg\.com$/, path: /^\/responsive-web/ },
];

export function isGenericSiteImage(url: string | null | undefined): boolean {
  const u = parse(url);
  if (!u) return false;
  const host = u.hostname.toLowerCase();
  return GENERIC_IMAGES.some((g) => g.host.test(host) && g.path.test(u.pathname));
}

/** Refresh preview: true when the new picture must not replace the stored one. */
export function shouldRejectRefreshImage(input: {
  linkUrl: string;
  image: string | null | undefined;
  finalUrl?: string | null;
  ogUrl?: string | null;
  canonical?: string | null;
}): boolean {
  if (!input.image) return false;
  return (
    isGenericSiteImage(input.image) ||
    looksLikeLoginWall({ linkUrl: input.linkUrl, finalUrl: input.finalUrl, ogUrl: input.ogUrl, canonical: input.canonical })
  );
}
