import assert from "node:assert/strict";
import { test } from "node:test";
import { createLimiter, sharp } from "./sharp";

test("sharp runs with libvips cache disabled and single-threaded concurrency", () => {
  const cache = sharp.cache();
  assert.equal(cache.memory.max, 0);
  assert.equal(cache.files.max, 0);
  assert.equal(cache.items.max, 0);
  assert.equal(sharp.concurrency(), 1);
});

test("createLimiter caps concurrent work and releases slots after errors", async () => {
  const limit = createLimiter(2);
  let active = 0;
  let peak = 0;

  const task = (delayMs: number, fail = false) =>
    limit(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, delayMs));
      active--;
      if (fail) throw new Error("boom");
      return "ok";
    });

  const results = await Promise.allSettled([task(20), task(20, true), task(15), task(15), task(10)]);
  assert.equal(peak, 2);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 4);
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
});
