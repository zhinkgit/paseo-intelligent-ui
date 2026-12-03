import { LIMITS } from "./constants";
import { isForbiddenKey } from "./expr";
import type { IntelligentUiPayload, NativeBlock } from "./schema";

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isNonEmptyString(v: unknown, maxLen: number): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= maxLen;
}

function isOptionalString(v: unknown, maxLen: number): boolean {
  return v === undefined || (typeof v === "string" && v.length <= maxLen);
}

function isOptionalStringArray(v: unknown, maxItems: number, maxLen: number): boolean {
  if (v === undefined) return true;
  if (!Array.isArray(v) || v.length > maxItems) return false;
  return v.every((item) => isNonEmptyString(item, maxLen));
}

function validateControl(c: unknown, state: Record<string, unknown>): { ok: true } | { ok: false; reason: string } {
  if (!isPlainObject(c) || typeof c.kind !== "string" || !isNonEmptyString(c.bind, 48) || !isNonEmptyString(c.label, 80)) {
    return { ok: false, reason: "Invalid control shape." };
  }
  if (isForbiddenKey(c.bind) || !Object.prototype.hasOwnProperty.call(state, c.bind)) {
    return { ok: false, reason: `Control bind "${c.bind}" missing from state.` };
  }
  const initial = state[c.bind];
  switch (c.kind) {
    case "stepper":
      if (
        typeof c.min !== "number" || !Number.isFinite(c.min) ||
        typeof c.max !== "number" || !Number.isFinite(c.max) ||
        typeof c.step !== "number" || !Number.isFinite(c.step) ||
        c.min >= c.max || c.step < 0.0001 ||
        typeof initial !== "number" || initial < c.min || initial > c.max
      ) {
        return { ok: false, reason: `Invalid stepper control "${c.bind}".` };
      }
      return { ok: true };
    case "toggle":
      if (typeof initial !== "boolean") return { ok: false, reason: `Toggle "${c.bind}" must bind boolean.` };
      return { ok: true };
    case "select": {
      if (!Array.isArray(c.options) || c.options.length === 0 || c.options.length > LIMITS.maxSelectOptions) {
        return { ok: false, reason: `Select "${c.bind}" requires bounded options.` };
      }
      if (typeof initial !== "string") return { ok: false, reason: `Select "${c.bind}" must bind string.` };
      const vals = new Set<string>();
      for (const opt of c.options) {
        if (!isPlainObject(opt) || !isNonEmptyString(opt.label, 60) || !isNonEmptyString(opt.value, 60)) {
          return { ok: false, reason: `Invalid select option on "${c.bind}".` };
        }
        if (vals.has(opt.value)) return { ok: false, reason: `Duplicate select option "${opt.value}".` };
        vals.add(opt.value);
      }
      if (!vals.has(initial)) return { ok: false, reason: `Select "${c.bind}" initial value not in options.` };
      return { ok: true };
    }
    case "text_input":
      if (typeof initial !== "string") return { ok: false, reason: `Text input "${c.bind}" must bind string.` };
      if (!isOptionalString(c.placeholder, 100)) return { ok: false, reason: "Invalid placeholder." };
      return { ok: true };
    default:
      return { ok: false, reason: `Unsupported control kind "${c.kind}".` };
  }
}

function validateBlockList(
  blocks: unknown,
  depth: number,
  counter: { nodes: number; cells: number },
  state: Record<string, unknown>,
): { ok: true } | { ok: false; reason: string } {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { ok: false, reason: "blocks must be a non-empty array." };
  }
  if (depth > 3) {
    return { ok: false, reason: "blocks exceed maximum nesting depth." };
  }
  for (const item of blocks) {
    counter.nodes += 1;
    if (counter.nodes > LIMITS.maxNativeNodes) {
      return { ok: false, reason: `blocks exceed maximum of ${LIMITS.maxNativeNodes} nodes.` };
    }
    if (!isPlainObject(item) || typeof item.type !== "string") {
      return { ok: false, reason: "Invalid native block entry." };
    }

    switch (item.type) {
      case "text":
        if (!isNonEmptyString(item.content, LIMITS.maxTextLength)) {
          return { ok: false, reason: "text block requires string content." };
        }
        break;
      case "metric":
        if (!isNonEmptyString(item.label, 80) || !isNonEmptyString(item.value, 120) || !isOptionalString(item.delta, 80)) {
          return { ok: false, reason: "metric block requires valid label and value." };
        }
        break;
      case "table": {
        if (!Array.isArray(item.columns) || item.columns.length === 0 || item.columns.length > LIMITS.maxTableColumns) {
          return { ok: false, reason: "table block requires valid columns." };
        }
        if (!item.columns.every((c) => isNonEmptyString(c, 60))) {
          return { ok: false, reason: "table columns must be strings." };
        }
        if (!Array.isArray(item.rows) || item.rows.length > LIMITS.maxTableRows) {
          return { ok: false, reason: "table block requires valid rows." };
        }
        counter.cells += item.columns.length;
        for (const row of item.rows) {
          if (!Array.isArray(row) || row.length > LIMITS.maxTableColumns || !row.every((c) => typeof c === "string" && c.length <= 120)) {
            return { ok: false, reason: "table row cells must be bounded strings." };
          }
          counter.cells += row.length;
          if (counter.cells > LIMITS.maxTableCells) {
            return { ok: false, reason: "table cells exceed limit." };
          }
        }
        break;
      }
      case "bar_chart":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxBarItems) {
          return { ok: false, reason: "bar_chart requires bounded items." };
        }
        for (const bar of item.items) {
          if (
            !isPlainObject(bar) ||
            !isNonEmptyString(bar.label, 80) ||
            !(typeof bar.value === "number" && Number.isFinite(bar.value) || isNonEmptyString(bar.value, 60)) ||
            !isOptionalString(bar.displayValue, 60)
          ) {
            return { ok: false, reason: "Invalid bar_chart item." };
          }
        }
        break;
      case "steps":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxStepItems) {
          return { ok: false, reason: "steps requires bounded items." };
        }
        for (const st of item.items) {
          if (
            !isPlainObject(st) ||
            !isNonEmptyString(st.title, 100) ||
            !isOptionalString(st.description, 240) ||
            !["pending", "active", "done", "error"].includes(String(st.status))
          ) {
            return { ok: false, reason: "Invalid steps item." };
          }
        }
        break;
      case "controls":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxControlItems) {
          return { ok: false, reason: "controls requires bounded items." };
        }
        for (const ctrl of item.items) {
          const r = validateControl(ctrl, state);
          if (!r.ok) return r;
        }
        break;
      case "flow":
        if (!Array.isArray(item.layers) || item.layers.length === 0 || item.layers.length > LIMITS.maxFlowLayers) {
          return { ok: false, reason: "flow block requires bounded layers." };
        }
        for (const layer of item.layers) {
          if (!isPlainObject(layer) || !Array.isArray(layer.nodes) || layer.nodes.length === 0 || layer.nodes.length > LIMITS.maxFlowNodesPerLayer) {
            return { ok: false, reason: "flow layer requires bounded nodes." };
          }
          for (const node of layer.nodes) {
            if (!isPlainObject(node) || !isNonEmptyString(node.title, 80) || !isOptionalString(node.subtitle, 160) || !isOptionalString(node.icon, 40)) {
              return { ok: false, reason: "Invalid flow node." };
            }
          }
        }
        break;
      case "callout":
        if (!isNonEmptyString(item.content, LIMITS.maxTextLength) || !isOptionalString(item.title, 100) || !isOptionalString(item.icon, 40)) {
          return { ok: false, reason: "Invalid callout block." };
        }
        break;
      case "kv":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxKvItems) {
          return { ok: false, reason: "kv block requires bounded items." };
        }
        for (const kv of item.items) {
          if (!isPlainObject(kv) || !isNonEmptyString(kv.label, 80) || !isNonEmptyString(kv.value, 160) || !isOptionalString(kv.badge, 40)) {
            return { ok: false, reason: "Invalid kv item." };
          }
        }
        break;
      case "comparison":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxComparisonItems) {
          return { ok: false, reason: "comparison block requires bounded items." };
        }
        for (const cmp of item.items) {
          if (
            !isPlainObject(cmp) ||
            !isNonEmptyString(cmp.title, 80) ||
            !isOptionalString(cmp.subtitle, 120) ||
            !isOptionalString(cmp.badge, 40) ||
            !isOptionalString(cmp.footer, 120) ||
            !isOptionalStringArray(cmp.pros, LIMITS.maxComparisonPoints, 120) ||
            !isOptionalStringArray(cmp.cons, LIMITS.maxComparisonPoints, 120)
          ) {
            return { ok: false, reason: "Invalid comparison item." };
          }
        }
        break;
      case "walkthrough":
        if (!Array.isArray(item.steps) || item.steps.length === 0 || item.steps.length > LIMITS.maxWalkthroughSteps) {
          return { ok: false, reason: "walkthrough requires bounded steps." };
        }
        for (const st of item.steps) {
          if (
            !isPlainObject(st) ||
            !isNonEmptyString(st.title, 100) ||
            !isNonEmptyString(st.summary, 260) ||
            !isOptionalString(st.detail, 500) ||
            !isOptionalString(st.badge, 40)
          ) {
            return { ok: false, reason: "Invalid walkthrough step." };
          }
        }
        break;
      case "checklist": {
        if (!isOptionalString(item.title, 100) || !Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxChecklistItems) {
          return { ok: false, reason: "checklist requires bounded items." };
        }
        const ids = new Set<string>();
        for (const ci of item.items) {
          if (
            !isPlainObject(ci) ||
            !isNonEmptyString(ci.id, 48) ||
            !isNonEmptyString(ci.label, 120) ||
            !isOptionalString(ci.note, 200) ||
            (ci.checked !== undefined && typeof ci.checked !== "boolean") ||
            ids.has(ci.id)
          ) {
            return { ok: false, reason: "Invalid checklist item." };
          }
          ids.add(ci.id);
        }
        break;
      }
      case "tree": {
        if (!Array.isArray(item.nodes) || item.nodes.length === 0 || item.nodes.length > 20) {
          return { ok: false, reason: "tree requires bounded root nodes." };
        }
        const seen = new Set<string>();
        const treeCounter = { count: 0 };
        const checkTree = (nodes: unknown[], treeDepth: number): { ok: true } | { ok: false; reason: string } => {
          if (treeDepth > 3) return { ok: false, reason: "tree exceeds maximum depth." };
          for (const n of nodes) {
            treeCounter.count += 1;
            if (treeCounter.count > LIMITS.maxTreeNodes) {
              return { ok: false, reason: "tree exceeds maximum node count." };
            }
            if (
              !isPlainObject(n) ||
              !isNonEmptyString(n.id, 48) ||
              !isNonEmptyString(n.label, 100) ||
              !isOptionalString(n.badge, 40) ||
              !isOptionalString(n.note, 160) ||
              (n.defaultOpen !== undefined && typeof n.defaultOpen !== "boolean") ||
              seen.has(n.id)
            ) {
              return { ok: false, reason: "Invalid tree node." };
            }
            seen.add(n.id);
            if (n.children !== undefined) {
              if (!Array.isArray(n.children) || n.children.length > 20) {
                return { ok: false, reason: "Invalid tree children." };
              }
              const r = checkTree(n.children, treeDepth + 1);
              if (!r.ok) return r;
            }
          }
          return { ok: true };
        };
        const tr = checkTree(item.nodes, 0);
        if (!tr.ok) return tr;
        break;
      }
      case "progress":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxProgressItems) {
          return { ok: false, reason: "progress requires bounded items." };
        }
        for (const p of item.items) {
          if (
            !isPlainObject(p) ||
            !isNonEmptyString(p.label, 80) ||
            !(typeof p.value === "number" && Number.isFinite(p.value) || isNonEmptyString(p.value, 60)) ||
            (p.max !== undefined && (typeof p.max !== "number" || !Number.isFinite(p.max) || p.max <= 0)) ||
            !isOptionalString(p.unit, 20) ||
            !isOptionalString(p.note, 160)
          ) {
            return { ok: false, reason: "Invalid progress item." };
          }
        }
        break;
      case "funnel":
        if (
          (item.variant !== undefined && item.variant !== "funnel" && item.variant !== "pyramid") ||
          !isOptionalString(item.caption, 140) ||
          !Array.isArray(item.stages) ||
          item.stages.length < 2 ||
          item.stages.length > LIMITS.maxFunnelStages
        ) {
          return { ok: false, reason: "funnel requires 2..8 valid stages." };
        }
        for (const s of item.stages) {
          if (
            !isPlainObject(s) ||
            !isNonEmptyString(s.label, 80) ||
            !isOptionalString(s.detail, 120) ||
            (s.value !== undefined && !(typeof s.value === "number" && Number.isFinite(s.value) || isNonEmptyString(s.value, 40)))
          ) {
            return { ok: false, reason: "Invalid funnel stage." };
          }
        }
        break;
      case "timeline":
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxTimelineItems) {
          return { ok: false, reason: "timeline requires bounded items." };
        }
        for (const t of item.items) {
          if (
            !isPlainObject(t) ||
            !isNonEmptyString(t.time, 40) ||
            !isNonEmptyString(t.title, 100) ||
            !isOptionalString(t.detail, 240) ||
            !isOptionalString(t.badge, 40)
          ) {
            return { ok: false, reason: "Invalid timeline item." };
          }
        }
        break;
      case "quadrant":
        if (
          !isOptionalString(item.xAxis, 60) ||
          !isOptionalString(item.yAxis, 60) ||
          !Array.isArray(item.items) ||
          item.items.length !== 4
        ) {
          return { ok: false, reason: "quadrant requires exactly 4 items." };
        }
        for (const q of item.items) {
          if (
            !isPlainObject(q) ||
            !isNonEmptyString(q.title, 60) ||
            !isOptionalString(q.badge, 40) ||
            !Array.isArray(q.points) ||
            q.points.length === 0 ||
            q.points.length > LIMITS.maxQuadrantPoints ||
            !q.points.every((pt: unknown) => isNonEmptyString(pt, 100))
          ) {
            return { ok: false, reason: "Invalid quadrant item." };
          }
        }
        break;
      case "distribution":
        if (
          !isOptionalString(item.title, 100) ||
          !isOptionalString(item.unit, 20) ||
          !Array.isArray(item.segments) ||
          item.segments.length < 2 ||
          item.segments.length > LIMITS.maxDistributionSegments
        ) {
          return { ok: false, reason: "distribution requires 2..8 segments." };
        }
        for (const seg of item.segments) {
          if (
            !isPlainObject(seg) ||
            !isNonEmptyString(seg.label, 60) ||
            !(typeof seg.value === "number" && Number.isFinite(seg.value) || isNonEmptyString(seg.value, 60)) ||
            !isOptionalString(seg.note, 140)
          ) {
            return { ok: false, reason: "Invalid distribution segment." };
          }
        }
        break;
      case "stack": {
        if (item.direction !== "row" && item.direction !== "column") {
          return { ok: false, reason: "stack block requires valid direction." };
        }
        const r = validateBlockList(item.children, depth + 1, counter, state);
        if (!r.ok) return r;
        break;
      }
      case "tabs": {
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxTabItems) {
          return { ok: false, reason: "tabs requires bounded items." };
        }
        const ids = new Set<string>();
        for (const sub of item.items) {
          if (!isPlainObject(sub) || !isNonEmptyString(sub.id, 40) || !isNonEmptyString(sub.label, 40) || ids.has(sub.id)) {
            return { ok: false, reason: "Invalid tabs item." };
          }
          ids.add(sub.id);
          const r = validateBlockList(sub.children, depth + 1, counter, state);
          if (!r.ok) return r;
        }
        break;
      }
      case "accordion": {
        if (!Array.isArray(item.items) || item.items.length === 0 || item.items.length > LIMITS.maxAccordionItems) {
          return { ok: false, reason: "accordion requires bounded items." };
        }
        const ids = new Set<string>();
        for (const sub of item.items) {
          if (
            !isPlainObject(sub) ||
            !isNonEmptyString(sub.id, 40) ||
            !isNonEmptyString(sub.title, 100) ||
            !isOptionalString(sub.badge, 40) ||
            ids.has(sub.id)
          ) {
            return { ok: false, reason: "Invalid accordion item." };
          }
          ids.add(sub.id);
          const r = validateBlockList(sub.children, depth + 1, counter, state);
          if (!r.ok) return r;
        }
        break;
      }
      default:
        return { ok: false, reason: `Unsupported native block type "${item.type}".` };
    }
  }
  return { ok: true };
}

/**
 * Zero-dependency runtime validator for IntelligentUiPayload used in browser
 * environments with strict CSP and bundle size budgets (no Zod/JIT needed).
 */
export function validateIntelligentUiPayloadLite(
  raw: unknown,
): { ok: true; data: IntelligentUiPayload } | { ok: false; reason: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: "Payload must be an object." };
  }
  if (!isNonEmptyString(raw.widgetId, LIMITS.maxWidgetIdLength)) {
    return { ok: false, reason: "Invalid widgetId." };
  }
  if (!isNonEmptyString(raw.title, LIMITS.maxTitleLength)) {
    return { ok: false, reason: "Invalid title." };
  }
  if (!isOptionalString(raw.summary, LIMITS.maxSummaryLength)) {
    return { ok: false, reason: "Invalid summary." };
  }
  if (raw.mode !== "native" && raw.mode !== "html") {
    return { ok: false, reason: "Invalid mode." };
  }
  if (
    raw.height !== undefined &&
    (typeof raw.height !== "number" || !Number.isInteger(raw.height) || raw.height < LIMITS.minHtmlHeight || raw.height > LIMITS.maxHtmlHeight)
  ) {
    return { ok: false, reason: "Invalid height." };
  }

  if (raw.mode === "native") {
    if (!isPlainObject(raw.native)) {
      return { ok: false, reason: 'mode "native" requires native document.' };
    }
    const nat = raw.native;
    const stateObj: Record<string, unknown> = Object.create(null);
    if (nat.state !== undefined) {
      if (!isPlainObject(nat.state)) return { ok: false, reason: "native.state must be an object." };
      const keys = Object.keys(nat.state);
      if (keys.length > LIMITS.maxStateKeys) return { ok: false, reason: "native.state exceeds key limit." };
      for (const k of keys) {
        if (isForbiddenKey(k)) return { ok: false, reason: `Forbidden state key "${k}".` };
        const v = nat.state[k];
        if (
          typeof v !== "string" &&
          typeof v !== "boolean" &&
          !(typeof v === "number" && Number.isFinite(v))
        ) {
          return { ok: false, reason: `Invalid scalar value for state["${k}"].` };
        }
        stateObj[k] = v;
      }
    }
    if (nat.computed !== undefined) {
      if (!isPlainObject(nat.computed)) return { ok: false, reason: "native.computed must be an object." };
      const keys = Object.keys(nat.computed);
      if (keys.length > LIMITS.maxComputedKeys) return { ok: false, reason: "native.computed exceeds key limit." };
      for (const k of keys) {
        if (isForbiddenKey(k)) return { ok: false, reason: `Forbidden computed key "${k}".` };
        if (typeof nat.computed[k] !== "string" || nat.computed[k].length > LIMITS.maxFormulaLength) {
          return { ok: false, reason: `Invalid formula for computed["${k}"].` };
        }
      }
    }
    const blockCheck = validateBlockList(nat.blocks, 0, { nodes: 0, cells: 0 }, stateObj);
    if (!blockCheck.ok) return blockCheck;
    if (nat.actions !== undefined) {
      if (!Array.isArray(nat.actions) || nat.actions.length > LIMITS.maxActions) {
        return { ok: false, reason: "Invalid native.actions." };
      }
      const seen = new Set<string>();
      for (const a of nat.actions) {
        if (!isPlainObject(a) || !isNonEmptyString(a.id, 48) || !isNonEmptyString(a.label, 48) || seen.has(a.id)) {
          return { ok: false, reason: "Invalid action entry." };
        }
        seen.add(a.id);
      }
    }
    return {
      ok: true,
      data: raw as unknown as IntelligentUiPayload & { native: { blocks: NativeBlock[] } },
    };
  }

  // html mode
  if (!isPlainObject(raw.html) || !isNonEmptyString(raw.html.code, LIMITS.maxHtmlCodeLength)) {
    return { ok: false, reason: 'mode "html" requires bounded html.code.' };
  }
  if (!isOptionalString(raw.html.fallbackSummary, LIMITS.maxFallbackSummaryLength)) {
    return { ok: false, reason: "Invalid html.fallbackSummary." };
  }

  return { ok: true, data: raw as unknown as IntelligentUiPayload };
}

/** Pure JS UTF-8 byte counter (no Node/DOM globals). */
export function measureUtf8BytesLite(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
