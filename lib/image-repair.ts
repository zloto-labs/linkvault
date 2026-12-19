// The decision logic of the picture-repair route, free of Next/DB imports so it can be unit-tested.
import { looksLikeLoginWall, isGenericSiteImage } from "./login-wall.ts";

/** One overall budget for a repair call; the route's maxDuration is 30s. */
export const REPAIR_BUDGET_MS = 25_000;

export type RepairDeps = {
  copy: (sourceUrl: string, signal: AbortSignal) => Promise<string | null>;
  fetchOg: (
    url: string,
    signal: AbortSignal,
  ) => Promise<{ image: string | null; finalUrl?: string | null; ogUrl?: string | null; canonical?: string | null } | null>;
};

export type RepairResult =
  | { ok: true; image: string }
  | { ok: false; reason: "timeout" | "none" | "login-wall" | "generic" };

export async function findRepairImage(
  link: { url: string; metaImage: string | null },
  deps: RepairDeps,
  signal: AbortSignal,
): Promise<RepairResult> {
  const current = link.metaImage;
  if (current) {
    const copied = await deps.copy(current, signal).catch(() => null);
    if (copied && copied !== current) return { ok: true, image: copied };
  }
  if (signal.aborted) return { ok: false, reason: "timeout" };

  const og = await deps.fetchOg(link.url, signal).catch(() => null);
  if (signal.aborted) return { ok: false, reason: "timeout" };
  if (!og?.image || og.image === current) return { ok: false, reason: "none" };

  // Instagram/Facebook may answer a datacenter IP with a login page whose og:image is a site logo.
  // Storing that would replace the link's picture with the wrong one, permanently.
  if (looksLikeLoginWall({ linkUrl: link.url, finalUrl: og.finalUrl, ogUrl: og.ogUrl, canonical: og.canonical })) {
    return { ok: false, reason: "login-wall" };
  }
  if (isGenericSiteImage(og.image)) return { ok: false, reason: "generic" };

  const copied = await deps.copy(og.image, signal).catch(() => null);
  if (signal.aborted) return { ok: false, reason: "timeout" };
  // A permanent host (YouTube) comes back unchanged and is still a valid replacement.
  return copied ? { ok: true, image: copied } : { ok: false, reason: "none" };
}
