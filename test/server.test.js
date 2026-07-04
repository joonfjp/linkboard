import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startServer } from "../server.js";

test("server starts on an ephemeral port and closes cleanly", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "linkboard-server-"));
  const runtime = await startServer({
    env: {
      HOST: "127.0.0.1",
      PORT: "0",
      DATA_DIR: dataDir,
      NODE_ENV: "test",
    },
  });
  const address = runtime.server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  } finally {
    await runtime.close();
  }
});
