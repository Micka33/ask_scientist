import { randomUUID } from "node:crypto";
import { QuotaExceededError } from "./errors.js";
import type { QuotaEvent, ScientistState } from "./state.js";

export const QUOTA_LIMIT = 3;
export const QUOTA_WINDOW_MS = 6 * 60 * 60 * 1000;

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

export function snapshotQuota(state: ScientistState, now: number): QuotaSnapshot {
  const events = activeEvents(state.quotaEvents, now);
  const remaining = Math.max(0, QUOTA_LIMIT - events.length);
  const resetAt =
    events.length >= QUOTA_LIMIT
      ? new Date(events[0].createdAt + QUOTA_WINDOW_MS).toISOString()
      : null;

  return {
    limit: QUOTA_LIMIT,
    windowMs: QUOTA_WINDOW_MS,
    used: events.length,
    remaining,
    resetAt,
  };
}

export function reserveQuota(state: ScientistState, now: number): QuotaReservation {
  state.quotaEvents = activeEvents(state.quotaEvents, now);
  const before = snapshotQuota(state, now);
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
    snapshot: snapshotQuota(state, now),
  };
}

export function rollbackQuota(state: ScientistState, eventId: string): void {
  state.quotaEvents = state.quotaEvents.filter((event) => event.id !== eventId);
}

function activeEvents(events: QuotaEvent[], now: number): QuotaEvent[] {
  return events
    .filter((event) => now - event.createdAt < QUOTA_WINDOW_MS)
    .sort((a, b) => a.createdAt - b.createdAt);
}
