import assert from "node:assert/strict";
import test from "node:test";
import { createLink } from "../src/links.js";

test("createLink normalizes valid input and creates a server ID", () => {
  const link = createLink({
    id: "client-controlled",
    url: " https://example.com/path ",
    title: " Example ",
    image: "javascript:alert(1)",
  });
  assert.match(link.id, /^[0-9a-f-]{36}$/);
  assert.equal(link.url, "https://example.com/path");
  assert.equal(link.title, "Example");
  assert.equal(link.image, "");
});

test("createLink rejects non-HTTP URLs and oversized URLs", () => {
  assert.equal(createLink({ url: "file:///etc/passwd" }), null);
  assert.equal(
    createLink({ url: `https://example.com/${"x".repeat(4096)}` }),
    null,
  );
});
