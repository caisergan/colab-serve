// @ts-nocheck
/**
 * Fast, reliable compaction for local Qwen4 (NVFP4 / Q8_0) and GLM-5.3-Flash (Maya v3) models.
 *
 * Why this exists:
 *  - Pi's built-in compaction inherits the session's active thinking level (high/max),
 *    causing local reasoning models to burn 9K-32K reasoning tokens (30-70s+) per summary —
 *    tripping MonoCode's 15s Pi RPC timeout or hitting the 32K output cap (stopReason="length").
 *  - This extension intercepts `session_before_compact` ONLY for `local/qwen4*` and
 *    `local/glm-5.3*` / `local/glm53*` models and summarizes with non-thinking sampling,
 *    parallel split-turn execution, and no tool schema (~3-8s total, zero thinking loops):
 *      - Qwen4: `enable_thinking: false`, `temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5`
 *      - GLM-5.3-Flash: `reasoning_effort: "none"` + `enable_thinking: false`, `temperature: 0.7, top_p: 0.9`
 */

const TOOL_RESULT_MAX_CHARS = 1200;
const TOOL_ARG_MAX_CHARS = 900;
const MAX_CONVERSATION_CHARS = 100000;
const RETRY_CONVERSATION_CHARS = 60000;

const SUMMARIZATION_SYSTEM_PROMPT = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a concise, structured checkpoint summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. Do NOT call any tools or output tool_call tags. ONLY output the structured summary.`;

const SUMMARIZATION_PROMPT = `The messages above are a conversation to summarize. Create a structured context checkpoint summary that another LLM will use to continue the work.

Use this EXACT format:

## Goal
[What is the user trying to accomplish? Can be multiple items if the session covers different tasks.]

## Constraints & Preferences
- [Any constraints, preferences, or requirements mentioned by user]
- [Or "(none)" if none were mentioned]

## Progress
### Done
- [x] [Completed tasks/changes]

### In Progress
- [ ] [Current work]

### Blocked
- [Issues preventing progress, if any]

## Key Decisions
- **[Decision]**: [Brief rationale]

## Next Steps
1. [Ordered list of what should happen next]

## Critical Context
- [Any data, examples, or references needed to continue]
- [Or "(none)" if not applicable]

Keep each section concise and information-dense (target 400-700 words). Preserve exact file paths, addresses/offsets, function names, and error messages.`;

const UPDATE_SUMMARIZATION_PROMPT = `The messages above are NEW conversation messages to incorporate into the existing summary provided in <previous-summary> tags.

Update the existing structured summary with new information. RULES:
- PRESERVE all relevant existing information from the previous summary
- ADD new progress, decisions, and context from the new messages
- UPDATE Progress: move completed items from "In Progress" to "Done"
- UPDATE "Next Steps" based on current state
- PRESERVE exact file paths, addresses/offsets, function names, and error messages
- Remove superseded/obsolete details to stay concise (target 400-700 words)

Use this EXACT format:

## Goal
[Preserve existing goals, add new ones if the task expanded]

## Constraints & Preferences
- [Preserve existing, add new ones discovered]

## Progress
### Done
- [x] [Include previously done items AND newly completed items]

### In Progress
- [ ] [Current work - update based on progress]

### Blocked
- [Current blockers - remove if resolved]

## Key Decisions
- **[Decision]**: [Brief rationale]

## Next Steps
1. [Update based on current state]

## Critical Context
- [Preserve important context, add new if needed]

Keep each section concise. Preserve exact file paths, addresses/offsets, function names, and error messages.`;

const TURN_PREFIX_SUMMARIZATION_PROMPT = `The messages above are earlier context from an ongoing conversation. Later messages are stored separately and do not need to be reconstructed.

Create a concise checkpoint of the user's request and the progress shown above. This checkpoint will be placed before the later messages so the conversation can continue with the necessary context.

## Original Request
[What did the user ask for?]

## Progress So Far
- [Key decisions and work completed in these messages]

## Context Needed to Continue
- [Information from these messages needed to understand the later work]

Only summarize information explicitly present above. Do not infer or recreate later messages. Keep it concise (under 600 words).`;

function truncateHeadTail(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const headLen = Math.floor(maxChars * 0.65);
  const tailLen = maxChars - headLen;
  const omitted = text.length - maxChars;
  return `${text.slice(0, headLen)}\n\n[... ${omitted} chars truncated ...]\n\n${text.slice(-tailLen)}`;
}

function extractVisibleText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string" && block.text) {
      parts.push(block.text);
    } else if (block.type === "image") {
      parts.push("[image]");
    }
  }
  return parts.join("\n");
}

function serializeMessages(messages: any[], maxTotalChars: number): string {
  const parts: string[] = [];
  for (const msg of messages || []) {
    if (!msg || typeof msg !== "object") continue;
    const role = msg.role;
    if (role === "user") {
      const txt = extractVisibleText(msg.content);
      if (txt) parts.push(`[User]: ${truncateHeadTail(txt, 8000)}`);
    } else if (role === "assistant") {
      const content = Array.isArray(msg.content) ? msg.content : [];
      const textParts: string[] = [];
      const toolCalls: string[] = [];
      for (const block of content) {
        if (!block || typeof block !== "object") continue;
        // Explicitly omit thinking blocks to keep compaction fast & immune to CoT loops
        if (block.type === "text" && typeof block.text === "string" && block.text) {
          textParts.push(block.text);
        } else if (block.type === "toolCall" && typeof block.name === "string") {
          const args = block.arguments && typeof block.arguments === "object" ? block.arguments : {};
          const argsStr = Object.entries(args)
            .map(([k, v]) => {
              const s = JSON.stringify(v);
              return `${k}=${s && s.length > TOOL_ARG_MAX_CHARS ? JSON.stringify(truncateHeadTail(String(v), TOOL_ARG_MAX_CHARS)) : s}`;
            })
            .join(", ");
          toolCalls.push(`${block.name}(${argsStr})`);
        }
      }
      if (textParts.length > 0) {
        parts.push(`[Assistant]: ${truncateHeadTail(textParts.join("\n"), 6000)}`);
      }
      if (toolCalls.length > 0) {
        parts.push(`[Assistant tool calls]: ${toolCalls.join("; ")}`);
      }
    } else if (role === "toolResult") {
      const txt = extractVisibleText(msg.content);
      if (txt) parts.push(`[Tool result]: ${truncateHeadTail(txt, TOOL_RESULT_MAX_CHARS)}`);
    } else if (role === "bashExecution") {
      if (!msg.excludeFromContext) {
        const cmd = typeof msg.command === "string" ? msg.command : "";
        const out = typeof msg.output === "string" ? truncateHeadTail(msg.output, TOOL_RESULT_MAX_CHARS) : "";
        parts.push(`[Bash]: $ ${cmd}\n${out}`);
      }
    } else if (role === "compactionSummary" || role === "branchSummary") {
      if (typeof msg.summary === "string" && msg.summary) {
        parts.push(`[Summary]: ${msg.summary}`);
      }
    } else if (role === "custom") {
      const txt = extractVisibleText(msg.content);
      if (txt) parts.push(`[Custom]: ${truncateHeadTail(txt, 4000)}`);
    }
  }
  const joined = parts.join("\n\n");
  if (joined.length <= maxTotalChars) return joined;
  const headKeep = Math.min(20000, Math.floor(maxTotalChars * 0.15));
  const tailKeep = maxTotalChars - headKeep;
  const omitted = joined.length - maxTotalChars;
  return `${joined.slice(0, headKeep)}\n\n[... ${omitted} characters of middle turns omitted to stay within fast compaction budget ...]\n\n${joined.slice(-tailKeep)}`;
}

function collectFileLists(preparation: any, branchEntries: any[]): { readFiles: string[]; modifiedFiles: string[] } {
  const readSet = new Set<string>();
  const modifiedSet = new Set<string>();

  // Preserve file lists from any previous compaction entry (including fromHook: true)
  if (Array.isArray(branchEntries)) {
    for (let i = branchEntries.length - 1; i >= 0; i--) {
      const entry = branchEntries[i];
      if (entry?.type === "compaction") {
        const details = entry.details;
        if (details && typeof details === "object") {
          if (Array.isArray(details.readFiles)) {
            for (const f of details.readFiles) if (typeof f === "string") readSet.add(f);
          }
          if (Array.isArray(details.modifiedFiles)) {
            for (const f of details.modifiedFiles) if (typeof f === "string") modifiedSet.add(f);
          }
        }
        break;
      }
    }
  }

  const fileOps = preparation?.fileOps;
  if (fileOps) {
    if (fileOps.read) for (const f of fileOps.read) readSet.add(f);
    if (fileOps.written) for (const f of fileOps.written) modifiedSet.add(f);
    if (fileOps.edited) for (const f of fileOps.edited) modifiedSet.add(f);
  }

  const readFiles = [...readSet].filter((f) => !modifiedSet.has(f)).sort();
  const modifiedFiles = [...modifiedSet].sort();
  return { readFiles, modifiedFiles };
}

function formatFileOperations(readFiles: string[], modifiedFiles: string[]): string {
  const sections: string[] = [];
  if (readFiles.length > 0) sections.push(`<read-files>\n${readFiles.join("\n")}\n</read-files>`);
  if (modifiedFiles.length > 0) sections.push(`<modified-files>\n${modifiedFiles.join("\n")}\n</modified-files>`);
  return sections.length > 0 ? `\n\n${sections.join("\n\n")}` : "";
}

function cleanSummaryText(raw: string): string {
  // Strip any stray <think>...</think> or <tool_call>...</tool_call> tags defensively
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .trim();
}

function toPiUsage(rawUsage: any) {
  const input = Number(rawUsage?.prompt_tokens ?? 0);
  const output = Number(rawUsage?.completion_tokens ?? 0);
  const cacheRead = Number(rawUsage?.prompt_tokens_details?.cached_tokens ?? 0);
  return {
    input: Math.max(0, input - cacheRead),
    output,
    cacheRead,
    cacheWrite: 0,
    totalTokens: input + output,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
}

function mergeUsage(a: any, b: any) {
  if (!a) return b;
  if (!b) return a;
  return {
    input: (a.input || 0) + (b.input || 0),
    output: (a.output || 0) + (b.output || 0),
    cacheRead: (a.cacheRead || 0) + (b.cacheRead || 0),
    cacheWrite: (a.cacheWrite || 0) + (b.cacheWrite || 0),
    totalTokens: (a.totalTokens || 0) + (b.totalTokens || 0),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
}

async function callLocalNonThinking(
  endpointUrl: string,
  apiKey: string,
  modelId: string,
  isGlm53: boolean,
  promptText: string,
  maxTokens: number,
  signal: AbortSignal | undefined,
): Promise<{ text: string; finishReason: string; usage: any }> {
  const payload = isGlm53
    ? {
        model: modelId,
        messages: [
          { role: "system", content: SUMMARIZATION_SYSTEM_PROMPT },
          { role: "user", content: promptText },
        ],
        max_tokens: maxTokens,
        temperature: 0.7,
        top_p: 0.9,
        reasoning_effort: "none",
        stream: false,
        chat_template_kwargs: {
          enable_thinking: false,
        },
      }
    : {
        model: modelId,
        messages: [
          { role: "system", content: SUMMARIZATION_SYSTEM_PROMPT },
          { role: "user", content: promptText },
        ],
        max_tokens: maxTokens,
        temperature: 0.7,
        top_p: 0.8,
        top_k: 20,
        presence_penalty: 1.5,
        stream: false,
        chat_template_kwargs: {
          enable_thinking: false,
        },
      };

  const res = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0];
  const msg = choice?.message ?? {};
  const rawText = typeof msg.content === "string" ? msg.content : "";
  const text = cleanSummaryText(rawText);
  const finishReason = String(choice?.finish_reason ?? "stop");
  return { text, finishReason, usage: toPiUsage(data?.usage) };
}

async function summarizeWithRetry(
  endpointUrl: string,
  apiKey: string,
  modelId: string,
  isGlm53: boolean,
  messages: any[],
  previousSummary: string | undefined,
  customInstructions: string | undefined,
  isTurnPrefix: boolean,
  signal: AbortSignal | undefined,
): Promise<{ text: string; usage: any }> {
  const buildPrompt = (maxChars: number, extraBrevity: boolean): string => {
    const convText = serializeMessages(messages, maxChars);
    if (isTurnPrefix) {
      let p = `# Conversation\n${convText}\n\n# Instructions\n${TURN_PREFIX_SUMMARIZATION_PROMPT}`;
      if (customInstructions) p += `\n\nAdditional focus: ${customInstructions}`;
      if (extraBrevity) p += `\n\nBe extremely brief (under 350 words).`;
      return p;
    }
    let base = previousSummary ? UPDATE_SUMMARIZATION_PROMPT : SUMMARIZATION_PROMPT;
    if (customInstructions) base += `\n\nAdditional focus: ${customInstructions}`;
    if (extraBrevity) base += `\n\nIMPORTANT: Keep the ENTIRE summary under 800 words so it completes cleanly without truncation.`;
    let p = `<conversation>\n${convText}\n</conversation>\n\n`;
    if (previousSummary) p += `<previous-summary>\n${previousSummary}\n</previous-summary>\n\n`;
    return p + base;
  };

  const firstMaxTokens = isTurnPrefix ? 1200 : 2560;
  const first = await callLocalNonThinking(
    endpointUrl,
    apiKey,
    modelId,
    isGlm53,
    buildPrompt(MAX_CONVERSATION_CHARS, false),
    firstMaxTokens,
    signal,
  );
  if (first.text && first.finishReason !== "length") {
    return { text: first.text, usage: first.usage };
  }

  // Retry once with stricter brevity & trimmed middle context if truncated or empty
  const second = await callLocalNonThinking(
    endpointUrl,
    apiKey,
    modelId,
    isGlm53,
    buildPrompt(RETRY_CONVERSATION_CHARS, true),
    isTurnPrefix ? 900 : 1800,
    signal,
  );
  if (second.text) {
    return { text: second.text, usage: mergeUsage(first.usage, second.usage) };
  }
  if (first.text) {
    return { text: first.text, usage: first.usage };
  }
  throw new Error(`${isGlm53 ? "GLM-5.3" : "Qwen4"} fast compaction returned empty summary`);
}

export default function (pi: any) {
  pi.on("session_before_compact", async (event: any, ctx: any) => {
    const model = ctx?.model;
    if (!model || model.provider !== "local" || typeof model.id !== "string") {
      return undefined;
    }
    const lowerId = model.id.toLowerCase();
    const isQwen4 = lowerId.startsWith("qwen4");
    const isGlm53 = lowerId.startsWith("glm-5.3") || lowerId.startsWith("glm53");
    if (!isQwen4 && !isGlm53) {
      return undefined;
    }
    const baseUrl = typeof model.baseUrl === "string" ? model.baseUrl.replace(/\/+$/, "") : "";
    if (!baseUrl) {
      return undefined;
    }

    const prep = event?.preparation;
    if (!prep?.firstKeptEntryId) {
      return undefined;
    }
    const messagesToSummarize = Array.isArray(prep.messagesToSummarize) ? prep.messagesToSummarize : [];
    const turnPrefixMessages = Array.isArray(prep.turnPrefixMessages) ? prep.turnPrefixMessages : [];
    if (messagesToSummarize.length === 0 && turnPrefixMessages.length === 0) {
      return undefined;
    }

    const endpointUrl = `${baseUrl}/chat/completions`;
    let apiKey = "sk-local";
    try {
      const resolved = await ctx?.modelRegistry?.getApiKey?.(model);
      if (typeof resolved === "string" && resolved.length > 0) {
        apiKey = resolved;
      }
    } catch {
      // Fallback to sk-local
    }

    try {
      let summary = "";
      let usage: any;

      if (prep.isSplitTurn && turnPrefixMessages.length > 0) {
        const tasks: Array<Promise<{ text: string; usage: any }>> = [];
        const hasHistory = messagesToSummarize.length > 0;
        if (hasHistory) {
          tasks.push(
            summarizeWithRetry(
              endpointUrl,
              apiKey,
              model.id,
              isGlm53,
              messagesToSummarize,
              prep.previousSummary,
              event.customInstructions,
              false,
              event.signal,
            ),
          );
        }
        tasks.push(
          summarizeWithRetry(
            endpointUrl,
            apiKey,
            model.id,
            isGlm53,
            turnPrefixMessages,
            undefined,
            event.customInstructions,
            true,
            event.signal,
          ),
        );

        const results = await Promise.all(tasks);
        const historyText = hasHistory ? results[0].text : (prep.previousSummary ?? "No prior history.");
        const turnPrefixRes = hasHistory ? results[1] : results[0];
        summary = `${historyText}\n\n---\n\n**Turn Context (split turn):**\n\n${turnPrefixRes.text}`;
        usage = hasHistory ? mergeUsage(results[0].usage, turnPrefixRes.usage) : turnPrefixRes.usage;
      } else {
        const res = await summarizeWithRetry(
          endpointUrl,
          apiKey,
          model.id,
          isGlm53,
          messagesToSummarize,
          prep.previousSummary,
          event.customInstructions,
          false,
          event.signal,
        );
        summary = res.text;
        usage = res.usage;
      }

      const { readFiles, modifiedFiles } = collectFileLists(prep, event.branchEntries);
      summary += formatFileOperations(readFiles, modifiedFiles);

      return {
        compaction: {
          summary,
          firstKeptEntryId: prep.firstKeptEntryId,
          tokensBefore: prep.tokensBefore,
          usage,
          details: { readFiles, modifiedFiles },
        },
      };
    } catch (err: any) {
      if (event?.signal?.aborted) {
        throw err;
      }
      // Fall back to Pi's default compactor on unexpected errors
      process.stderr.write(`[qwen4-fast-compaction] fallback to default compactor: ${err?.message || err}\n`);
      return undefined;
    }
  });
}
