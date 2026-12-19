"use client";

import { useEffect, useRef } from "react";
import { shouldCopyWhileAlive } from "@/lib/image-hosts";

// One call per link per page session, at most two in flight. The server route copies the picture to
// our own storage (or re-reads the page for a fresh one) and returns the updated link.
const MAX_IN_FLIGHT = 2;
const asked = new Set<string>();
const waiting: string[] = [];
let inFlight = 0;
const listeners = new Set<(linkId: string, metaImage: string) => void>();

export function subscribeImageRepair(fn: (linkId: string, metaImage: string) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

async function run(linkId: string) {
  inFlight++;
  try {
    const res = await fetch(`/api/links/${linkId}/image`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      const metaImage = data?.link?.metaImage;
      if (typeof metaImage === "string") listeners.forEach((fn) => fn(linkId, metaImage));
    }
  } catch {
    // keep the picture as it is; the no-preview tile already covers a broken one
  } finally {
    inFlight--;
    pump();
  }
}

function pump() {
  while (inFlight < MAX_IN_FLIGHT && waiting.length > 0) void run(waiting.shift()!);
}

export function requestImageRepair(linkId: string) {
  if (asked.has(linkId)) return;
  asked.add(linkId);
  waiting.push(linkId);
  pump();
}

/** Wires one picture: repair when it fails, and copy it early when it loads from an expiring host. */
export function useImageRepair(linkId: string, src: string | null, broken: boolean) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (broken) requestImageRepair(linkId);
  }, [broken, linkId]);
  const onLoad = () => {
    if (shouldCopyWhileAlive(src)) requestImageRepair(linkId);
  };
  // A cached picture can finish loading before React attaches onLoad.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && shouldCopyWhileAlive(src)) requestImageRepair(linkId);
  }, [src, linkId]);
  return { imgRef, onLoad };
}
