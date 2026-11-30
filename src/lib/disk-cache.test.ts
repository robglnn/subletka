import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createDiskCache } from "./disk-cache";

test("disk cache returns stored entries and evicts oldest files when over maxBytes", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "disk-cache-"));
  try {
    const cache = createDiskCache(dir, 250);
    await cache.set("a.webp", Buffer.alloc(100, 1));
    await cache.set("b.webp", Buffer.alloc(100, 2));
    await cache.set("c.webp", Buffer.alloc(100, 3));

    const now = Date.now() / 1000;
    await utimes(path.join(dir, "a.webp"), now - 300, now - 300);
    await utimes(path.join(dir, "b.webp"), now - 200, now - 200);
    await utimes(path.join(dir, "c.webp"), now - 100, now - 100);

    await cache.prune();

    assert.equal(await cache.get("a.webp"), null);
    assert.equal((await cache.get("b.webp"))?.length, 100);
    assert.equal((await cache.get("c.webp"))?.length, 100);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("disk cache removes stale temporary files during prune", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "disk-cache-tmp-"));
  try {
    const cache = createDiskCache(dir, 1024);
    const stale = path.join(dir, "orphan.tmp");
    const fresh = path.join(dir, "active.tmp");
    await writeFile(stale, "old");
    await writeFile(fresh, "new");
    const oldTime = (Date.now() - 10 * 60 * 1000) / 1000;
    await utimes(stale, oldTime, oldTime);

    await cache.prune();

    const files = (await readdir(dir)).sort();
    assert.deepEqual(files, ["active.tmp"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
