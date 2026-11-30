import "server-only";
import { mkdir, readdir, readFile, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";

const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
const STALE_TMP_MS = 5 * 60 * 1000;
const PRUNE_EVERY = 32;

export const createDiskCache = (dir: string, maxBytes: number) => {
  let writes = 0;
  let initialized = false;
  let pruning: Promise<void> | null = null;

  const prune = async () => {
    const names = await readdir(dir).catch(() => []);
    const now = Date.now();
    const entries: { file: string; size: number; mtimeMs: number }[] = [];
    await Promise.all(
      names.map(async (name) => {
        const file = path.join(dir, name);
        const info = await stat(file).catch(() => null);
        if (!info?.isFile()) return;
        if (name.endsWith(".tmp")) {
          if (now - info.mtimeMs > STALE_TMP_MS) await unlink(file).catch(() => {});
          return;
        }
        entries.push({ file, size: info.size, mtimeMs: info.mtimeMs });
      }),
    );

    let total = entries.reduce((sum, e) => sum + e.size, 0);
    if (total <= maxBytes) return;

    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const target = Math.floor(maxBytes * 0.8);
    for (const entry of entries) {
      if (total <= target) break;
      const removed = await unlink(entry.file).then(
        () => true,
        () => false,
      );
      if (removed) total -= entry.size;
    }
  };

  const schedulePrune = () => {
    pruning ??= prune().finally(() => {
      pruning = null;
    });
    return pruning;
  };

  const get = async (name: string): Promise<Buffer | null> => {
    const file = path.join(dir, name);
    const data = await readFile(file).catch(() => null);
    if (!data) return null;
    const info = await stat(file).catch(() => null);
    if (info && Date.now() - info.mtimeMs > TOUCH_INTERVAL_MS) {
      const now = new Date();
      void utimes(file, now, now).catch(() => {});
    }
    return data;
  };

  const set = async (name: string, data: Buffer): Promise<void> => {
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, name);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(tmp, data);
      await rename(tmp, file);
    } catch (err) {
      await unlink(tmp).catch(() => {});
      throw err;
    }
    writes++;
    if (!initialized || writes >= PRUNE_EVERY) {
      initialized = true;
      writes = 0;
      void schedulePrune();
    }
  };

  return { get, set, prune: schedulePrune };
};
