import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { rephrasePrompt, RephraseError } from "../src/rephrase.js";
import { SYSTEM_PROMPT } from "../src/system-prompt.js";
import { DEFAULT_MODEL, loadConfig, parseEnvFile } from "../src/config.js";
import rephraseTool from "../.opencode/tools/rephrase.js";

function mockClient({ text = "Rewritten prompt.", error, calls = [] } = {}) {
  return {
    models: {
      async generateContent(request) {
        calls.push(request);
        if (error) throw error;
        return { text };
      },
    },
  };
}

const baseOptions = { apiKey: "test-key", model: DEFAULT_MODEL };

test("sends the original prompt and rewriting rules to Gemini and returns only the rewritten prompt", async () => {
  const calls = [];
  const input = "make this code faster and fix the weird shit happening when multiple requests come";
  const expected =
    "Analyze the existing codebase for performance bottlenecks, particularly in concurrent request handling. Identify potential race conditions, shared-state conflicts and blocking operations. Improve performance while preserving existing functionality.";
  const client = mockClient({ text: `  ${expected}\n`, calls });

  const result = await rephrasePrompt(input, { ...baseOptions, client });

  assert.equal(result, expected);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, DEFAULT_MODEL);
  assert.equal(calls[0].contents, input);
  assert.equal(calls[0].config.systemInstruction, SYSTEM_PROMPT);
});

test("system prompt preserves intent and forbids invented requirements", () => {
  assert.match(SYSTEM_PROMPT, /Preserve the original meaning, intent/);
  assert.match(SYSTEM_PROMPT, /Do not add requirements or invent details/);
  assert.match(SYSTEM_PROMPT, /preserve the ambiguity instead of guessing/);
  assert.match(SYSTEM_PROMPT, /without making simple prompts longer or more complicated/);
  assert.match(SYSTEM_PROMPT, /Return only the rewritten prompt/);
});

test("passes abort signal to the SDK", async () => {
  const calls = [];
  const controller = new AbortController();
  const client = mockClient({ calls });

  await rephrasePrompt("fix the bug", {
    ...baseOptions,
    client,
    signal: controller.signal,
  });

  assert.equal(calls[0].config.abortSignal, controller.signal);
});

test("rejects empty or non-string prompts before calling the API", async () => {
  let called = false;
  const client = {
    models: {
      async generateContent() {
        called = true;
        return { text: "x" };
      },
    },
  };

  for (const prompt of ["", "   \n\t ", null, 42]) {
    await assert.rejects(
      () => rephrasePrompt(prompt, { ...baseOptions, client }),
      (error) => error instanceof RephraseError && error.code === "INVALID_PROMPT"
    );
  }
  assert.equal(called, false);
});

test("loads API key and model from an env file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rephrase-env-"));
  try {
    const envFile = path.join(dir, ".env");
    fs.writeFileSync(envFile, "# comment\nGEMINI_API_KEY='file-key'\nGEMINI_MODEL=\"gemini-3.5-flash-lite\"\n");
    const config = loadConfig({ env: {}, envPaths: [envFile] });
    assert.deepEqual(config, { apiKey: "file-key", model: "gemini-3.5-flash-lite" });
    assert.deepEqual(parseEnvFile("A=1\nB=\"two\"\n"), { A: "1", B: "two" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("environment variables override env file values", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rephrase-env-"));
  try {
    const envFile = path.join(dir, ".env");
    fs.writeFileSync(envFile, "GEMINI_API_KEY=file-key\nGEMINI_MODEL=file-model\n");
    const config = loadConfig({
      env: { GEMINI_API_KEY: "env-key", GEMINI_MODEL: "env-model" },
      envPaths: [envFile],
    });
    assert.deepEqual(config, { apiKey: "env-key", model: "env-model" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("defaults to the free-tier Flash model and fails clearly when the key is missing", async () => {
  let called = false;
  const client = mockClient();
  client.models.generateContent = async () => {
    called = true;
    return { text: "x" };
  };

  await assert.rejects(
    () => rephrasePrompt("hello", { env: {}, envPaths: [], client }),
    (error) => error instanceof RephraseError && error.code === "MISSING_API_KEY"
  );
  assert.equal(called, false);
  assert.equal(DEFAULT_MODEL, "gemini-3.8-flash");
});

test("maps API errors to clear codes and never leaks the API key", async () => {
  const secret = "super-secret-api-key";
  const cases = [
    [{ status: 429, message: `Quota exceeded for ${secret}` }, "RATE_LIMIT"],
    [{ status: 401, message: "Unauthorized" }, "AUTH_ERROR"],
    [{ status: 403, message: "Forbidden" }, "AUTH_ERROR"],
    [{ status: 404, message: "Not found" }, "MODEL_NOT_FOUND"],
    [{ status: 503, message: "Unavailable" }, "UPSTREAM_ERROR"],
    [{ message: `fetch failed: ${secret}` }, "NETWORK_ERROR"],
    [{ name: "AbortError", message: "aborted" }, "ABORTED"],
    [{ message: `bad request with ${secret}` }, "API_ERROR"],
  ];

  for (const [error, code] of cases) {
    await assert.rejects(
      () => rephrasePrompt("some prompt", { apiKey: secret, model: DEFAULT_MODEL, client: mockClient({ error }) }),
      (thrown) => {
        assert.ok(thrown instanceof RephraseError);
        assert.equal(thrown.code, code);
        assert.ok(!thrown.message.includes(secret), `leaked key for ${code}`);
        return true;
      }
    );
  }
});

test("rejects an empty Gemini response", async () => {
  await assert.rejects(
    () => rephrasePrompt("hello", { ...baseOptions, client: mockClient({ text: "  \n" }) }),
    (error) => error instanceof RephraseError && error.code === "EMPTY_RESPONSE"
  );
});

test("exposes a native OpenCode custom tool named rephrase", async () => {
  assert.equal(typeof rephraseTool.description, "string");
  assert.ok(rephraseTool.description.length > 0);
  assert.equal(typeof rephraseTool.execute, "function");
  assert.equal(rephraseTool.args.prompt.parse("rough prompt"), "rough prompt");

  await assert.rejects(
    () => rephraseTool.execute({ prompt: "  " }, {}),
    (error) => error instanceof RephraseError && error.code === "INVALID_PROMPT"
  );
});
