import { describe, expect, it } from "vitest";
import { QuotaExceededError } from "../src/errors.js";
import {
  QUOTA_LIMIT,
  QUOTA_WINDOW_MS,
  reserveQuota,
  rollbackQuota,
  snapshotQuota,
} from "../src/quota.js";
import { emptyState } from "../src/state.js";

describe("quota", () => {
  it("reports empty and partially used quota", () => {
    const state = emptyState();

    expect(snapshotQuota(state, 100)).toEqual({
      limit: QUOTA_LIMIT,
      windowMs: QUOTA_WINDOW_MS,
      used: 0,
      remaining: 3,
      resetAt: null,
    });

    const first = reserveQuota(state, 100);
    expect(first.snapshot).toMatchObject({ used: 1, remaining: 2, resetAt: null });
  });

  it("rejects the fourth active request and exposes reset time", () => {
    const state = emptyState();
    reserveQuota(state, 100);
    reserveQuota(state, 200);
    reserveQuota(state, 300);

    expect(() => reserveQuota(state, 400)).toThrow(QuotaExceededError);
    expect(snapshotQuota(state, 400)).toMatchObject({
      used: 3,
      remaining: 0,
      resetAt: new Date(100 + QUOTA_WINDOW_MS).toISOString(),
    });
  });

  it("expires old events and rolls back reservations", () => {
    const state = emptyState();
    const reservation = reserveQuota(state, 100);
    reserveQuota(state, 200);
    rollbackQuota(state, reservation.eventId);

    expect(snapshotQuota(state, 300)).toMatchObject({ used: 1, remaining: 2 });
    expect(snapshotQuota(state, 100 + QUOTA_WINDOW_MS)).toMatchObject({
      used: 1,
      remaining: 2,
    });
    expect(snapshotQuota(state, 200 + QUOTA_WINDOW_MS)).toMatchObject({
      used: 0,
      remaining: 3,
    });
  });

  it("supports a custom quota policy", () => {
    const state = emptyState();
    const policy = { limit: 2, windowMs: 1_000 };

    reserveQuota(state, 100, policy);
    reserveQuota(state, 200, policy);

    expect(() => reserveQuota(state, 300, policy)).toThrow(QuotaExceededError);
    expect(snapshotQuota(state, 300, policy)).toMatchObject({
      limit: 2,
      windowMs: 1_000,
      used: 2,
      remaining: 0,
      resetAt: new Date(1_100).toISOString(),
    });
    expect(snapshotQuota(state, 1_100, policy)).toMatchObject({
      used: 1,
      remaining: 1,
    });
  });
});
