import { GoogleGenAI } from "@google/genai";
import { DEFAULT_MODEL, loadConfig } from "./config.js";
import { SYSTEM_PROMPT } from "./system-prompt.js";

export class RephraseError extends Error {
  constructor(message, code = "API_ERROR", cause) {
    super(message, { cause });
    this.name = "RephraseError";
    this.code = code;
  }
}

function sanitize(text, apiKey) {
  let message = typeof text === "string" ? text : "";
  if (apiKey) message = message.replaceAll(apiKey, "[redacted]");
  return message.slice(0, 300);
}

function normalizeError(error, { model, apiKey }) {
  if (error instanceof RephraseError || error?.name === "ConfigError") {
    return new RephraseError(error.message, error.code || "API_ERROR", error);
  }

  if (error?.name === "AbortError" || error?.code === "ABORT_ERR") {
    return new RephraseError("Rephrase request was cancelled.", "ABORTED", error);
  }

  const status = error?.status ?? error?.statusCode ?? error?.response?.status;
  if (status === 429) {
    return new RephraseError(
      "Gemini rate limit reached (429). Wait briefly and try again.",
      "RATE_LIMIT",
      error
    );
  }
  if (status === 401 || status === 403) {
    return new RephraseError(
      "Gemini rejected the API key (401/403). Check GEMINI_API_KEY.",
      "AUTH_ERROR",
      error
    );
  }
  if (status === 404) {
    return new RephraseError(
      `Gemini model "${model}" was not found (404). Set GEMINI_MODEL to an available model.`,
      "MODEL_NOT_FOUND",
      error
    );
  }
  if (typeof status === "number" && status >= 500) {
    return new RephraseError(
      `Gemini service is temporarily unavailable (${status}). Try again shortly.`,
      "UPSTREAM_ERROR",
      error
    );
  }

  const message = sanitize(error?.message, apiKey);
  if (/fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|network/i.test(message)) {
    return new RephraseError(
      "Could not reach the Gemini API. Check your network connection and try again.",
      "NETWORK_ERROR",
      error
    );
  }

  return new RephraseError(`Gemini request failed: ${message || "unknown error"}`, "API_ERROR", error);
}

export async function rephrasePrompt(prompt, options = {}) {
  if (typeof prompt !== "string" || !prompt.trim()) {
    throw new RephraseError("Prompt must be a non-empty string.", "INVALID_PROMPT");
  }

  let apiKey = options.apiKey;
  let model = options.model;
  if (!apiKey || !model) {
    let config;
    try {
      config = loadConfig({ env: options.env, envPaths: options.envPaths });
    } catch (error) {
      if (error.code === "MISSING_API_KEY" && apiKey) {
        config = { apiKey, model: DEFAULT_MODEL };
      } else {
        throw new RephraseError(error.message, "MISSING_API_KEY", error);
      }
    }
    apiKey ??= config.apiKey;
    model ??= config.model;
  }
  if (!apiKey) {
    throw new RephraseError("GEMINI_API_KEY is not set.", "MISSING_API_KEY");
  }

  const client = options.client ?? new GoogleGenAI({ apiKey });

  let response;
  try {
    response = await client.models.generateContent({
      model,
      contents: prompt.trim(),
      config: {
        systemInstruction: SYSTEM_PROMPT,
        ...(options.signal ? { abortSignal: options.signal } : {}),
      },
    });
  } catch (error) {
    throw normalizeError(error, { model, apiKey });
  }

  const rewritten = typeof response?.text === "string" ? response.text.trim() : "";
  if (!rewritten) {
    throw new RephraseError(
      "Gemini returned an empty response. Try again or set GEMINI_MODEL to another model.",
      "EMPTY_RESPONSE"
    );
  }
  return rewritten;
}
