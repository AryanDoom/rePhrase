# Rephrase

An OpenCode custom tool that rewrites a user's rough, informal, or vague prompt into a clearer, more precise LLM-friendly version — preserving the original intent without inventing new requirements.

## Installation

```bash
cd C:/Code/rephrase
npm install
```

This installs the project dependencies (`@google/genai`, `@opencode-ai/plugin`) and makes the custom tool available to OpenCode.

## Configuration

Set your Gemini API key in one of these locations (in priority order, environment variables override file values):

1. **Environment variable**: `GEMINI_API_KEY=your-key`
2. **Project `.env`** file in the project root: `GEMINI_API_KEY=your-key`
3. **Global config `.env`** at `~/.config/opencode/.env`: `GEMINI_API_KEY=your-key`
4. **OpenCode config dir `.env`** at `$OPENCODE_CONFIG_DIR/.env`

Optional: set `GEMINI_MODEL` to use a different model (defaults to `gemini-3.8-flash`, a free-tier Flash model).

## Usage

OpenCode will automatically register the `rephrase` tool. Invoke it from any session by asking the model to rephrase a prompt, or call it directly via the tools API:

```
Rewrite this prompt: "make this code faster and fix the weird shit happening when multiple requests come"
```

The tool sends the prompt to Gemini with a concise rewriting system prompt and returns only the rewritten text — ready to copy and use immediately.

## Development

```bash
npm test          # run the 10 Jest‑style node:test tests
```

Error codes mapped from Gemini API responses:

- `429` → `RATE_LIMIT` ("Wait briefly and try again.")
- `401/403` → `AUTH_ERROR` ("Check GEMINI_API_KEY.")
- `404` → `MODEL_NOT_FOUND` ("Set GEMINI_MODEL to an available model.")
- `5xx` → `UPSTREAM_ERROR` ("Try again shortly.")
- Network errors → `NETWORK_ERROR`
- `AbortError` → `ABORTED`
- Empty Gemini response → `EMPTY_RESPONSE`
- Invalid/empty prompt → `INVALID_PROMPT` (before any API call)

The API key is **never** included in error messages (redacted to `[redacted]` if present).

## Design

- **No database, no auth, no frontend, no persistent storage**
- **Minimal dependencies** — only `@google/genai` and `@opencode-ai/plugin`
- **Rust not used** — no meaningful benefit for this use case
- **Intent preservation** — the system prompt explicitly forbids adding requirements or inventing details not implied by the original prompt
