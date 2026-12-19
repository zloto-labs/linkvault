import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { links } from "@/lib/schema";
import { copyImageToBlob } from "@/lib/image-store";
import { isBlobUrl } from "@/lib/image-hosts";
import { fetchOgData } from "@/lib/og-meta";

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

  let next: string | null = null;
  if (current) {
    const copied = await copyImageToBlob(current, link.id);
    if (copied && copied !== current) next = copied;
  }
  if (!next) {
    const og = await fetchOgData(link.url).catch(() => null);
    if (og?.image && og.image !== current) {
      const copied = await copyImageToBlob(og.image, link.id);
      // A permanent host (YouTube) comes back unchanged and is still a valid replacement.
      if (copied) next = copied;
    }
  }
  if (!next) {
    return NextResponse.json({ error: "No picture could be fetched" }, { status: 422 });
  }

  const updated = await db.update(links).set({ metaImage: next }).where(eq(links.id, id)).returning();
  return NextResponse.json({ link: updated[0] ?? { ...link, metaImage: next } });
}
