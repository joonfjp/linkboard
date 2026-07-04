import assert from "node:assert/strict";
import test from "node:test";
import { fetchMetadata, metaContent, parseMetadata } from "../src/metadata.js";
import { isPublicAddress } from "../src/safe-fetch.js";

test("metaContent handles either attribute order and entities", () => {
  assert.equal(
    metaContent(
      '<meta content="Fish &amp; Chips" property="og:title">',
      "og:title",
    ),
    "Fish & Chips",
  );
});

test("parseMetadata extracts metadata and resolves relative assets", () => {
  const metadata = parseMetadata(
    [
      "<title>Fallback</title>",
      '<meta property="og:title" content="A title">',
      '<meta name="description" content="A description">',
      '<meta property="og:image" content="/preview.png">',
      '<link rel="icon" href="/icon.png">',
    ].join(""),
    "https://example.com/articles/one",
    "example.com",
  );
  assert.equal(metadata.title, "A title");
  assert.equal(metadata.description, "A description");
  assert.equal(metadata.image, "https://example.com/preview.png");
  assert.equal(metadata.siteName, "example.com");
  assert.equal(metadata.favicon, "https://example.com/icon.png");
});

test("private, loopback, link-local, and mapped addresses are blocked", () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "::1",
    "fc00::1",
    "::ffff:127.0.0.1",
  ]) {
    assert.equal(isPublicAddress(address), false, address);
  }
  assert.equal(isPublicAddress("93.184.216.34"), true);
  assert.equal(isPublicAddress("2606:2800:220:1:248:1893:25c8:1946"), true);
});

test("fetchMetadata extracts generic HTML and can hide remote images", async () => {
  const requests = [];
  const fetchText = async (url, options) => {
    requests.push({ url, options });
    return {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: [
        "<title>Article</title>",
        '<meta property="og:image" content="/preview.png">',
        '<link rel="icon" href="/icon.png">',
      ].join(""),
      url: "https://example.com/final",
    };
  };

  const metadata = await fetchMetadata("https://example.com/start", {
    showImages: false,
    timeoutMs: 1234,
    maxBytes: 5678,
    fetchText,
  });

  assert.equal(metadata.title, "Article");
  assert.equal(metadata.image, null);
  assert.equal(metadata.favicon, null);
  assert.equal(requests[0].options.timeoutMs, 1234);
  assert.equal(requests[0].options.maxBytes, 5678);
});

test("fetchMetadata uses YouTube oEmbed metadata", async () => {
  const requests = [];
  const metadata = await fetchMetadata(
    "https://www.youtube.com/watch?v=video-id",
    {
      fetchText: async (url, options) => {
        requests.push({ url, options });
        return {
          status: 200,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: "Video title",
            author_name: "Creator",
            thumbnail_url: "https://i.ytimg.com/preview.jpg",
          }),
          url,
        };
      },
    },
  );

  assert.match(requests[0].url, /youtube\.com\/oembed/);
  assert.equal(requests[0].options.maxBytes, 100_000);
  assert.equal(metadata.title, "Video title");
  assert.equal(metadata.description, "by Creator");
  assert.equal(metadata.siteName, "YouTube");
  assert.equal(metadata.image, "https://i.ytimg.com/preview.jpg");
});

test("fetchMetadata falls back after failed YouTube oEmbed", async () => {
  let requestNumber = 0;
  const metadata = await fetchMetadata("https://youtu.be/video-id", {
    fetchText: async (url) => {
      requestNumber += 1;
      if (requestNumber === 1) throw new Error("oEmbed unavailable");
      return {
        status: 503,
        headers: { "content-type": "text/plain" },
        body: "unavailable",
        url,
      };
    },
  });

  assert.equal(requestNumber, 2);
  assert.equal(metadata.title, "youtu.be");
  assert.equal(metadata.siteName, "youtu.be");
  assert.equal(metadata.image, null);
  assert.equal(metadata.favicon, "https://youtu.be/favicon.ico");
});

test("fetchMetadata rejects unsupported and credential-bearing URLs", async () => {
  await assert.rejects(fetchMetadata("file:///tmp/private"), /Invalid URL/);
  await assert.rejects(
    fetchMetadata("https://user:secret@example.com"),
    /Invalid URL/,
  );
});
