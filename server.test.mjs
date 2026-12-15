import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createApp } from "./server.mjs";

const app = createApp();
let url;

before(async () => {
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  url = `http://127.0.0.1:${app.address().port}/api/triage`;
});

after(() => new Promise((resolve, reject) => {
  app.close((error) => error ? reject(error) : resolve());
}));

async function post(rawBody) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
  return { status: response.status, body: await response.json() };
}

test("invalid inputs get a 400", async () => {
  for (const raw of ["", "{", "null", "{}", '{"text":null}', '{"text":23}', '{"text":""}', '{"text":"  \\t"}']) {
    assert.deepEqual(await post(raw), { status: 400, body: { status: "invalid_input" } }, raw);
  }
});

test("valid model output gets the exact ready response", async () => {
  assert.deepEqual(await post(JSON.stringify({ text: " Когда доставка? " })), {
    status: 200,
    body: { status: "ready", topic: "delivery", draft: "Спасибо за обращение. Уточним детали заявки." },
  });
});

const fallback = { status: 200, body: { status: "manual_review", topic: null, draft: null } };
for (const marker of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`${marker} routes to manual review without a draft`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text: marker })), fallback);
  });
}

test("slow model routes to manual review without waiting for the full delay", async () => {
  const start = performance.now();
  assert.deepEqual(await post(JSON.stringify({ text: "[timeout]" })), fallback);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1_000, `response took ${Math.round(elapsed)} ms; mock delay is 1200 ms`);
});
