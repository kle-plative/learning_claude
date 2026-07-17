/**
 * Multi-tool agentic loop against the Claude Messages API.
 *
 * Run with:
 *   ANTHROPIC_API_KEY=sk-ant-... npx tsx scripts/agent-loop.ts
 */
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const MODEL = "claude-opus-4-8";
const MAX_TOKENS = 4096;

// Safety cap only — the loop is expected to exit via stop_reason well before this.
const MAX_ITERATIONS = 20;

// --- Tool 1: calculator -----------------------------------------------------

const calculatorTool: Anthropic.Tool = {
  name: "calculator",
  description:
    "Evaluate a basic arithmetic expression (+, -, *, /, parentheses) and return the numeric result. Use this any time the user needs a calculation performed.",
  input_schema: {
    type: "object",
    properties: {
      expression: {
        type: "string",
        description: "Arithmetic expression to evaluate, e.g. '12 * (4 + 3)'",
      },
    },
    required: ["expression"],
  },
};

function calculate(expression: string): string {
  const sanitized = expression.replace(/\s+/g, "");
  if (!/^[0-9+\-*/().]+$/.test(sanitized)) {
    throw new Error(`Invalid characters in expression: ${expression}`);
  }

  let result: unknown;
  try {
    result = Function(`"use strict"; return (${sanitized});`)();
  } catch {
    throw new Error(`Could not evaluate expression: ${expression}`);
  }

  if (typeof result !== "number" || !Number.isFinite(result)) {
    throw new Error(`Expression did not evaluate to a finite number: ${expression}`);
  }

  return String(result);
}

// --- Tool 2: web search (mock stub) -----------------------------------------

const webSearchTool: Anthropic.Tool = {
  name: "web_search",
  description:
    "Search the web for information on a topic and return a short list of results (title, url, snippet). Use this when you need a fact or figure you don't already know.",
  input_schema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "The search query",
      },
    },
    required: ["query"],
  },
};

// Deterministic mock facts so the multi-step demo below is reproducible.
// Keyed by the set of words that must all appear in the query (in any order/phrasing).
const MOCK_FACTS: { keywords: string[]; snippet: string }[] = [
  {
    keywords: ["tokyo", "population"],
    snippet:
      "The Greater Tokyo Area has an estimated population of approximately 37,400,000 people.",
  },
];

function webSearch(query: string): string {
  const queryWords = query.toLowerCase();
  const match = MOCK_FACTS.find((fact) =>
    fact.keywords.every((keyword) => queryWords.includes(keyword)),
  );

  const snippet =
    match?.snippet ??
    `Mock result: no live web access is configured, so this is placeholder content for the query "${query}".`;

  const results = [
    {
      title: `Result for: ${query}`,
      url: `https://example.com/search?q=${encodeURIComponent(query)}`,
      snippet,
    },
  ];

  return JSON.stringify(results);
}

// --- Tool dispatch -----------------------------------------------------------

const tools: Anthropic.Tool[] = [calculatorTool, webSearchTool];

function executeTool(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case "calculator":
      return calculate(input.expression as string);
    case "web_search":
      return webSearch(input.query as string);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// --- The agentic loop ---------------------------------------------------------

async function runAgentLoop(userMessage: string): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userMessage }];

  let iteration = 0;

  while (true) {
    iteration++;
    if (iteration > MAX_ITERATIONS) {
      console.warn(
        `[safety] Hit MAX_ITERATIONS (${MAX_ITERATIONS}) without reaching end_turn. Aborting.`,
      );
      throw new Error("Agent loop exceeded the safety iteration cap");
    }

    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      tools,
      messages,
    });

    console.log(`[iteration ${iteration}] stop_reason=${response.stop_reason}`);

    if (response.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: response.content });

      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );

      const toolResults: Anthropic.ToolResultBlockParam[] = toolUseBlocks.map((block) => {
        console.log(`  -> calling tool "${block.name}" with`, block.input);
        try {
          const result = executeTool(block.name, block.input as Record<string, unknown>);
          return { type: "tool_result", tool_use_id: block.id, content: result };
        } catch (err) {
          return {
            type: "tool_result",
            tool_use_id: block.id,
            content: err instanceof Error ? err.message : String(err),
            is_error: true,
          };
        }
      });

      messages.push({ role: "user", content: toolResults });
      continue;
    }

    if (response.stop_reason === "end_turn") {
      const textBlock = response.content.find(
        (block): block is Anthropic.TextBlock => block.type === "text",
      );
      return textBlock?.text ?? "";
    }

    throw new Error(`Unhandled stop_reason: ${response.stop_reason}`);
  }
}

// --- Manual test -------------------------------------------------------------

async function main() {
  console.log("=== Test 1: single tool call (calculator) ===");
  const answer1 = await runAgentLoop("What is 843 * 12?");
  console.log("Final answer:", answer1, "\n");

  console.log("=== Test 2: sequential tool calls (search, then calculate) ===");
  const answer2 = await runAgentLoop(
    "Search for the population of Tokyo, then calculate what 2% of that population is.",
  );
  console.log("Final answer:", answer2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
