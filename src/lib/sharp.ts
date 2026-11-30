import "server-only";
import sharp from "sharp";

sharp.cache(false);
sharp.concurrency(1);

export const createLimiter = (max: number) => {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((resolve) => queue.push(resolve));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
};

export const limitImageWork = createLimiter(3);

export { sharp };
