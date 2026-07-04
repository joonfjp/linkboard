import assert from "node:assert/strict";
import test from "node:test";
import {
  createLink,
  deleteLink,
  fetchConfig,
  fetchLinkMetadata,
  fetchLinks,
} from "../public/api.js";

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    async json() {
      return body;
    },
  };
}

test("browser API fetches configuration, links, and encoded metadata URLs", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    if (url === "/api/config") return jsonResponse({ showImages: true });
    if (url === "/api/links") return jsonResponse([{ id: "one" }]);
    return jsonResponse({ title: "Example" });
  });

  assert.deepEqual(await fetchConfig(), { showImages: true });
  assert.deepEqual(await fetchLinks(), [{ id: "one" }]);
  assert.deepEqual(await fetchLinkMetadata("https://example.com/a?b=c"), {
    title: "Example",
  });
  assert.equal(
    calls[2],
    "/api/metadata?url=https%3A%2F%2Fexample.com%2Fa%3Fb%3Dc",
  );
});

test("browser API sends create and delete requests", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    calls.push({ url, options });
    if (options.method === "DELETE") return jsonResponse(null, { status: 204 });
    return jsonResponse({ id: "one" }, { status: 201 });
  });

  assert.deepEqual(await createLink({ url: "https://example.com" }), {
    item: { id: "one" },
    created: true,
  });
  await deleteLink("id/with spaces");

  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.body, '{"url":"https://example.com"}');
  assert.equal(calls[1].url, "/api/links/id%2Fwith%20spaces");
  assert.equal(calls[1].options.method, "DELETE");
});

test("browser API handles duplicate creates and failed responses", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    if (options.method === "POST") {
      return jsonResponse({ id: "existing" }, { ok: false, status: 409 });
    }
    return jsonResponse({}, { ok: false, status: 500 });
  });

  assert.deepEqual(await createLink({ url: "https://example.com" }), {
    item: { id: "existing" },
    created: false,
  });
  await assert.rejects(fetchLinks(), /Failed to load links/);
  await assert.rejects(deleteLink("one"), /Failed to delete link/);
});
