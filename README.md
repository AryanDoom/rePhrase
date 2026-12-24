# Rephrase

Rephrase takes a rough prompt and makes it a little clearer. It keeps your original intent and avoids adding requirements you didn’t ask for.

![Screenshot of the Rephrase prompt interface](public/rephrase-interface.png)

You can use Rephrase as an OpenCode tool or through its small local web page.

## Get started

Install the dependencies from the project folder:

```bash
npm install
```

Add your Gemini API key to a `.env` file in the project folder:

```env
GEMINI_API_KEY=your-key
```

You can also set `GEMINI_API_KEY` in your environment. Environment variables take priority over values in `.env`. To use a different model, set `GEMINI_MODEL`; the default is `gemini-3.8-flash`.

## Use the web page

On Windows, run the launcher from PowerShell:

```powershell
.\doom_run.ps1
```

It starts the local server and opens the prompt page at `http://127.0.0.1:6768/`. Paste a prompt into the bar at the bottom and press Enter or use the send button. Shift+Enter adds a line break. When the rewrite is ready, use **Copy** to put it on your clipboard.

## Use the OpenCode tool

OpenCode loads the `rephrase` tool from `.opencode/tools`. Ask it to rewrite a prompt, or call it directly with a request such as:

> Rewrite this prompt: “make this code faster and fix the weird errors when multiple requests come in”

The tool returns a clearer version that’s ready to use.

## Development

Run the project checks with:

```bash
npm test
```

The tool maps common Gemini and network failures to readable error codes, including `RATE_LIMIT`, `AUTH_ERROR`, `MODEL_NOT_FOUND`, `UPSTREAM_ERROR`, and `NETWORK_ERROR`. It also redacts API keys from error messages.
