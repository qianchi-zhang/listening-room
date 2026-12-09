// Chunk large JSON values below Durable Object's per-value limit.
export function durableStore(storage) {
  return {
    async get(key) {
      return storage.transaction(async (tx) => {
        const count = await tx.get(key + ":parts");
        if (count === undefined) return null;
        const keys = Array.from({ length: count }, (_, i) => key + ":" + i),
          parts = await tx.get(keys);
        if (keys.some((k) => !parts.has(k)))
          throw Error("Incomplete report cache");
        return JSON.parse(keys.map((k) => parts.get(k)).join(""));
      });
    },
    async put(key, value) {
      return storage.transaction(async (tx) => {
        const old = (await tx.get(key + ":parts")) || 0;
        const parts = Array.from(
          { length: Math.ceil(value.length / 16000) },
          (_, i) => value.slice(i * 16000, (i + 1) * 16000),
        );
        await tx.put(
          Object.fromEntries([
            ...parts.map((v, i) => [key + ":" + i, v]),
            [key + ":parts", parts.length],
          ]),
        );
        if (old > parts.length)
          await tx.delete(
            Array.from(
              { length: old - parts.length },
              (_, i) => key + ":" + (i + parts.length),
            ),
          );
      });
    },
  };
}
