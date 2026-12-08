import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";
export const DEFAULT_GEMINI_FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];
export const MAX_GEMINI_MODEL_ATTEMPTS = 4;

export function getGeminiModelChain(env = process.env) {
  const primary = String(env.GEMINI_MODEL || "").trim() || DEFAULT_GEMINI_MODEL;
  const configuredFallbacks = String(env.GEMINI_FALLBACK_MODELS || "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  const fallbacks = configuredFallbacks.length
    ? [...configuredFallbacks, ...DEFAULT_GEMINI_FALLBACK_MODELS]
    : DEFAULT_GEMINI_FALLBACK_MODELS;
  return [...new Set([primary, ...fallbacks])].slice(0, MAX_GEMINI_MODEL_ATTEMPTS);
}

export function getGeminiApiKey(env = process.env) {
  const key = String(env.GEMINI_API_KEY || "").trim();
  if (!key || /^your_.+_key_here$/i.test(key) || /^replace-with-/i.test(key)) return null;
  return key;
}

export function hasGeminiApiKey(env = process.env) {
  return Boolean(getGeminiApiKey(env));
}

function statusOf(error) {
  const status = Number(error?.status);
  return Number.isInteger(status) ? status : 0;
}

export function isRetryableGeminiError(error) {
  const status = statusOf(error);
  const message = String(error?.message || "");
  const code = String(error?.code || error?.cause?.code || "");

  if ([404, 408, 429, 500, 502, 503, 504].includes(status)) return true;
  if (/quota|rate.?limit|resource.?exhausted|overloaded/i.test(`${code} ${message}`)) return true;
  return false;
}

function isQuotaExceeded(error) {
  const code = String(error?.code || error?.cause?.code || "");
  return statusOf(error) === 429 || /daily|per.?day|quota|resource.?exhausted/i.test(`${code} ${error?.message || ""}`);
}

export class GeminiModelChainError extends Error {
  constructor(lastError, attemptedModels, quotaExceeded) {
    const status = quotaExceeded ? 429 : statusOf(lastError);
    const message = String(lastError?.message || "");
    const userMessage = quotaExceeded
      ? "The AI model's daily request limit or quota has been exceeded across the configured Gemini models. Please try again after the quota resets or use a model with available quota."
      : status === 503
        ? "Gemini is temporarily overloaded across the configured models. Please wait a moment and try again."
        : /rate.?limit/i.test(message)
          ? "Gemini is rate-limited across the configured models. Please try again later."
        : status === 404
          ? "The configured Gemini models are unavailable. Check GEMINI_MODEL and GEMINI_FALLBACK_MODELS."
          : `Gemini requests failed across the configured models (HTTP ${status || "unknown"}). Check the server logs.`;
    super(userMessage);
    this.name = "GeminiModelChainError";
    this.status = status;
    this.code = lastError?.code;
    this.attemptedModels = attemptedModels;
    this.quotaExceeded = quotaExceeded;
    this.cause = lastError;
  }
}

export async function runGeminiModelChain({ operation, models, invoke, logger = console }) {
  const modelChain = [...new Set(models)].slice(0, MAX_GEMINI_MODEL_ATTEMPTS);
  if (!modelChain.length) throw new Error("At least one Gemini model must be configured.");

  const attemptedModels = [];
  let lastError;
  let quotaExceeded = false;
  for (const [index, model] of modelChain.entries()) {
    attemptedModels.push(model);
    const startedAt = Date.now();
    try {
      const response = await invoke(model);
      logger.info("Gemini model request succeeded", {
        operation,
        provider: "gemini",
        model,
        attemptedModels,
        durationMs: Date.now() - startedAt,
      });
      return { response, model, attemptedModels };
    } catch (error) {
      lastError = error;
      quotaExceeded ||= isQuotaExceeded(error);
      const retryable = isRetryableGeminiError(error);
      logger.error("Gemini model request failed", {
        operation,
        provider: "gemini",
        model,
        status: statusOf(error) || undefined,
        code: error?.code || error?.cause?.code,
        retryable,
        quotaExceeded: isQuotaExceeded(error),
        durationMs: Date.now() - startedAt,
      });

      const nextModel = modelChain[index + 1];
      if (!retryable || !nextModel) break;
      logger.warn("Switching Gemini model", { operation, from: model, to: nextModel });
    }
  }

  throw new GeminiModelChainError(lastError, attemptedModels, quotaExceeded);
}

export async function generateWithGeminiFallback({ operation, request }) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { retryOptions: { attempts: 1 } },
  });
  return runGeminiModelChain({
    operation,
    models: getGeminiModelChain(),
    invoke: (model) => client.models.generateContent({ ...request, model }),
  });
}
