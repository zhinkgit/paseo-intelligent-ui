import { type AgentToolContext, defineAgentTool } from "@getpaseo/plugin/server";
import { z } from "zod";
import { TIMELINE_KIND, TIMELINE_VERSION, TOOL_NAME } from "../shared/constants";
import {
  type IntelligentUiPayload,
  type RenderIntelligentUiInput,
  intelligentUiDataSchema,
  renderIntelligentUiInputSchema,
  validateSerializedPayloadSize,
} from "../shared/schema";

type PaseoApi = AgentToolContext["paseo"];

/**
 * Compact MCP-friendly tool schema (~1 KB) so all providers (Claude, Codex,
 * Antigravity/Gemini, CodeBuddy) accept the declaration without hitting
 * JSON Schema size or deep anyOf limits. Strict bounded validation runs inside
 * publishIntelligentUiWidget via renderIntelligentUiInputSchema.
 */
const compactToolInputSchema = z.object({
  title: z.string().describe("Card title (<= 120 chars)."),
  summary: z.string().optional().describe("Short one-line summary shown above the card."),
  mode: z.enum(["native", "html"]).describe("'native' for interactive cross-platform widgets; 'html' for restricted zero-script HTML/SVG diagrams."),
  height: z.number().int().optional().describe("Initial height in px for html mode (200..720)."),
  native: z
    .object({
      state: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
        .optional()
        .describe("Initial scalar state key-value map."),
      computed: z
        .record(z.string(), z.string())
        .optional()
        .describe("Safe numeric formulas referencing state keys only (+ - * / round/floor/ceil/min/max/abs)."),
      blocks: z
        .array(z.record(z.string(), z.unknown()))
        .describe(
          "Native UI blocks (Android/iOS/Desktop/Web): funnel (funnel/pyramid), timeline, quadrant (2x2 matrix), distribution (proportional share bar), flow, walkthrough (prev/next player), checklist, tree, progress, comparison, callout, kv, accordion, stack, text, metric, table, bar_chart, tabs, steps, controls.",
        ),
      actions: z
        .array(
          z.object({
            id: z.string(),
            label: z.string(),
            variant: z.enum(["primary", "secondary"]).optional(),
          }),
        )
        .optional()
        .describe("Optional action buttons for user-confirmed draft insertion."),
    })
    .optional(),
  html: z
    .object({
      code: z.string().describe("Zero-script whitelisted HTML/SVG fragment (no <script>, <style>, <a>, <form>, <img>, comments)."),
      fallbackSummary: z.string().optional().describe("Plain-text fallback shown on mobile."),
    })
    .optional(),
});

function generateWidgetId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `iui_${ts}_${rand}`;
}

export interface PublishWidgetResult {
  ok: true;
  widgetId: string;
  payload: IntelligentUiPayload;
  bytes: number;
}

export interface PublishWidgetError {
  ok: false;
  error: string;
}

export async function publishIntelligentUiWidget(
  paseo: PaseoApi,
  agentId: string,
  rawInput: RenderIntelligentUiInput,
  signal?: AbortSignal,
): Promise<PublishWidgetResult | PublishWidgetError> {
  if (signal?.aborted) {
    return { ok: false, error: "Render Intelligent UI request was aborted." };
  }

  const parsedInput = renderIntelligentUiInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    const details = parsedInput.error.issues.map((i) => i.message).join("; ");
    return { ok: false, error: `Invalid UI payload: ${details}` };
  }

  const widgetId = generateWidgetId();
  const payloadCandidate: IntelligentUiPayload = {
    widgetId,
    title: parsedInput.data.title,
    ...(parsedInput.data.summary ? { summary: parsedInput.data.summary } : {}),
    mode: parsedInput.data.mode,
    ...(parsedInput.data.height !== undefined ? { height: parsedInput.data.height } : {}),
    ...(parsedInput.data.mode === "native" && parsedInput.data.native
      ? { native: parsedInput.data.native }
      : {}),
    ...(parsedInput.data.mode === "html" && parsedInput.data.html
      ? { html: parsedInput.data.html }
      : {}),
  };

  const validated = intelligentUiDataSchema.safeParse(payloadCandidate);
  if (!validated.success) {
    const details = validated.error.issues.map((i) => i.message).join("; ");
    return { ok: false, error: `Normalized UI payload failed validation: ${details}` };
  }

  const sizeCheck = validateSerializedPayloadSize(validated.data);
  if (!sizeCheck.ok) {
    return {
      ok: false,
      error: `UI payload serialized size (${sizeCheck.bytes} bytes) exceeds limit (${sizeCheck.limit} bytes). Please simplify the content.`,
    };
  }

  if (signal?.aborted) {
    return { ok: false, error: "Render Intelligent UI request was aborted." };
  }

  await paseo.agents.ref(agentId).timeline.append({
    type: "plugin",
    id: widgetId,
    kind: TIMELINE_KIND,
    version: TIMELINE_VERSION,
    data: validated.data,
  });

  return {
    ok: true,
    widgetId,
    payload: validated.data,
    bytes: sizeCheck.bytes,
  };
}

export function createRenderIntelligentUiTool(isEnabled: () => Promise<boolean>) {
  return defineAgentTool({
    name: TOOL_NAME,
    title: "Render Intelligent UI",
    description:
      "Render an interactive native UI card (mode: 'native') or a restricted zero-script HTML/SVG visual card (mode: 'html') inline in Paseo's timeline.",
    input: compactToolInputSchema,
    async execute(input, context) {
      if (context.signal.aborted) {
        return {
          isError: true,
          text: "Render Intelligent UI request was aborted.",
        };
      }
      if (!(await isEnabled())) {
        return {
          isError: true,
          text: "Paseo Intelligent UI is currently disabled in plugin settings.",
        };
      }

      const result = await publishIntelligentUiWidget(
        context.paseo,
        context.agent.id,
        input as RenderIntelligentUiInput,
        context.signal,
      );
      if (!result.ok) {
        return {
          isError: true,
          text: result.error,
        };
      }

      return {
        text: `Rendered Intelligent UI "${result.payload.title}" (mode: ${result.payload.mode}, widgetId: ${result.widgetId}, ${result.bytes} bytes).`,
      };
    },
  });
}
