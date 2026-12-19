import { NextResponse } from "next/server";
import { and, eq, isNull, or } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { links } from "@/lib/schema";
import { copyImageToBlob } from "@/lib/image-store";
import { isBlobUrl } from "@/lib/image-hosts";
import { fetchOgData } from "@/lib/og-meta";
import { findRepairImage, REPAIR_BUDGET_MS } from "@/lib/image-repair";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

// Repairs one link's picture: copies the stored picture to Blob while it still loads, or re-reads the
// page's og:image and copies that. One link per call. (Links have no owner column: this is a single
// shared library, so "owner" means any signed-in user.)
export async function POST(_req: Request, { params }: Ctx) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const rows = await db.select().from(links).where(eq(links.id, id)).limit(1);
  const link = rows[0];
  if (!link) return NextResponse.json({ error: "Link not found" }, { status: 404 });

  const current = link.metaImage;
  if (isBlobUrl(current)) return NextResponse.json({ link });

  // One deadline for the whole call, below maxDuration, so a slow host answers 504 instead of Vercel's timeout.
  const signal = AbortSignal.timeout(REPAIR_BUDGET_MS);
  const result = await findRepairImage(
    link,
    {
      copy: (src, sig) => copyImageToBlob(src, link.id, undefined, sig),
      fetchOg: (url, sig) => fetchOgData(url, sig),
    },
    signal,
  );
  if (!result.ok) {
    if (result.reason === "timeout") return NextResponse.json({ error: "Timed out" }, { status: 504 });
    return NextResponse.json({ error: "No picture could be fetched", reason: result.reason }, { status: 422 });
  }

  // Only write while the row still holds the picture we started from: an edit made meanwhile wins.
  const holdsStart = current === null ? isNull(links.metaImage) : or(eq(links.metaImage, current), isNull(links.metaImage));
  const updated = await db
    .update(links)
    .set({ metaImage: result.image })
    .where(and(eq(links.id, id), holdsStart))
    .returning();
  if (updated[0]) return NextResponse.json({ link: updated[0] });

  const fresh = await db.select().from(links).where(eq(links.id, id)).limit(1);
  if (!fresh[0]) return NextResponse.json({ error: "Link not found" }, { status: 404 });
  return NextResponse.json({ link: fresh[0] });
}
