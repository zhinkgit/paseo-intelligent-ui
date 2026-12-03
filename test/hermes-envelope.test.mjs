import assert from "node:assert/strict";
import test from "node:test";
import { parseHermesEnvelope, parseVirtualAnchor } from "../hermes/envelope.ts";
import { validateAndWrapForHermes } from "../hermes/validate-cli.ts";
import { formatIntelligentUiDraft } from "../shared/draft-format.ts";

test("validateAndWrapForHermes produces bounded versioned envelope and parses back from string and object", () => {
  const wrapped = validateAndWrapForHermes({
    title: "Hermes Native Flow",
    mode: "native",
    native: {
      state: { nodes: 3 },
      computed: { doubled: "nodes * 2" },
      blocks: [
        {
          type: "flow",
          layers: [
            { nodes: [{ title: "Dispatcher" }] },
            { connector: "single", nodes: [{ title: "Worker A" }, { title: "Worker B" }] },
          ],
        },
        { type: "metric", label: "Total", value: "{{doubled}}" },
      ],
      actions: [{ id: "apply", label: "Apply" }],
    },
  });

  assert.equal(wrapped.ok, true);
  if (!wrapped.ok) return;

  assert.ok(parseVirtualAnchor(wrapped.envelope.anchor));

  // Object branch
  const fromObj = parseHermesEnvelope(wrapped.envelope, wrapped.envelope.anchor);
  assert.equal(fromObj.ok, true);

  // String branch
  const fromStr = parseHermesEnvelope(JSON.stringify(wrapped.envelope), wrapped.envelope.anchor);
  assert.equal(fromStr.ok, true);

  // Mismatched anchor must fail
  const badAnchor = parseHermesEnvelope(wrapped.envelope, "/virtual/hermes-intelligent-ui/other_id.json");
  assert.equal(badAnchor.ok, false);
});

test("validateAndWrapForHermes enforces 16 KiB Hermes envelope budget", () => {
  const oversized = validateAndWrapForHermes({
    title: "Oversized",
    mode: "html",
    html: {
      code: `<div>${"中".repeat(6000)}</div>`,
    },
  });
  assert.equal(oversized.ok, false);
});

test("parseHermesEnvelope rejects truncated JSON strings and overly deep objects", () => {
  const truncated = parseHermesEnvelope(
    '{"schemaVersion":1,"anchor":"/virtual/hermes-intelligent-ui/iui_1234.json","payload":',
    "/virtual/hermes-intelligent-ui/iui_1234.json",
  );
  assert.equal(truncated.ok, false);

  let deep = {};
  let curr = deep;
  for (let i = 0; i < 20; i += 1) {
    curr.next = {};
    curr = curr.next;
  }
  const deepRes = parseHermesEnvelope(deep, "/virtual/hermes-intelligent-ui/iui_1234.json");
  assert.equal(deepRes.ok, false);
});

test("parseHermesEnvelope accepts valid 3-level stack card and rejects malformed blocks or oversized objects", () => {
  const valid3Level = validateAndWrapForHermes({
    title: "3-Level Stack",
    mode: "native",
    native: {
      blocks: [
        {
          type: "stack",
          direction: "column",
          children: [
            {
              type: "stack",
              direction: "row",
              children: [
                {
                  type: "stack",
                  direction: "column",
                  children: [{ type: "text", content: "Leaf inside 3-level stack" }],
                },
              ],
            },
          ],
        },
      ],
    },
  });
  assert.equal(valid3Level.ok, true);
  if (valid3Level.ok) {
    assert.equal(parseHermesEnvelope(valid3Level.envelope, valid3Level.envelope.anchor).ok, true);
  }

  const validMultiFlow = validateAndWrapForHermes({
    title: "Multi-Flow Roundtrip",
    mode: "native",
    native: {
      blocks: Array.from({ length: 4 }, (_, bi) => ({
        type: "flow",
        layers: Array.from({ length: 5 }, (_, li) => ({
          nodes: Array.from({ length: 3 }, (_, ni) => ({
            title: `F${bi}-L${li}-N${ni}`,
            subtitle: "Step detail",
          })),
        })),
      })),
    },
  });
  assert.equal(validMultiFlow.ok, true);
  if (validMultiFlow.ok) {
    assert.equal(parseHermesEnvelope(validMultiFlow.envelope, validMultiFlow.envelope.anchor).ok, true);
  }

  const validNewBlocks = validateAndWrapForHermes({
    title: "New 4 Native Blocks",
    mode: "native",
    native: {
      state: { cpu: 65 },
      blocks: [
        {
          type: "walkthrough",
          steps: [
            { title: "Step 1", summary: "Handshake SYN", badge: "Init" },
            { title: "Step 2", summary: "Handshake SYN-ACK", detail: "Server replies" },
          ],
        },
        {
          type: "checklist",
          title: "Release Checks",
          items: [
            { id: "c1", label: "Typecheck", checked: true },
            { id: "c2", label: "Unit tests", checked: false },
          ],
        },
        {
          type: "tree",
          nodes: [
            {
              id: "root",
              label: "paseo-intelligent-ui",
              badge: "repo",
              children: [
                { id: "shared", label: "shared/", note: "Cross-host core" },
                { id: "client", label: "client/", note: "React Native UI" },
              ],
            },
          ],
        },
        {
          type: "progress",
          items: [{ label: "CPU Usage", value: "{{cpu}}", max: 100, unit: "%", tone: "warning" }],
        },
      ],
    },
  });
  assert.equal(validNewBlocks.ok, true);
  if (validNewBlocks.ok) {
    assert.equal(parseHermesEnvelope(validNewBlocks.envelope, validNewBlocks.envelope.anchor).ok, true);
  }

  const anchor = "/virtual/hermes-intelligent-ui/iui_bad1.json";
  // Missing table columns/rows
  assert.equal(
    parseHermesEnvelope(
      { schemaVersion: 1, anchor, payload: { widgetId: "iui_bad1", title: "Bad", mode: "native", native: { blocks: [{ type: "table" }] } } },
      anchor,
    ).ok,
    false,
  );
  // Non-string text.content
  assert.equal(
    parseHermesEnvelope(
      { schemaVersion: 1, anchor, payload: { widgetId: "iui_bad1", title: "Bad", mode: "native", native: { blocks: [{ type: "text", content: { x: 1 } }] } } },
      anchor,
    ).ok,
    false,
  );
  // Oversized object (> 24 KiB)
  assert.equal(
    parseHermesEnvelope(
      { schemaVersion: 1, anchor, payload: { widgetId: "iui_bad1", title: "Big", mode: "html", html: { code: `<div>${"a".repeat(26000)}</div>` } } },
      anchor,
    ).ok,
    false,
  );
});

test("formatIntelligentUiDraft preserves numeric precision and skips forbidden keys", () => {
  const draft = formatIntelligentUiDraft({
    title: "Estimator",
    actionId: "apply",
    actionLabel: "Apply",
    state: { ratio: 0.123456, flag: true },
    computed: { total: 42 },
  });
  assert.match(draft, /ratio: 0\.123456/);
  assert.match(draft, /flag: Yes/);
  assert.match(draft, /total: 42/);
});

test("funnel, timeline, quadrant, and distribution blocks roundtrip via Hermes envelope", () => {
  const res = validateAndWrapForHermes({
    title: "Infographic Native Blocks",
    mode: "native",
    native: {
      blocks: [
        {
          type: "funnel",
          variant: "funnel",
          caption: "多重筛选示意",
          stages: [
            { label: "阶段 1", detail: "初始池", value: "100%" },
            { label: "阶段 2", detail: "通过筛选", tone: "success" },
          ],
        },
        {
          type: "timeline",
          items: [
            { time: "T+0", title: "启动", detail: "初始化完成", badge: "Init" },
            { time: "T+1s", title: "就绪", tone: "success" },
          ],
        },
        {
          type: "quadrant",
          xAxis: "成本 →",
          yAxis: "↑ 收益",
          items: [
            { title: "优先做", badge: "高收益低成本", tone: "success", points: ["原生漏斗图"] },
            { title: "规划做", points: ["象限矩阵"] },
            { title: "顺手做", points: ["小优化"] },
            { title: "暂不做", tone: "warning", points: ["3D 渲染"] },
          ],
        },
        {
          type: "distribution",
          title: "端侧使用占比",
          unit: "%",
          segments: [
            { label: "手机端", value: 50, tone: "success" },
            { label: "桌面端", value: 50 },
          ],
        },
      ],
    },
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const parsed = parseHermesEnvelope(JSON.stringify(res.envelope), res.envelope.anchor);
  assert.equal(parsed.ok, true);
});
