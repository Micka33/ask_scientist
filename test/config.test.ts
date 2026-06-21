import { describe, expect, it } from "vitest";
import { DEFAULT_INSTANT_TIMEOUT_MS, DEFAULT_MODEL, parseArgs } from "../src/config.js";
import { ConfigError } from "../src/errors.js";

describe("parseArgs", () => {
  it("parses required arguments and applies defaults", () => {
    const config = parseArgs([
      "--openai-api-key",
      "key",
      "--state-dir",
      "relative-state",
    ]);

    expect(config.openaiApiKey).toBe("key");
    expect(config.model).toBe(DEFAULT_MODEL);
    expect(config.instantTimeoutMs).toBe(DEFAULT_INSTANT_TIMEOUT_MS);
    expect(config.stateDir).toMatch(/relative-state$/);
  });

  it("parses inline values and explicit options", () => {
    expect(
      parseArgs([
        "--openai-api-key=key",
        "--state-dir=/tmp/state",
        "--model=gpt-test",
        "--instant-timeout-ms=42",
      ]),
    ).toMatchObject({
      openaiApiKey: "key",
      stateDir: "/tmp/state",
      model: "gpt-test",
      instantTimeoutMs: 42,
    });
  });

  it("rejects invalid argument shapes", () => {
    expect(() => parseArgs(["loose"])).toThrow(ConfigError);
    expect(() => parseArgs(["--unknown", "x"])).toThrow("Unknown option");
    expect(() => parseArgs(["--openai-api-key"])).toThrow("Missing value");
    expect(() => parseArgs(["--openai-api-key", "--state-dir"])).toThrow("Missing value");
  });

  it("requires openai key and state directory", () => {
    expect(() => parseArgs(["--state-dir", "/tmp/state"])).toThrow(
      "Missing required --openai-api-key",
    );
    expect(() => parseArgs(["--openai-api-key", "key"])).toThrow(
      "Missing required --state-dir",
    );
  });

  it("rejects invalid timeout values", () => {
    const base = ["--openai-api-key", "key", "--state-dir", "/tmp/state"];

    expect(() => parseArgs([...base, "--instant-timeout-ms", "abc"])).toThrow(
      "positive integer",
    );
    expect(() => parseArgs([...base, "--instant-timeout-ms", "0"])).toThrow(
      "positive integer",
    );
    expect(() =>
      parseArgs([...base, "--instant-timeout-ms", `${Number.MAX_SAFE_INTEGER + 1}`]),
    ).toThrow("positive integer");
  });
});
