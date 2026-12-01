import { z } from "zod";
import {
  type IntelligentUiPayload,
  intelligentUiDataSchema,
  measureUtf8Bytes,
  renderIntelligentUiInputSchema,
} from "../shared/schema";
import {
  HERMES_ENVELOPE_VERSION,
  HERMES_MAX_ENVELOPE_BYTES,
  type HermesUiEnvelope,
  buildVirtualAnchor,
  parseHermesEnvelope,
} from "./envelope";

z.config({ jitless: true });

const MAX_STDIN_BYTES = 96 * 1024;

function generateWidgetId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `iui_${ts}_${rand}`;
}

export function validateAndWrapForHermes(
  rawInput: unknown,
): { ok: true; envelope: HermesUiEnvelope; bytes: number } | { ok: false; error: string } {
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

  const anchor = buildVirtualAnchor(widgetId);
  const media = `MEDIA:${anchor}`;
  const envelope: HermesUiEnvelope = {
    schemaVersion: HERMES_ENVELOPE_VERSION,
    anchor,
    media,
    instruction: `Include "${media}" on its own line in your reply together with a brief text summary so HermesWeb renders the interactive card inline. Do not repeat the raw JSON.`,
    payload: validated.data,
  };

  const serialized = JSON.stringify(envelope);
  const bytes = measureUtf8Bytes(serialized);
  if (bytes > HERMES_MAX_ENVELOPE_BYTES) {
    return {
      ok: false,
      error: `UI envelope size (${bytes} bytes) exceeds Hermes limit (${HERMES_MAX_ENVELOPE_BYTES} bytes). Please simplify the card.`,
    };
  }

  // Run the exact consumer-side envelope check so producer and consumer share identical budgets.
  const consumerCheck = parseHermesEnvelope(envelope, anchor);
  if (!consumerCheck.ok) {
    return {
      ok: false,
      error: `UI envelope failed consumer precheck: ${consumerCheck.reason}`,
    };
  }

  return { ok: true, envelope, bytes };
}

async function runCli() {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of process.stdin) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_STDIN_BYTES) {
      process.stdout.write(
        JSON.stringify({ ok: false, error: `Input exceeds ${MAX_STDIN_BYTES} bytes.` }),
      );
      process.exit(0);
    }
    chunks.push(buf);
  }

  const rawText = Buffer.concat(chunks).toString("utf8").trim();
  if (!rawText) {
    process.stdout.write(JSON.stringify({ ok: false, error: "Empty input." }));
    process.exit(0);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    process.stdout.write(JSON.stringify({ ok: false, error: "Input is not valid JSON." }));
    process.exit(0);
  }

  const result = validateAndWrapForHermes(parsedJson);
  process.stdout.write(JSON.stringify(result));
}

const isMain =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  (process.argv[1].endsWith("validator.mjs") || process.argv[1].endsWith("validate-cli.ts"));

if (isMain) {
  void runCli();
}
