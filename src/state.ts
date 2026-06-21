import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const STATE_VERSION = 1;

export interface QuotaEvent {
  id: string;
  createdAt: number;
}

export interface StoredRequest {
  id: string;
  type: "instant" | "deferred";
  quotaEventId: string;
  createdAt: number;
  updatedAt: number;
  status: string;
  responseId?: string;
  batchId?: string;
  customId?: string;
  inputFileId?: string;
  outputFileId?: string;
  errorFileId?: string;
}

export interface ScientistState {
  version: 1;
  quotaEvents: QuotaEvent[];
  requests: Record<string, StoredRequest>;
}

export interface StateStore {
  read(): Promise<ScientistState>;
  write(state: ScientistState): Promise<void>;
}

export function emptyState(): ScientistState {
  return {
    version: STATE_VERSION,
    quotaEvents: [],
    requests: {},
  };
}

export class FileStateStore implements StateStore {
  readonly path: string;

  constructor(stateDir: string) {
    this.path = join(stateDir, "ask-scientist-state.json");
  }

  async read(): Promise<ScientistState> {
    try {
      const raw = await readFile(this.path, "utf8");
      const parsed = JSON.parse(raw) as ScientistState;
      return normalizeState(parsed);
    } catch (error) {
      if (isNotFound(error)) {
        return emptyState();
      }
      throw error;
    }
  }

  async write(state: ScientistState): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const tmpPath = `${this.path}.${process.pid}.tmp`;
    await writeFile(tmpPath, `${JSON.stringify(normalizeState(state), null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(tmpPath, this.path);
  }
}

export class MemoryStateStore implements StateStore {
  private state: ScientistState;

  constructor(initial: ScientistState = emptyState()) {
    this.state = normalizeState(initial);
  }

  async read(): Promise<ScientistState> {
    return structuredClone(this.state);
  }

  async write(state: ScientistState): Promise<void> {
    this.state = structuredClone(normalizeState(state));
  }
}

export function normalizeState(input: Partial<ScientistState>): ScientistState {
  return {
    version: STATE_VERSION,
    quotaEvents: Array.isArray(input.quotaEvents) ? input.quotaEvents : [],
    requests:
      input.requests && typeof input.requests === "object" ? input.requests : {},
  };
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
