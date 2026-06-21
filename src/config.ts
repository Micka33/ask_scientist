import { resolve } from "node:path";
import { ConfigError } from "./errors.js";

export const DEFAULT_MODEL = "gpt-5.5-pro";
export const DEFAULT_INSTANT_TIMEOUT_MS = 1_200_000;
export const CONFIG_ENV_KEYS = {
  openaiApiKey: "OPENAI_API_KEY",
  model: "ASK_SCIENTIST_MODEL",
  stateDir: "ASK_SCIENTIST_STATE_DIR",
  instantTimeoutMs: "ASK_SCIENTIST_INSTANT_TIMEOUT_MS",
} as const;

export interface RuntimeConfig {
  openaiApiKey: string;
  model: string;
  stateDir: string;
  instantTimeoutMs: number;
}

export type RuntimeEnvironment = Partial<Record<string, string | undefined>>;

const valueFlags = new Set([
  "--openai-api-key",
  "--model",
  "--state-dir",
  "--instant-timeout-ms",
]);

export function parseArgs(
  argv: string[],
  env: RuntimeEnvironment = process.env,
): RuntimeConfig {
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

  const openaiApiKey = firstConfiguredValue(
    values.get("--openai-api-key"),
    env[CONFIG_ENV_KEYS.openaiApiKey],
  );
  if (!openaiApiKey) {
    throw new ConfigError(
      `Missing required --openai-api-key or ${CONFIG_ENV_KEYS.openaiApiKey}.`,
    );
  }

  const stateDir = firstConfiguredValue(
    values.get("--state-dir"),
    env[CONFIG_ENV_KEYS.stateDir],
  );
  if (!stateDir) {
    throw new ConfigError(
      `Missing required --state-dir or ${CONFIG_ENV_KEYS.stateDir}.`,
    );
  }

  const model =
    firstConfiguredValue(values.get("--model"), env[CONFIG_ENV_KEYS.model]) ||
    DEFAULT_MODEL;
  const timeout = chooseConfiguredSource(
    values.get("--instant-timeout-ms"),
    env[CONFIG_ENV_KEYS.instantTimeoutMs],
    "--instant-timeout-ms",
    CONFIG_ENV_KEYS.instantTimeoutMs,
  );
  const instantTimeoutMs = parsePositiveInteger(
    timeout.raw,
    DEFAULT_INSTANT_TIMEOUT_MS,
    timeout.source,
  );

  return {
    openaiApiKey,
    model,
    stateDir: resolve(stateDir),
    instantTimeoutMs,
  };
}

function firstConfiguredValue(
  cliValue: string | undefined,
  envValue: string | undefined,
): string | undefined {
  return chooseConfiguredSource(cliValue, envValue, "", "").raw?.trim() || undefined;
}

function chooseConfiguredSource(
  cliValue: string | undefined,
  envValue: string | undefined,
  cliSource: string,
  envSource: string,
): { raw: string | undefined; source: string } {
  if (cliValue !== undefined) {
    return { raw: cliValue, source: cliSource };
  }

  return { raw: envValue, source: envSource };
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
