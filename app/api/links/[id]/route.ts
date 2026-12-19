import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { isValidUrl } from "@/lib/utils";
import { copyLinkImageAfterResponse, deleteLinkImagesAfterResponse } from "@/lib/link-image";
import { isBlobUrl } from "@/lib/image-hosts";
import { shouldRejectRefreshImage } from "@/lib/login-wall";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Body required" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (typeof body.url === "string") {
    if (!isValidUrl(body.url)) {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }
    updates.url = body.url.trim();
    updates.transcriptionStatus = "idle";
    updates.transcriptionJobId = null;
    updates.transcriptText = null;
    updates.transcriptUrl = null;
    updates.audioUrl = null;
    updates.transcriptionError = null;
    updates.transcriptionRequestedAt = null;
    updates.transcriptionCompletedAt = null;
  }
  if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim();
  if (typeof body.summary === "string" || body.summary === null) updates.summary = body.summary;
  const wantsImage = typeof body.metaImage === "string" || body.metaImage === null;
  if (typeof body.checked === "boolean") updates.checked = body.checked;
  if (typeof body.categoryId === "string" || body.categoryId === null) updates.categoryId = body.categoryId;

  // A stored Blob picture is permanent. A client that loaded the link before a repair still holds the
  // old expired URL and sends it back with an edit: ignore that, unless it is the explicit Refresh
  // preview action (refreshImage) asking for a new picture.
  if (wantsImage) {
    const refresh = body.refreshImage === true;
    if (refresh) {
      // Same guard as the repair route: a login wall or a site-wide logo never replaces the stored picture.
      const ctx = body.refreshContext && typeof body.refreshContext === "object" ? body.refreshContext : {};
      const str = (v: unknown) => (typeof v === "string" ? v : null);
      const stored = await db.select({ url: links.url }).from(links).where(eq(links.id, id)).limit(1);
      const linkUrl = typeof updates.url === "string" ? updates.url : stored[0]?.url;
      const reject =
        typeof body.metaImage === "string" &&
        !!linkUrl &&
        shouldRejectRefreshImage({
          linkUrl,
          image: body.metaImage,
          finalUrl: str(ctx.finalUrl),
          ogUrl: str(ctx.ogUrl),
          canonical: str(ctx.canonical),
        });
      if (!reject) updates.metaImage = body.metaImage;
    } else {
      const stored = await db.select({ metaImage: links.metaImage }).from(links).where(eq(links.id, id)).limit(1);
      const keepBlob = isBlobUrl(stored[0]?.metaImage) && !isBlobUrl(body.metaImage);
      if (!keepBlob) updates.metaImage = body.metaImage;
    }
  }

  if (Object.keys(updates).length === 0) {
    if (wantsImage) {
      // Nothing else to change: the ignored picture was the only field. Return the row as it is.
      const row = await db.select().from(links).where(eq(links.id, id)).limit(1);
      if (!row[0]) return NextResponse.json({ error: "Not found" }, { status: 404 });
      return NextResponse.json({ link: row[0] });
    }
    return NextResponse.json({ error: "No updatable fields" }, { status: 400 });
  }

  const updated = await db
    .update(links)
    .set(updates)
    .where(eq(links.id, id))
    .returning();

  if (!updated[0]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (typeof updates.metaImage === "string") {
    copyLinkImageAfterResponse(updated[0].id, updated[0].metaImage);
  }

  return NextResponse.json({ link: updated[0] });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const deleted = await db
    .delete(links)
    .where(eq(links.id, id))
    .returning({ id: links.id });

  if (!deleted[0]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  deleteLinkImagesAfterResponse(deleted[0].id);
  return NextResponse.json({ ok: true });
}
