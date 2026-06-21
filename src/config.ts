import { resolve } from "node:path";
import { ConfigError } from "./errors.js";

export const DEFAULT_MODEL = "gpt-5.5-pro";
export const DEFAULT_INSTANT_TIMEOUT_MS = 1_200_000;

export interface RuntimeConfig {
  openaiApiKey: string;
  model: string;
  stateDir: string;
  instantTimeoutMs: number;
}

const valueFlags = new Set([
  "--openai-api-key",
  "--model",
  "--state-dir",
  "--instant-timeout-ms",
]);

export function parseArgs(argv: string[]): RuntimeConfig {
  const values = new Map<string, string>();

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) {
      throw new ConfigError(`Unexpected positional argument: ${arg}`);
    }

    const [flag, inlineValue] = arg.split("=", 2);
    if (!valueFlags.has(flag)) {
      throw new ConfigError(`Unknown option: ${flag}`);
    }

    const value = inlineValue ?? argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new ConfigError(`Missing value for ${flag}`);
    }
    if (inlineValue === undefined) {
      index += 1;
    }
    values.set(flag, value);
  }

  const openaiApiKey = values.get("--openai-api-key")?.trim();
  if (!openaiApiKey) {
    throw new ConfigError("Missing required --openai-api-key.");
  }

  const stateDir = values.get("--state-dir")?.trim();
  if (!stateDir) {
    throw new ConfigError("Missing required --state-dir.");
  }

  const model = values.get("--model")?.trim() || DEFAULT_MODEL;
  const instantTimeoutMs = parsePositiveInteger(
    values.get("--instant-timeout-ms"),
    DEFAULT_INSTANT_TIMEOUT_MS,
    "--instant-timeout-ms",
  );

  return {
    openaiApiKey,
    model,
    stateDir: resolve(stateDir),
    instantTimeoutMs,
  };
}

function parsePositiveInteger(
  raw: string | undefined,
  fallback: number,
  flag: string,
): number {
  if (raw === undefined) {
    return fallback;
  }

  if (!/^\d+$/.test(raw)) {
    throw new ConfigError(`${flag} must be a positive integer.`);
  }

  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new ConfigError(`${flag} must be a positive integer.`);
  }

  return parsed;
}
