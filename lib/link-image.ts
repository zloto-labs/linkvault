import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { links } from "@/lib/schema";
import { copyImageToBlob, deleteLinkImages } from "@/lib/image-store";

/**
 * After the response is sent, copy a freshly saved picture to Blob and swap it into the row.
 * The update only applies while the row still holds the same source URL, so a later edit is never overwritten.
 */
export function copyLinkImageAfterResponse(linkId: string, sourceUrl: string | null | undefined) {
  if (!sourceUrl) return;
  after(async () => {
    const blobUrl = await copyImageToBlob(sourceUrl, linkId);
    if (!blobUrl || blobUrl === sourceUrl) return;
    await db
      .update(links)
      .set({ metaImage: blobUrl })
      .where(and(eq(links.id, linkId), eq(links.metaImage, sourceUrl)))
      .catch(() => {});
  });
}

/** After a link is deleted, remove its stored pictures from Blob (everything under links/<id>/). */
export function deleteLinkImagesAfterResponse(linkId: string) {
  after(async () => {
    await deleteLinkImages(linkId).catch(() => {});
  });
}
