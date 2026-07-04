import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadConfig } from "../src/config.js";

async function temporaryRoot() {
  return mkdtemp(join(tmpdir(), "linkboard-config-"));
}

test("configuration defaults to localhost and accepts environment values", async () => {
  const rootDir = await temporaryRoot();
  const config = loadConfig({
    rootDir,
    env: { PORT: "5000", SHOW_IMAGES: "true" },
  });
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.port, 5000);
  assert.equal(config.showImages, true);
});

test("configuration rejects malformed and out-of-range values", async () => {
  const rootDir = await temporaryRoot();
  assert.throws(
    () => loadConfig({ rootDir, env: { METADATA_TIMEOUT_MS: "60" } }),
    { message: /METADATA_TIMEOUT_MS/ },
  );
  assert.throws(
    () => loadConfig({ rootDir, env: { SHOW_IMAGES: "sometimes" } }),
    { message: /SHOW_IMAGES/ },
  );
});

test("configuration requires complete Basic Auth credentials", async () => {
  const rootDir = await temporaryRoot();
  assert.throws(
    () => loadConfig({ rootDir, env: { LINKBOARD_USERNAME: "owner" } }),
    { message: /configured together/ },
  );
});
