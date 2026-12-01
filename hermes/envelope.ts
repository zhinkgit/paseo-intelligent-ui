import type { IntelligentUiPayload } from "../shared/schema";
import {
  measureUtf8BytesLite,
  validateIntelligentUiPayloadLite,
} from "../shared/validate-lite";

export const HERMES_PLUGIN_ID = "hermes-intelligent-ui";
export const HERMES_VIRTUAL_PREFIX = "/virtual/hermes-intelligent-ui/";
export const HERMES_ENVELOPE_VERSION = 1;
/**
 * Bounded envelope size for Hermes tool result delivery.
 * Kept conservatively at 16 KiB so typical cards remain well within Hermes
 * per-result and per-turn history budgets.
 */
export const HERMES_MAX_ENVELOPE_BYTES = 16 * 1024;
export const HERMES_MAX_RAW_STRING_BYTES = 24 * 1024;
const MAX_PRECHECK_DEPTH = 16;
const MAX_PRECHECK_NODES = 1500;

export interface HermesUiEnvelope {
  schemaVersion: 1;
  anchor: string;
  media: string;
  instruction: string;
  payload: IntelligentUiPayload;
}

export function buildVirtualAnchor(widgetId: string): string {
  return `${HERMES_VIRTUAL_PREFIX}${widgetId}.json`;
}

export function parseVirtualAnchor(path: string): string | null {
  if (!path.startsWith(HERMES_VIRTUAL_PREFIX) || !path.endsWith(".json")) {
    return null;
  }
  const id = path.slice(HERMES_VIRTUAL_PREFIX.length, -".json".length);
  if (!id || !/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
    return null;
  }
  return id;
}

function checkObjectBudget(
  value: unknown,
  depth = 0,
  counter = { nodes: 0 },
): { ok: true } | { ok: false; reason: string } {
  if (depth > MAX_PRECHECK_DEPTH) {
    return { ok: false, reason: "Envelope object exceeds maximum nesting depth." };
  }
  counter.nodes += 1;
  if (counter.nodes > MAX_PRECHECK_NODES) {
    return { ok: false, reason: "Envelope object exceeds maximum node budget." };
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const r = checkObjectBudget(item, depth + 1, counter);
      if (!r.ok) return r;
    }
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      const r = checkObjectBudget(v, depth + 1, counter);
      if (!r.ok) return r;
    }
  }
  return { ok: true };
}

export type EnvelopeParseResult =
  | { ok: true; envelope: HermesUiEnvelope }
  | { ok: false; reason: string };

/**
 * Safely extracts and validates a versioned Hermes Intelligent UI envelope from
 * either a raw JSON string or a pre-parsed object (`props.result`).
 */
export function parseHermesEnvelope(
  rawResult: unknown,
  expectedPath: string,
): EnvelopeParseResult {
  const expectedWidgetId = parseVirtualAnchor(expectedPath);
  if (!expectedWidgetId) {
    return { ok: false, reason: "Path is not a valid Intelligent UI virtual anchor." };
  }

  let candidate: unknown = rawResult;
  if (typeof rawResult === "string") {
    if (measureUtf8BytesLite(rawResult) > HERMES_MAX_RAW_STRING_BYTES) {
      return { ok: false, reason: "Tool result string exceeds maximum safe size." };
    }
    try {
      candidate = JSON.parse(rawResult);
    } catch {
      return { ok: false, reason: "Tool result is not valid JSON (may have been truncated by history budget)." };
    }
  }

  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ok: false, reason: "Tool result is not an Intelligent UI envelope object." };
  }

  const budget = checkObjectBudget(candidate);
  if (!budget.ok) {
    return { ok: false, reason: budget.reason };
  }

  // Enforce the same serialized byte budget on object inputs as on string inputs.
  if (typeof rawResult !== "string") {
    try {
      const serialized = JSON.stringify(candidate);
      if (measureUtf8BytesLite(serialized) > HERMES_MAX_RAW_STRING_BYTES) {
        return { ok: false, reason: "Tool result object exceeds maximum safe byte budget." };
      }
    } catch {
      return { ok: false, reason: "Tool result object could not be serialized." };
    }
  }

  const obj = candidate as Record<string, unknown>;
  if (obj.schemaVersion !== HERMES_ENVELOPE_VERSION) {
    return { ok: false, reason: "Unsupported or missing envelope schemaVersion." };
  }
  if (obj.anchor !== expectedPath) {
    return { ok: false, reason: "Envelope anchor does not match MEDIA path." };
  }

  const parsedPayload = validateIntelligentUiPayloadLite(obj.payload);
  if (!parsedPayload.ok) {
    return { ok: false, reason: `Invalid UI payload: ${parsedPayload.reason}` };
  }

  if (parsedPayload.data.widgetId !== expectedWidgetId) {
    return { ok: false, reason: "Payload widgetId does not match virtual anchor." };
  }

  return {
    ok: true,
    envelope: {
      schemaVersion: 1,
      anchor: expectedPath,
      media: `MEDIA:${expectedPath}`,
      instruction: typeof obj.instruction === "string" ? obj.instruction : "",
      payload: parsedPayload.data,
    },
  };
}
