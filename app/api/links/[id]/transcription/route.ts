import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { links } from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

const TERMINAL_STATUSES = new Set(["completed", "failed", "error", "cancelled"]);

function isYouTubeUrl(url: string) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return host === "youtube.com" || host === "youtu.be" || host.endsWith(".youtube.com");
  } catch {
    return false;
  }
}

function elevenLabsConfig() {
  return {
    apiKey: process.env.ELEVENLABS_API_KEY?.trim() || null,
    webhookId: process.env.ELEVENLABS_STT_WEBHOOK_ID?.trim() || null,
  };
}

function errorMessage(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.trim()
  ) {
    return error.message.trim();
  }
  return "ElevenLabs could not start the transcription.";
}

async function getLink(id: string) {
  const rows = await db.select().from(links).where(eq(links.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const link = await getLink(id);
  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }
  if (!isYouTubeUrl(link.url)) {
    return NextResponse.json(
      { error: "Transcription is currently available for YouTube video links only." },
      { status: 400 },
    );
  }

  if (link.transcriptionStatus === "completed" && link.transcriptText) {
    return NextResponse.json({ link });
  }
  if (link.transcriptionJobId && !TERMINAL_STATUSES.has(link.transcriptionStatus)) {
    return NextResponse.json({ link }, { status: 202 });
  }

  const { apiKey, webhookId } = elevenLabsConfig();
  if (!apiKey || !webhookId) {
    return NextResponse.json(
      { error: "ElevenLabs transcription is not configured." },
      { status: 503 },
    );
  }

  try {
    const elevenLabs = new ElevenLabsClient({ apiKey });
    const job = await elevenLabs.speechToText.convert({
      modelId: "scribe_v3",
      sourceUrl: link.url,
      languageCode: "he",
      webhook: true,
      webhookId,
      webhookMetadata: { linkId: id },
    });

    const updated = await db
      .update(links)
      .set({
        transcriptionStatus: "pending",
        transcriptionJobId: job.requestId,
        transcriptText: null,
        transcriptUrl: null,
        audioUrl: null,
        transcriptionError: null,
        transcriptionRequestedAt: new Date(),
        transcriptionCompletedAt: null,
      })
      .where(eq(links.id, id))
      .returning();

    return NextResponse.json({ link: updated[0], job }, { status: 202 });
  } catch (error) {
    const message = errorMessage(error);
    const updated = await db
      .update(links)
      .set({
        transcriptionStatus: "failed",
        transcriptionError: message,
        transcriptionRequestedAt: new Date(),
        transcriptionCompletedAt: new Date(),
      })
      .where(eq(links.id, id))
      .returning();

    return NextResponse.json(
      { error: message, link: updated[0] ?? link },
      { status: 502 },
    );
  }
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const link = await getLink(id);
  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }
  return NextResponse.json({ link });
}
