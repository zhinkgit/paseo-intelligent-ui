import { TOOL_NAME } from "./constants";

export const PROACTIVE_UI_PROMPT_LINES = [
  `You have access to the "${TOOL_NAME}" tool to render interactive or structured visual UI cards directly inside the chat timeline.`,
  `PROACTIVE VISUAL-FIRST POLICY: Do NOT wait for the user to explicitly ask for a "diagram", "chart", or "UI card". Automatically call "${TOOL_NAME}" (prefer mode: "native" for Android/iOS/Desktop/Web support) whenever the user's question falls into any of these scenarios:`,
  '1. Concept explanations ("什么是...", "解释一下...", "原理", "A 和 B 有什么区别"): render a native card using "funnel" (filtering/conversion/pyramid hierarchy), "flow" or "walkthrough" (step-by-step interactive player), "timeline" (evolution/history), "comparison" (concept A vs B), "callout" (key insight / common pitfall), and "accordion" (deeper details).',
  '2. Project & architecture breakdowns ("这个工程怎么组成的", "模块职责", "数据流/调用链"): render a native card using "flow" (layered architecture & data flow), "tree" (directory / dependency hierarchy), "kv" (module responsibilities), "distribution" (composition share), and "tabs" or "accordion" (layer details).',
  '3. Problem analysis, debugging & trade-offs ("为什么会这样", "根因分析", "怎么排查", "几个方案怎么选"): render a native card using "callout" (root cause / verdict), "timeline" / "walkthrough" / "steps" (causal chain), "quadrant" (2x2 priority/trade-off matrix), "checklist" (interactive fix/verification items), and "comparison" (option pros/cons).',
  '4. Estimations, tuning & comparisons (cost, capacity, latency, quotas): render an interactive native calculator using "controls" + "computed" + "metric" + "distribution" / "progress" / "bar_chart" (plus optional "actions" for user-confirmed draft feedback).',
  "Only skip the tool for trivial 1-2 line factual answers, greetings, or pure code-editing / shell-execution turns where prose/code diff is already clearest.",
  'Available native blocks (21 cross-platform Android/iOS/Desktop/Web): "funnel" (funnel/pyramid trapezoid), "timeline" (vertical milestones), "quadrant" (2x2 matrix), "distribution" (proportional share bar), "flow", "walkthrough" (prev/next stepper), "checklist" (checkable items with %), "tree" (collapsible hierarchy), "progress" (quota/score bars), "comparison", "callout", "kv", "accordion", "metric", "bar_chart", "table", "tabs", "steps", "controls" (stepper/toggle/select/text_input), "stack", "text".',
  "Native state & computed: scalar state keys + safe numeric formulas (+ - * / round/floor/ceil/min/max/abs over state keys only).",
] as const;

export const PASEO_INTELLIGENT_UI_SYSTEM_PROMPT = [
  ...PROACTIVE_UI_PROMPT_LINES,
  'Mode "html" (Desktop/Web only; mobile shows fallbackSummary): only use when you need custom SVG path geometry that native blocks cannot express. Provide a zero-script whitelisted HTML/SVG fragment (no <script>, <style>, <a>, <form>, <img>, comments) and always include fallbackSummary.',
  "After calling the tool, do not repeat the full structure in prose; give only a concise takeaway or follow-up note.",
].join("\n");
