import { tool } from "@opencode-ai/plugin";
import { rephrasePrompt } from "../../src/rephrase.js";

export default tool({
  description:
    "Rewrite a rough, informal, or vague prompt into a clearer, more precise prompt without changing its intent. Returns only the rewritten prompt.",
  args: {
    prompt: tool.schema.string().describe("The rough prompt to rephrase"),
  },
  async execute({ prompt }, context) {
    return rephrasePrompt(prompt, { signal: context?.abort });
  },
});
