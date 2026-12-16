import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function compile(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const routeSource = compile("../app/api/links/[id]/transcription/route.ts");
const webhookSource = compile("../app/api/webhooks/elevenlabs/route.ts");

function routeHarness({ status = "idle", text = null, job = null, providerError = null } = {}) {
  let link = {
    id: "test",
    url: "https://youtu.be/abcdefghijk",
    transcriptionStatus: status,
    transcriptText: text,
    transcriptionJobId: job,
  };
  const calls = [];
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [link] }) }) }),
    update: () => ({
      set: (fields) => ({
        where: () => ({
          returning: async () => {
            link = { ...link, ...fields };
            return [link];
          },
        }),
      }),
    }),
  };
  class ElevenLabsClient {
    speechToText = {
      convert: async (request) => {
        calls.push(request);
        if (providerError) throw providerError;
        return { requestId: "eleven-job", message: "accepted" };
      },
    };
  }
  const modules = {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/db": { db },
    "@/lib/schema": { links: { id: "id" } },
    "drizzle-orm": { eq: () => true },
    "@elevenlabs/elevenlabs-js": { ElevenLabsClient },
  };
  const context = {
    exports: {},
    require: (name) => modules[name],
    URL,
    Date,
    Set,
    Response,
    process: { env: { ELEVENLABS_API_KEY: "test-key", ELEVENLABS_STT_WEBHOOK_ID: "webhook-1" } },
  };
  vm.runInNewContext(routeSource, context);
  return {
    post: () => context.exports.POST(
      new Request("https://linkvault.test/api/links/test/transcription"),
      { params: Promise.resolve({ id: "test" }) },
    ),
    calls,
    setEnv: (env) => { context.process.env = env; },
  };
}

test("starts an asynchronous ElevenLabs Scribe v3 job for a YouTube URL", async () => {
  const app = routeHarness();
  const response = await app.post();
  const { link } = await response.json();
  assert.equal(response.status, 202);
  assert.equal(link.transcriptionJobId, "eleven-job");
  assert.equal(link.transcriptionStatus, "pending");
  assert.equal(JSON.stringify(app.calls), JSON.stringify([{
    modelId: "scribe_v3",
    sourceUrl: "https://youtu.be/abcdefghijk",
    languageCode: "he",
    webhook: true,
    webhookId: "webhook-1",
    webhookMetadata: { linkId: "test" },
  }]));
});

test("saved transcripts and active jobs do not start duplicate jobs", async () => {
  for (const options of [
    { status: "completed", text: "existing" },
    { status: "pending", job: "existing-job" },
  ]) {
    const app = routeHarness(options);
    await app.post();
    assert.equal(app.calls.length, 0);
  }
});

test("provider failures are persisted and returned", async () => {
  const app = routeHarness({ providerError: new Error("provider unavailable") });
  const response = await app.post();
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.equal(body.link.transcriptionStatus, "failed");
  assert.equal(body.link.transcriptionError, "provider unavailable");
});

test("missing API or webhook configuration does not call the paid provider", async () => {
  for (const env of [
    { ELEVENLABS_STT_WEBHOOK_ID: "webhook-1" },
    { ELEVENLABS_API_KEY: "test-key" },
  ]) {
    const app = routeHarness();
    app.setEnv(env);
    const response = await app.post();
    assert.equal(response.status, 503);
    assert.equal(app.calls.length, 0);
  }
});

function webhookHarness(event, { signatureError = null } = {}) {
  const updates = [];
  const db = {
    update: () => ({
      set: (fields) => ({ where: async () => updates.push(fields) }),
    }),
  };
  class ElevenLabsClient {
    webhooks = {
      constructEvent: async () => {
        if (signatureError) throw signatureError;
        return event;
      },
    };
  }
  const modules = {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/db": { db },
    "@/lib/schema": { links: { id: "id", transcriptionJobId: "job" } },
    "drizzle-orm": { and: () => true, eq: () => true },
    "@elevenlabs/elevenlabs-js": { ElevenLabsClient },
  };
  const context = {
    exports: {},
    require: (name) => modules[name],
    URL,
    Date,
    Response,
    JSON,
    process: { env: { ELEVENLABS_WEBHOOK_SECRET: "secret" } },
  };
  vm.runInNewContext(webhookSource, context);
  return {
    post: () => context.exports.POST(new Request("https://linkvault.test/api/webhooks/elevenlabs", {
      method: "POST",
      headers: { "elevenlabs-signature": "signed" },
      body: "{}",
    })),
    updates,
  };
}

test("signed completion webhook stores the transcript", async () => {
  const app = webhookHarness({
    type: "speech_to_text_transcription",
    data: {
      request_id: "eleven-job",
      webhook_metadata: { linkId: "test" },
      transcription: { text: " שלום עולם " },
    },
  });
  const response = await app.post();
  assert.equal(response.status, 200);
  assert.equal(app.updates[0].transcriptionStatus, "completed");
  assert.equal(app.updates[0].transcriptText, "שלום עולם");
  assert.equal(app.updates[0].transcriptUrl, "https://linkvault.test/links/test/transcript");
});

test("signed error webhook marks the matching job failed", async () => {
  const app = webhookHarness({
    type: "webhook_error",
    request_id: "eleven-job",
    webhook_metadata: JSON.stringify({ linkId: "test" }),
    error_message: "source unavailable",
  });
  const response = await app.post();
  assert.equal(response.status, 200);
  assert.equal(app.updates[0].transcriptionStatus, "failed");
  assert.equal(app.updates[0].transcriptionError, "source unavailable");
});

test("invalid webhook signatures are rejected without updating a link", async () => {
  const app = webhookHarness(null, { signatureError: new Error("invalid signature") });
  const response = await app.post();
  assert.equal(response.status, 401);
  assert.equal(app.updates.length, 0);
});

test("completion webhooks require correlation metadata and transcript text", async () => {
  const app = webhookHarness({
    type: "speech_to_text_transcription",
    data: {
      request_id: "eleven-job",
      transcription: { text: "" },
    },
  });
  const response = await app.post();
  assert.equal(response.status, 400);
  assert.equal(app.updates.length, 0);
});
