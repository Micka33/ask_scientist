import { describe, expect, it } from "vitest";
import {
  CONFIG_ENV_KEYS,
  DEFAULT_INSTANT_TIMEOUT_MS,
  DEFAULT_MODEL,
  DEFAULT_QUOTA_LIMIT,
  DEFAULT_QUOTA_WINDOW_MS,
  parseArgs,
} from "../src/config.js";
import { ConfigError } from "../src/errors.js";

describe("parseArgs", () => {
  it("parses required arguments and applies defaults", () => {
    const config = parseArgs(
      ["--openai-api-key", "key", "--state-dir", "relative-state"],
      {},
    );

    expect(config.openaiApiKey).toBe("key");
    expect(config.model).toBe(DEFAULT_MODEL);
    expect(config.instantTimeoutMs).toBe(DEFAULT_INSTANT_TIMEOUT_MS);
    expect(config.quotaLimit).toBe(DEFAULT_QUOTA_LIMIT);
    expect(config.quotaWindowMs).toBe(DEFAULT_QUOTA_WINDOW_MS);
    expect(config.stateDir).toMatch(/relative-state$/);
  });

  it("parses inline values and explicit options", () => {
    expect(
      parseArgs(
        [
          "--openai-api-key=key",
          "--state-dir=/tmp/state",
          "--model=gpt-test",
          "--instant-timeout-ms=42",
          "--quota-limit=5",
          "--quota-window-hours=24",
        ],
        {},
      ),
    ).toMatchObject({
      openaiApiKey: "key",
      stateDir: "/tmp/state",
      model: "gpt-test",
      instantTimeoutMs: 42,
      quotaLimit: 5,
      quotaWindowMs: 24 * 60 * 60 * 1000,
    });
  });

  it("parses environment configuration", () => {
    expect(
      parseArgs([], {
        [CONFIG_ENV_KEYS.openaiApiKey]: " env-key ",
        [CONFIG_ENV_KEYS.stateDir]: "/tmp/env-state",
        [CONFIG_ENV_KEYS.model]: " env-model ",
        [CONFIG_ENV_KEYS.instantTimeoutMs]: "1000",
        [CONFIG_ENV_KEYS.quotaLimit]: "4",
        [CONFIG_ENV_KEYS.quotaWindowHours]: "12",
      }),
    ).toMatchObject({
      openaiApiKey: "env-key",
      stateDir: "/tmp/env-state",
      model: "env-model",
      instantTimeoutMs: 1000,
      quotaLimit: 4,
      quotaWindowMs: 12 * 60 * 60 * 1000,
    });
  });

  it("lets CLI values override environment configuration", () => {
    expect(
      parseArgs(
        [
          "--openai-api-key",
          "cli-key",
          "--state-dir",
          "/tmp/cli-state",
          "--model",
          "cli-model",
          "--instant-timeout-ms",
          "42",
          "--quota-limit",
          "6",
          "--quota-window-hours",
          "48",
        ],
        {
          [CONFIG_ENV_KEYS.openaiApiKey]: "env-key",
          [CONFIG_ENV_KEYS.stateDir]: "/tmp/env-state",
          [CONFIG_ENV_KEYS.model]: "env-model",
          [CONFIG_ENV_KEYS.instantTimeoutMs]: "1000",
          [CONFIG_ENV_KEYS.quotaLimit]: "4",
          [CONFIG_ENV_KEYS.quotaWindowHours]: "12",
        },
      ),
    ).toMatchObject({
      openaiApiKey: "cli-key",
      stateDir: "/tmp/cli-state",
      model: "cli-model",
      instantTimeoutMs: 42,
      quotaLimit: 6,
      quotaWindowMs: 48 * 60 * 60 * 1000,
    });
  });

  it("rejects invalid argument shapes", () => {
    expect(() => parseArgs(["loose"], {})).toThrow(ConfigError);
    expect(() => parseArgs(["--unknown", "x"], {})).toThrow("Unknown option");
    expect(() => parseArgs(["--openai-api-key"], {})).toThrow("Missing value");
    expect(() => parseArgs(["--openai-api-key", "--state-dir"], {})).toThrow(
      "Missing value",
    );
  });

  it("requires openai key and state directory", () => {
    expect(() => parseArgs(["--state-dir", "/tmp/state"], {})).toThrow(
      `Missing required --openai-api-key or ${CONFIG_ENV_KEYS.openaiApiKey}`,
    );
    expect(() => parseArgs(["--openai-api-key", "key"], {})).toThrow(
      `Missing required --state-dir or ${CONFIG_ENV_KEYS.stateDir}`,
    );
    expect(() =>
      parseArgs([], {
        [CONFIG_ENV_KEYS.openaiApiKey]: " ",
        [CONFIG_ENV_KEYS.stateDir]: " ",
      }),
    ).toThrow(`Missing required --openai-api-key or ${CONFIG_ENV_KEYS.openaiApiKey}`);
  });

  it("rejects invalid timeout values", () => {
    const base = ["--openai-api-key", "key", "--state-dir", "/tmp/state"];

    expect(() => parseArgs([...base, "--instant-timeout-ms", "abc"], {})).toThrow(
      "positive integer",
    );
    expect(() => parseArgs([...base, "--instant-timeout-ms", "0"], {})).toThrow(
      "positive integer",
    );
    expect(() =>
      parseArgs(
        [...base, "--instant-timeout-ms", `${Number.MAX_SAFE_INTEGER + 1}`],
        {},
      ),
    ).toThrow("positive integer");
    expect(() =>
      parseArgs(["--openai-api-key", "key", "--state-dir", "/tmp/state"], {
        [CONFIG_ENV_KEYS.instantTimeoutMs]: "nope",
      }),
    ).toThrow(`${CONFIG_ENV_KEYS.instantTimeoutMs} must be a positive integer`);
    expect(() =>
      parseArgs([...base, "--quota-limit", "0"], {}),
    ).toThrow("--quota-limit must be a positive integer");
    expect(() =>
      parseArgs(["--openai-api-key", "key", "--state-dir", "/tmp/state"], {
        [CONFIG_ENV_KEYS.quotaWindowHours]: "nope",
      }),
    ).toThrow(`${CONFIG_ENV_KEYS.quotaWindowHours} must be a positive integer`);
  });
});
