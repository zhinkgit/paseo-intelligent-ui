import assert from "node:assert/strict";
import test from "node:test";
import {
  measureUtf8Bytes,
  renderIntelligentUiInputSchema,
  validateSerializedPayloadSize,
} from "../shared/schema.ts";

test("renderIntelligentUiInputSchema accepts valid native document", () => {
  const res = renderIntelligentUiInputSchema.safeParse({
    title: "Test Native",
    mode: "native",
    native: {
      state: { count: 2, mode: "fast", enabled: true },
      computed: { doubled: "count * 2" },
      blocks: [
        { type: "metric", label: "Doubled", value: "{{doubled}}" },
        {
          type: "controls",
          items: [
            { kind: "stepper", bind: "count", label: "Count", min: 0, max: 10, step: 1 },
            { kind: "toggle", bind: "enabled", label: "Enabled" },
            {
              kind: "select",
              bind: "mode",
              label: "Mode",
              options: [
                { label: "Fast", value: "fast" },
                { label: "Slow", value: "slow" },
              ],
            },
          ],
        },
      ],
      actions: [{ id: "apply", label: "Apply" }],
    },
  });
  assert.equal(res.success, true);
});

test("renderIntelligentUiInputSchema rejects mismatched control bind and invalid stepper range", () => {
  const res = renderIntelligentUiInputSchema.safeParse({
    title: "Bad Control",
    mode: "native",
    native: {
      state: { count: "not-a-number" },
      blocks: [
        {
          type: "controls",
          items: [{ kind: "stepper", bind: "count", label: "Count", min: 10, max: 5, step: 1 }],
        },
      ],
    },
  });
  assert.equal(res.success, false);
});

test("renderIntelligentUiInputSchema rejects out-of-range stepper initial value, tiny step, and invalid select initial/duplicate options", () => {
  const outOfRange = renderIntelligentUiInputSchema.safeParse({
    title: "Out of Range",
    mode: "native",
    native: {
      state: { count: 99 },
      blocks: [
        {
          type: "controls",
          items: [{ kind: "stepper", bind: "count", label: "Count", min: 0, max: 10, step: 1 }],
        },
      ],
    },
  });
  assert.equal(outOfRange.success, false);

  const tinyStep = renderIntelligentUiInputSchema.safeParse({
    title: "Tiny Step",
    mode: "native",
    native: {
      state: { count: 0 },
      blocks: [
        {
          type: "controls",
          items: [{ kind: "stepper", bind: "count", label: "Count", min: 0, max: 10, step: 0.00001 }],
        },
      ],
    },
  });
  assert.equal(tinyStep.success, false);

  const badSelect = renderIntelligentUiInputSchema.safeParse({
    title: "Bad Select",
    mode: "native",
    native: {
      state: { tier: "unknown" },
      blocks: [
        {
          type: "controls",
          items: [
            {
              kind: "select",
              bind: "tier",
              label: "Tier",
              options: [
                { label: "A", value: "a" },
                { label: "A2", value: "a" },
              ],
            },
          ],
        },
      ],
    },
  });
  assert.equal(badSelect.success, false);
});

test("renderIntelligentUiInputSchema accepts mobile-first native flow, callout, kv, comparison, and accordion blocks", () => {
  const res = renderIntelligentUiInputSchema.safeParse({
    title: "Mobile Native Showcase",
    mode: "native",
    native: {
      blocks: [
        {
          type: "flow",
          layers: [
            { nodes: [{ title: "Dispatcher", subtitle: "Split task", icon: "Layers" }] },
            {
              connector: "single",
              nodes: [{ title: "Sub A" }, { title: "Sub B" }],
            },
            {
              connector: "parallel",
              nodes: [
                { title: "Codex", subtitle: "Proof", icon: "Bot" },
                { title: "Claude", subtitle: "Proof", icon: "Bot" },
              ],
            },
          ],
        },
        { type: "callout", title: "Note", content: "Works natively on Android.", tone: "info" },
        { type: "kv", items: [{ label: "Runtime", value: "React Native", badge: "Android" }] },
        {
          type: "comparison",
          items: [
            { title: "Native", highlight: true, pros: ["Android/iOS/Desktop"], cons: ["Fixed blocks"] },
            { title: "HTML", pros: ["Custom SVG"], cons: ["Web/Desktop only"] },
          ],
        },
        {
          type: "accordion",
          items: [
            {
              id: "details",
              title: "More details",
              defaultOpen: false,
              children: [{ type: "text", content: "Nested native text" }],
            },
          ],
        },
      ],
    },
  });
  assert.equal(res.success, true);
});

test("validateSerializedPayloadSize detects CJK and JSON-escaped payloads exceeding 56 KiB", () => {
  const bigChinese = "中".repeat(20_000); // 60,000 UTF-8 bytes
  assert.equal(measureUtf8Bytes("中"), 3);
  const check = validateSerializedPayloadSize({
    widgetId: "w1",
    title: "Oversized",
    mode: "html",
    html: { code: bigChinese },
  });
  assert.equal(check.ok, false);
});
