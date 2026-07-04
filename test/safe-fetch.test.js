import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { requestTextOnce, safeFetchText } from "../src/safe-fetch.js";

test("safe fetch rejects private and credential-bearing destinations", async () => {
  await assert.rejects(safeFetchText("http://127.0.0.1/private"), /not public/);
  await assert.rejects(
    safeFetchText("https://user:secret@example.com"),
    /HTTP and HTTPS/,
  );
});

test("safe fetch validates every redirect and enforces the redirect limit", async () => {
  const destinations = [];
  const request = async (url) => {
    destinations.push(url.href);
    return {
      status: 302,
      headers: { location: "/next" },
      body: "",
    };
  };
  await assert.rejects(
    safeFetchText("https://example.com", {
      maxRedirects: 1,
      request,
    }),
    /Too many redirects/,
  );
  assert.deepEqual(destinations, [
    "https://example.com/",
    "https://example.com/next",
  ]);
});

test("safe fetch uses one timeout budget across redirects", async () => {
  const request = async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { status: 302, headers: { location: "/next" }, body: "" };
  };
  await assert.rejects(
    safeFetchText("https://example.com", { timeoutMs: 5, request }),
    /timed out/,
  );
});

test("single request rejects responses over the byte limit", async () => {
  const server = createServer((_request, response) => {
    response.end("0123456789");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const lookup = (_hostname, _options, callback) => {
    callback(null, [{ address: "127.0.0.1", family: 4 }]);
  };

  try {
    await assert.rejects(
      requestTextOnce(new URL(`http://example.test:${port}`), {
        timeoutMs: 1_000,
        maxBytes: 5,
        headers: {},
        lookup,
      }),
      /exceeds 5 bytes/,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
