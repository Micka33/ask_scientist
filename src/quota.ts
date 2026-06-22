import { randomUUID } from "node:crypto";
import { DEFAULT_QUOTA_LIMIT, DEFAULT_QUOTA_WINDOW_MS } from "./config.js";
import { QuotaExceededError } from "./errors.js";
import type { QuotaEvent, ScientistState } from "./state.js";

export const QUOTA_LIMIT = DEFAULT_QUOTA_LIMIT;
export const QUOTA_WINDOW_MS = DEFAULT_QUOTA_WINDOW_MS;

export interface QuotaPolicy {
  limit: number;
  windowMs: number;
}

export const DEFAULT_QUOTA_POLICY: QuotaPolicy = {
  limit: QUOTA_LIMIT,
  windowMs: QUOTA_WINDOW_MS,
};

export interface QuotaSnapshot {
  limit: number;
  windowMs: number;
  used: number;
  remaining: number;
  resetAt: string | null;
}

export interface QuotaReservation {
  eventId: string;
  snapshot: QuotaSnapshot;
}

export function snapshotQuota(
  state: ScientistState,
  now: number,
  policy: QuotaPolicy = DEFAULT_QUOTA_POLICY,
): QuotaSnapshot {
  const events = activeEvents(state.quotaEvents, now, policy);
  const remaining = Math.max(0, policy.limit - events.length);
  const resetAt =
    events.length >= policy.limit
      ? new Date(events[0].createdAt + policy.windowMs).toISOString()
      : null;

  return {
    limit: policy.limit,
    windowMs: policy.windowMs,
    used: events.length,
    remaining,
    resetAt,
  };
}

export function reserveQuota(
  state: ScientistState,
  now: number,
  policy: QuotaPolicy = DEFAULT_QUOTA_POLICY,
): QuotaReservation {
  state.quotaEvents = activeEvents(state.quotaEvents, now, policy);
  const before = snapshotQuota(state, now, policy);
  if (before.remaining <= 0) {
    throw new QuotaExceededError(before.resetAt as string);
  }

  const event = {
    id: randomUUID(),
    createdAt: now,
  };
  state.quotaEvents.push(event);

  return {
    eventId: event.id,
    snapshot: snapshotQuota(state, now, policy),
  };
}

export function rollbackQuota(state: ScientistState, eventId: string): void {
  state.quotaEvents = state.quotaEvents.filter((event) => event.id !== eventId);
}

function activeEvents(
  events: QuotaEvent[],
  now: number,
  policy: QuotaPolicy,
): QuotaEvent[] {
  return events
    .filter((event) => now - event.createdAt < policy.windowMs)
    .sort((a, b) => a.createdAt - b.createdAt);
}
