// Several jobs side by side, never more than `n` at a time. The results come back in the order of the list.

/** `work(item, index)` for every item of `list`. The first failure stops what has not begun, and is thrown. */
export async function inPool(list, n, work) {
  const out = new Array(list.length);
  let next = 0;
  let failed = false;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(n, list.length)) }, async () => {
      while (next < list.length && !failed) {
        const i = next++;
        try {
          out[i] = await work(list[i], i);
        } catch (e) {
          failed = true;
          throw e;
        }
      }
    }),
  );
  return out;
}
