import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_MODEL = "gemini-3.8-flash";

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
    this.code = "MISSING_API_KEY";
  }
}

export function parseEnvFile(contents) {
  const values = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

export function defaultEnvPaths() {
  const paths = [];
  if (process.env.OPENCODE_CONFIG_DIR) {
    paths.push(path.join(process.env.OPENCODE_CONFIG_DIR, ".env"));
  }
  paths.push(
    path.join(os.homedir(), ".config", "opencode", ".env"),
    path.resolve(import.meta.dirname, "..", ".env"),
    path.join(process.cwd(), ".env")
  );
  return [...new Set(paths)];
}

export function loadConfig({ env = process.env, envPaths = defaultEnvPaths() } = {}) {
  const values = {};
  for (const filePath of envPaths) {
    let contents;
    try {
      contents = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }
    for (const [key, value] of Object.entries(parseEnvFile(contents))) {
      if (!(key in values)) values[key] = value;
    }
  }

  const apiKey = (env.GEMINI_API_KEY || values.GEMINI_API_KEY || "").trim();
  const model = (env.GEMINI_MODEL || values.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;

  if (!apiKey) {
    throw new ConfigError(
      "GEMINI_API_KEY is not set. Add it to your .env file or environment (see README)."
    );
  }

  return { apiKey, model };
}
