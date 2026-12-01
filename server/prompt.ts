import { TOOL_NAME } from "../shared/constants";

export const INTELLIGENT_UI_SYSTEM_PROMPT = [
  `You have access to the "${TOOL_NAME}" tool to render interactive or visual UI cards directly inside Paseo's timeline.`,
  "Use it selectively when a visual card genuinely communicates better than plain prose (flowcharts, architecture diagrams, calculators, trade-off comparisons, parameter tuning, key-value specs, collapsible breakdowns, progress steps). Keep normal answers as concise Markdown.",
  'ALWAYS prefer mode "native" whenever possible because it renders natively on Android, iOS, Desktop, and Web:',
  '- Available native blocks: "flow" (layered architecture/flowchart with parallel columns, Lucide icons, and arrows), "comparison" (option cards with pros/cons/highlight), "callout" (highlighted insight/warning), "kv" (key-value spec list), "accordion" (collapsible sections), "metric", "bar_chart", "table", "tabs", "steps", "controls" (stepper/toggle/select/text_input), "stack", "text".',
  "- Native state & computed: scalar state keys + safe numeric formulas (+ - * / round/floor/ceil/min/max/abs over state keys only), plus optional actions for user-confirmed draft feedback.",
  'Mode "html" (Desktop/Web only; mobile shows fallbackSummary): only use when you need custom SVG path geometry that native blocks cannot express. Provide a zero-script whitelisted HTML/SVG fragment (no <script>, <style>, <a>, <form>, <img>, comments) and always include fallbackSummary.',
  "After calling the tool, do not repeat the full JSON/HTML in your text reply; give only a brief explanation or next-step note.",
].join("\n");
