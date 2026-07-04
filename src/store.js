import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizeStoredLink } from "./links.js";

export class LinkStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.file = join(dataDir, "links.json");
    this.links = [];
    this.transactionQueue = Promise.resolve();
  }

  async load() {
    try {
      const data = JSON.parse(await readFile(this.file, "utf8"));
      if (!Array.isArray(data)) throw new Error("root value is not an array");
      const ids = new Set();
      const urls = new Set();
      this.links = data.map(normalizeStoredLink).filter((link) => {
        if (!link || ids.has(link.id) || urls.has(link.url)) return false;
        ids.add(link.id);
        urls.add(link.url);
        return true;
      });
      if (this.links.length !== data.length) {
        console.warn(
          `Ignored ${data.length - this.links.length} invalid persisted link(s)`,
        );
      }
    } catch (error) {
      if (error.code === "ENOENT") return;

      await mkdir(this.dataDir, { recursive: true });
      const backup = join(this.dataDir, `links.corrupt-${Date.now()}.json`);
      await rename(this.file, backup);
      console.error(
        `Could not parse ${this.file}; preserved it as ${backup}: ${error.message}`,
      );
      this.links = [];
    }
  }

  all() {
    return structuredClone(this.links);
  }

  async add(link) {
    return this.transact((current) => {
      const existing = current.find((item) => item.url === link.url);
      if (existing) {
        return {
          next: current,
          result: { created: false, link: structuredClone(existing) },
        };
      }
      return {
        next: [link, ...current],
        result: { created: true, link: structuredClone(link) },
      };
    });
  }

  async remove(id) {
    return this.transact((current) => {
      const next = current.filter((link) => link.id !== id);
      return {
        next,
        result: next.length !== current.length,
      };
    });
  }

  transact(change) {
    const operation = async () => {
      const { next, result } = change(this.links);
      if (next !== this.links) {
        await this.persist(next);
        this.links = next;
      }
      return result;
    };
    const result = this.transactionQueue.then(operation, operation);
    this.transactionQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async persist(links) {
    const snapshot = JSON.stringify(links, null, 2);
    await mkdir(this.dataDir, { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, `${snapshot}\n`, { mode: 0o600 });
    await rename(temporary, this.file);
  }

  flush() {
    return this.transactionQueue;
  }
}
