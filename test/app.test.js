import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";

function setup(overrides = {}) {
  const links = [];
  const store = {
    all: () => structuredClone(links),
    add: async (link) => {
      const existing = links.find((item) => item.url === link.url);
      if (existing) return { created: false, link: existing };
      links.unshift(link);
      return { created: true, link };
    },
    remove: async (id) => {
      const index = links.findIndex((link) => link.id === id);
      if (index === -1) return false;
      links.splice(index, 1);
      return true;
    },
  };
  const config = {
    username: "",
    password: "",
    showImages: false,
    metadataTimeoutMs: 100,
    metadataMaxBytes: 1000,
    env: "test",
    ...overrides,
  };
  return createApp({
    config,
    store,
    publicDir: new URL("../public", import.meta.url).pathname,
    metadataFetcher: async (url) => ({ url, title: "Example" }),
  });
}

test("link API validates, creates, deduplicates, and deletes", async () => {
  const app = setup();
  await request(app)
    .post("/api/links")
    .send({ url: "file:///tmp/a" })
    .expect(400);
  const created = await request(app)
    .post("/api/links")
    .send({ url: "https://example.com" })
    .expect(201);
  assert.notEqual(created.body.id, undefined);
  await request(app)
    .post("/api/links")
    .send({ url: "https://example.com/" })
    .expect(409);
  await request(app).delete("/api/links/missing").expect(404);
  await request(app).delete(`/api/links/${created.body.id}`).expect(204);
});

test("Basic Auth protects both UI and API", async () => {
  const app = setup({ username: "owner", password: "correct horse" });
  await request(app).get("/api/health").expect(200, { status: "ok" });
  await request(app).get("/api/links").expect(401);
  await request(app)
    .get("/api/links")
    .auth("owner", "correct horse")
    .expect(200);
  await request(app)
    .get("/api/links")
    .set("Authorization", "Basic malformed")
    .expect(401);
});

test("metadata endpoint is rate limited", async () => {
  const app = setup();
  for (let requestNumber = 0; requestNumber < 30; requestNumber += 1) {
    await request(app)
      .get("/api/metadata")
      .query({ url: "https://example.com" })
      .expect(200);
  }
  await request(app)
    .get("/api/metadata")
    .query({ url: "https://example.com" })
    .expect(429);
});

test("metadata errors do not expose internal details", async () => {
  const app = createApp({
    config: {
      username: "",
      password: "",
      showImages: false,
      metadataTimeoutMs: 100,
      metadataMaxBytes: 1000,
      env: "test",
    },
    store: { all: () => [] },
    publicDir: new URL("../public", import.meta.url).pathname,
    metadataFetcher: async () => {
      throw new Error("private internal detail");
    },
  });
  const response = await request(app)
    .get("/api/metadata")
    .query({ url: "http://127.0.0.1" })
    .expect(422);
  assert.deepEqual(response.body, { error: "Metadata could not be fetched" });
});

test("security policy rejects cross-site API requests", async () => {
  const response = await request(setup())
    .get("/api/links")
    .set("Sec-Fetch-Site", "cross-site")
    .expect(403);
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.match(response.headers["content-security-policy"], /default-src/);
});
