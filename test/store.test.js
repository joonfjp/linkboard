import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { LinkStore } from "../src/store.js";

async function temporaryDirectory() {
  return mkdtemp(join(tmpdir(), "linkboard-test-"));
}

test("store persists additions, duplicates, and deletions", async () => {
  const directory = await temporaryDirectory();
  const store = new LinkStore(directory);
  await store.load();
  const link = { id: "one", url: "https://example.com", addedAt: 1 };

  assert.equal((await store.add(link)).created, true);
  assert.equal((await store.add({ ...link, id: "two" })).created, false);
  assert.equal(JSON.parse(await readFile(store.file, "utf8")).length, 1);
  assert.equal(await store.remove("missing"), false);
  assert.equal(await store.remove("one"), true);
  assert.deepEqual(store.all(), []);
});

test("store preserves malformed data before recovering", async () => {
  const directory = await temporaryDirectory();
  await writeFile(join(directory, "links.json"), "{broken");
  const store = new LinkStore(directory);
  await store.load();

  assert.deepEqual(store.all(), []);
  assert.ok(
    (await readdir(directory)).some((name) =>
      name.startsWith("links.corrupt-"),
    ),
  );
});

test("store ignores invalid records while loading valid data", async () => {
  const directory = await temporaryDirectory();
  await writeFile(
    join(directory, "links.json"),
    JSON.stringify([
      { id: "kept", url: "https://example.com", title: "Example" },
      { id: "ignored", url: "file:///etc/passwd" },
      { id: "duplicate-url", url: "https://example.com" },
      { id: "kept", url: "https://other.example" },
    ]),
  );
  const store = new LinkStore(directory);
  await store.load();
  assert.equal(store.all().length, 1);
  assert.equal(store.all()[0].id, "kept");
});

test("failed concurrent transactions leave memory and disk consistent", async () => {
  const directory = await temporaryDirectory();
  const store = new LinkStore(directory);
  await store.load();
  const persist = store.persist.bind(store);
  let attempts = 0;
  store.persist = async (links) => {
    attempts += 1;
    if (attempts === 1) throw new Error("simulated write failure");
    await persist(links);
  };

  const first = store.add({ id: "one", url: "https://one.example" });
  const second = store.add({ id: "two", url: "https://two.example" });
  const results = await Promise.allSettled([first, second]);

  assert.equal(results[0].status, "rejected");
  assert.equal(results[1].status, "fulfilled");
  assert.deepEqual(
    store.all().map(({ id }) => id),
    ["two"],
  );
  assert.deepEqual(
    JSON.parse(await readFile(store.file, "utf8")).map(({ id }) => id),
    ["two"],
  );
});
