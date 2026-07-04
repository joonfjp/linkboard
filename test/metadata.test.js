import assert from "node:assert/strict";
import test from "node:test";
import { metaContent, parseMetadata } from "../src/metadata.js";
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
