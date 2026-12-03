export const PLUGIN_ID = "paseo-intelligent-ui";
export const TIMELINE_KIND = "paseo-intelligent-ui";
export const TIMELINE_VERSION = 1;
export const STAGE_PANEL_ID = "intelligent-ui-stage";
export const TOOL_NAME = "render_intelligent_ui";

export const LIMITS = {
  /** Keep below Paseo daemon 64 KiB timeline item data limit. */
  maxPayloadUtf8Bytes: 56 * 1024,
  maxTitleLength: 120,
  maxSummaryLength: 300,
  maxWidgetIdLength: 64,
  maxHtmlCodeLength: 36 * 1024,
  maxFallbackSummaryLength: 500,
  maxHtmlTagCount: 350,
  maxHtmlDepth: 16,
  maxCssLength: 12_000,
  maxStateKeys: 24,
  maxStateStringLength: 200,
  maxComputedKeys: 16,
  maxFormulaLength: 160,
  maxFormulaTokens: 40,
  maxFormulaDepth: 8,
  maxFormulaArgs: 6,
  maxFormulaSteps: 64,
  maxNativeNodes: 60,
  maxTextLength: 600,
  maxTableColumns: 8,
  maxTableRows: 30,
  maxTableCells: 200,
  maxBarItems: 16,
  maxTabItems: 6,
  maxStepItems: 12,
  maxControlItems: 12,
  maxSelectOptions: 20,
  maxActions: 4,
  maxFlowLayers: 8,
  maxFlowNodesPerLayer: 4,
  maxKvItems: 16,
  maxComparisonItems: 4,
  maxComparisonPoints: 6,
  maxAccordionItems: 8,
  maxWalkthroughSteps: 12,
  maxChecklistItems: 20,
  maxTreeNodes: 60,
  maxProgressItems: 12,
  maxFunnelStages: 8,
  maxTimelineItems: 12,
  maxQuadrantPoints: 5,
  maxDistributionSegments: 8,
  minHtmlHeight: 200,
  maxHtmlHeight: 720,
  defaultHtmlHeight: 380,
} as const;

export const FORBIDDEN_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "toString",
  "valueOf",
]);
