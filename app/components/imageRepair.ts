"use client";

import { useEffect, useRef } from "react";
import { shouldCopyWhileAlive } from "@/lib/image-hosts";

// One call per link per page session, at most two in flight. The server route copies the picture to
// our own storage (or re-reads the page for a fresh one) and returns the updated link.
// A link the server could not repair is remembered in localStorage (linkId -> time) and skipped for a
// day, so reloads do not keep hitting Instagram/Facebook for pictures that cannot be fetched.
const MAX_IN_FLIGHT = 2;
const FAIL_KEY = "lv-image-repair-failed";
export const FAIL_TTL_MS = 24 * 60 * 60 * 1000;

function readFailures(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(FAIL_KEY) ?? "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function recentlyFailed(linkId: string): boolean {
  const at = readFailures()[linkId];
  return typeof at === "number" && Date.now() - at < FAIL_TTL_MS;
}

function rememberFailure(linkId: string) {
  try {
    const now = Date.now();
    const all = readFailures();
    all[linkId] = now;
    for (const k of Object.keys(all)) if (now - all[k] >= FAIL_TTL_MS) delete all[k]; // drop expired entries
    localStorage.setItem(FAIL_KEY, JSON.stringify(all));
  } catch {
    // storage unavailable (private mode, quota): fall back to the in-memory set only
  }
}

function forgetFailure(linkId: string) {
  try {
    const all = readFailures();
    if (linkId in all) {
      delete all[linkId];
      localStorage.setItem(FAIL_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
}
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
      forgetFailure(linkId);
    } else if (res.status !== 401) {
      rememberFailure(linkId); // 422 nothing fetchable, 504 too slow, 404 gone: do not retry for a day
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
  if (recentlyFailed(linkId)) return;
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
