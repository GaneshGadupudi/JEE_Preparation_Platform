import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GEMINI_FALLBACK_MODELS,
  GeminiModelChainError,
  getGeminiApiKey,
  getGeminiModelChain,
  runGeminiModelChain,
} from "../lib/gemini-fallback.mjs";

test("builds a deduplicated, bounded Gemini model chain from environment settings", () => {
  assert.deepEqual(getGeminiModelChain({}), ["gemini-3.6-flash", ...DEFAULT_GEMINI_FALLBACK_MODELS]);
  assert.deepEqual(getGeminiModelChain({
    GEMINI_MODEL: "primary",
    GEMINI_FALLBACK_MODELS: "primary, backup, backup, lite, ignored",
  }), ["primary", "backup", "lite", "ignored"]);
});

test("adds the stable emergency fallback after configured models", () => {
  assert.deepEqual(getGeminiModelChain({
    GEMINI_MODEL: "gemini-3.6-flash",
    GEMINI_FALLBACK_MODELS: "gemini-3.8-flash,gemini-3.5-flash-lite",
  }), [
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ]);
});

test("does not treat example credentials as configured API keys", () => {
  assert.equal(getGeminiApiKey({ GEMINI_API_KEY: "your_gcp_api_key_here" }), null);
  assert.equal(getGeminiApiKey({ GEMINI_API_KEY: " valid-key " }), "valid-key");
});

test("switches models after a quota failure and returns the successful model", async () => {
  const calls = [];
  const logs = [];
  const result = await runGeminiModelChain({
    operation: "test",
    models: ["primary", "fallback"],
    invoke: async (model) => {
      calls.push(model);
      if (model === "primary") {
        const error = new Error("daily quota exceeded");
        error.status = 429;
        throw error;
      }
      return { text: "ok" };
    },
    logger: {
      error: (...args) => logs.push(args),
      warn: (...args) => logs.push(args),
      info: (...args) => logs.push(args),
    },
  });

  assert.deepEqual(calls, ["primary", "fallback"]);
  assert.equal(result.model, "fallback");
  assert.deepEqual(result.attemptedModels, ["primary", "fallback"]);
  assert.equal(logs.some(([message]) => message === "Switching Gemini model"), true);
});

test("keeps the daily quota explanation when later fallback models are unavailable", async () => {
  await assert.rejects(runGeminiModelChain({
    operation: "test",
    models: ["primary", "fallback"],
    invoke: async (model) => {
      const error = new Error(model === "primary" ? "Daily quota exceeded" : "Service overloaded");
      error.status = model === "primary" ? 429 : 503;
      throw error;
    },
    logger: { error() {}, warn() {}, info() {} },
  }), (error) => {
    assert.ok(error instanceof GeminiModelChainError);
    assert.equal(error.status, 429);
    assert.equal(error.quotaExceeded, true);
    assert.match(error.message, /daily request limit or quota has been exceeded/i);
    return true;
  });
});

test("switches models after a transient gateway failure", async () => {
  const calls = [];
  const result = await runGeminiModelChain({
    operation: "test",
    models: ["primary", "fallback"],
    invoke: async (model) => {
      calls.push(model);
      if (model === "primary") {
        const error = new Error("upstream gateway unavailable");
        error.status = 502;
        throw error;
      }
      return { text: "ok" };
    },
    logger: { error() {}, warn() {}, info() {} },
  });

  assert.deepEqual(calls, ["primary", "fallback"]);
  assert.equal(result.model, "fallback");
});

test("does not cascade across models after a network failure", async () => {
  const calls = [];
  await assert.rejects(runGeminiModelChain({
    operation: "test",
    models: ["primary", "fallback"],
    invoke: async (model) => {
      calls.push(model);
      throw new TypeError("fetch failed");
    },
    logger: { error() {}, warn() {}, info() {} },
  }), GeminiModelChainError);

  assert.deepEqual(calls, ["primary"]);
});

test("does not switch models for a non-retryable request error", async () => {
  const calls = [];
  await assert.rejects(runGeminiModelChain({
    operation: "test",
    models: ["primary", "fallback"],
    invoke: async (model) => {
      calls.push(model);
      const error = new Error("invalid request");
      error.status = 400;
      throw error;
    },
    logger: { error() {}, warn() {}, info() {} },
  }), GeminiModelChainError);

  assert.deepEqual(calls, ["primary"]);
});

test("attempts each configured model at most once and exposes the attempted chain", async () => {
  const calls = [];
  await assert.rejects(runGeminiModelChain({
    operation: "test",
    models: ["primary", "fallback", "lite", "extra", "ignored"],
    invoke: async (model) => {
      calls.push(model);
      const error = new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand."}}');
      error.status = 503;
      throw error;
    },
    logger: { error() {}, warn() {}, info() {} },
  }), (error) => {
    assert.ok(error instanceof GeminiModelChainError);
    assert.deepEqual(error.attemptedModels, ["primary", "fallback", "lite", "extra"]);
    assert.equal(error.status, 503);
    assert.match(error.message, /temporarily overloaded/);
    assert.doesNotMatch(error.message, /\{"error"/);
    return true;
  });

  assert.deepEqual(calls, ["primary", "fallback", "lite", "extra"]);
});
