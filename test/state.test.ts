import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { emptyState, FileStateStore, MemoryStateStore, normalizeState } from "../src/state.js";

describe("state stores", () => {
  it("normalizes partial state", () => {
    expect(normalizeState({})).toEqual(emptyState());
    expect(
      normalizeState({
        quotaEvents: [{ id: "q", createdAt: 1 }],
        requests: { r: { id: "r" } as never },
      }),
    ).toMatchObject({
      quotaEvents: [{ id: "q", createdAt: 1 }],
      requests: { r: { id: "r" } },
    });
  });

  it("memory store returns cloned state", async () => {
    const store = new MemoryStateStore();
    const state = await store.read();
    state.quotaEvents.push({ id: "mutated", createdAt: 1 });

    expect((await store.read()).quotaEvents).toEqual([]);

    await store.write(state);
    expect((await store.read()).quotaEvents).toEqual([{ id: "mutated", createdAt: 1 }]);
  });

  it("file store reads missing state and writes with normalization", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ask-scientist-"));
    const store = new FileStateStore(dir);

    expect(await store.read()).toEqual(emptyState());

    const state = emptyState();
    state.quotaEvents.push({ id: "q", createdAt: 1 });
    await store.write(state);

    expect(await store.read()).toEqual(state);
  });

  it("file store surfaces invalid JSON errors", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ask-scientist-"));
    const store = new FileStateStore(dir);
    await writeFile(store.path, "{", "utf8");

    await expect(store.read()).rejects.toThrow(SyntaxError);
  });
});
