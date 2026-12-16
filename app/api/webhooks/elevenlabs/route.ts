import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { links } from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WebhookMetadata = { linkId?: unknown } | string | null | undefined;

type TranscriptionEvent = {
  type: "speech_to_text_transcription";
  data: {
    request_id: string;
    webhook_metadata?: WebhookMetadata;
    transcription?: { text?: unknown };
  };
};

type ErrorEvent = {
  type: "webhook_error";
  request_id: string;
  error_message?: unknown;
  webhook_metadata?: WebhookMetadata;
};

function metadataLinkId(metadata: WebhookMetadata) {
  if (typeof metadata === "string") {
    try {
      return metadataLinkId(JSON.parse(metadata) as WebhookMetadata);
    } catch {
      return null;
    }
  }
  return metadata && typeof metadata === "object" && typeof metadata.linkId === "string"
    ? metadata.linkId
    : null;
}

function transcriptUrl(request: Request, id: string) {
  return new URL(`/links/${encodeURIComponent(id)}/transcript`, request.url).toString();
}

export async function POST(request: Request) {
  const secret = process.env.ELEVENLABS_WEBHOOK_SECRET?.trim();
  const signature = request.headers.get("elevenlabs-signature");
  if (!secret || !signature) {
    return NextResponse.json({ error: "Webhook authentication is not configured." }, { status: 401 });
  }

  const rawBody = await request.text();
  let event: TranscriptionEvent | ErrorEvent;
  try {
    const elevenLabs = new ElevenLabsClient();
    event = await elevenLabs.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  if (event.type === "speech_to_text_transcription") {
    const id = metadataLinkId(event.data.webhook_metadata);
    const text = event.data.transcription?.text;
    if (!id || typeof text !== "string" || !text.trim()) {
      return NextResponse.json({ error: "Invalid transcription payload." }, { status: 400 });
    }

    await db
      .update(links)
      .set({
        transcriptionStatus: "completed",
        transcriptText: text.trim(),
        transcriptUrl: transcriptUrl(request, id),
        audioUrl: null,
        transcriptionError: null,
        transcriptionCompletedAt: new Date(),
      })
      .where(and(eq(links.id, id), eq(links.transcriptionJobId, event.data.request_id)));
  } else if (event.type === "webhook_error") {
    const id = metadataLinkId(event.webhook_metadata);
    if (!id) {
      return NextResponse.json({ error: "Invalid error payload." }, { status: 400 });
    }

    const message = typeof event.error_message === "string" && event.error_message.trim()
      ? event.error_message.trim()
      : "ElevenLabs transcription failed.";
    await db
      .update(links)
      .set({
        transcriptionStatus: "failed",
        transcriptionError: message,
        transcriptionCompletedAt: new Date(),
      })
      .where(and(eq(links.id, id), eq(links.transcriptionJobId, event.request_id)));
  }

  return NextResponse.json({ received: true });
}
