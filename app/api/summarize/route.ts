import { NextResponse } from "next/server";
import { fetchOgData } from "@/lib/og-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.url !== "string") {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }

  const data = await fetchOgData(body.url);

  if (!data) {
    return NextResponse.json({
      title: null,
      description: null,
      image: null,
      siteName: null,
      summary: null,
    });
  }

  return NextResponse.json(data);
}
