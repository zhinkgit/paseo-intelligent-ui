import { z } from "zod";
import { LIMITS } from "./constants";
import { createSafeDict, evaluateFormula, hasOwnKey, isForbiddenKey } from "./expr";
import { validateStaticHtmlSnippet } from "./html-sandbox";

const toneSchema = z.enum(["default", "success", "warning", "danger"]);
const iconNameSchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z][A-Za-z0-9]*$/, "Icon must be a Lucide icon name.");

const safeKeySchema = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "Key must be an ASCII identifier.")
  .refine((k) => !isForbiddenKey(k), "Forbidden key name.");

const scalarValueSchema = z.union([
  z.string().max(LIMITS.maxStateStringLength),
  z.number().finite(),
  z.boolean(),
]);

const textBlockSchema = z.object({
  type: z.literal("text"),
  content: z.string().min(1).max(LIMITS.maxTextLength),
  variant: z.enum(["title", "subtitle", "body", "muted", "mono"]).optional(),
});

const metricBlockSchema = z.object({
  type: z.literal("metric"),
  label: z.string().min(1).max(80),
  value: z.string().min(1).max(120),
  delta: z.string().max(80).optional(),
  tone: toneSchema.optional(),
});

const tableBlockSchema = z.object({
  type: z.literal("table"),
  columns: z.array(z.string().min(1).max(60)).min(1).max(LIMITS.maxTableColumns),
  rows: z.array(z.array(z.string().max(120)).max(LIMITS.maxTableColumns)).max(LIMITS.maxTableRows),
});

const barChartItemSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.union([z.number().finite(), z.string().min(1).max(60)]),
  max: z.number().finite().positive().optional(),
  displayValue: z.string().max(60).optional(),
  tone: toneSchema.optional(),
});

const barChartBlockSchema = z.object({
  type: z.literal("bar_chart"),
  items: z.array(barChartItemSchema).min(1).max(LIMITS.maxBarItems),
});

const stepItemSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(240).optional(),
  status: z.enum(["pending", "active", "done", "error"]),
});

const stepsBlockSchema = z.object({
  type: z.literal("steps"),
  items: z.array(stepItemSchema).min(1).max(LIMITS.maxStepItems),
});

const STEPPER_MIN_BOUND = -1_000_000_000;
const STEPPER_MAX_BOUND = 1_000_000_000;
const STEPPER_MIN_STEP = 0.0001;

const stepperControlSchema = z
  .object({
    kind: z.literal("stepper"),
    bind: safeKeySchema,
    label: z.string().min(1).max(80),
    min: z.number().finite().min(STEPPER_MIN_BOUND).max(STEPPER_MAX_BOUND),
    max: z.number().finite().min(STEPPER_MIN_BOUND).max(STEPPER_MAX_BOUND),
    step: z.number().finite().min(STEPPER_MIN_STEP).max(STEPPER_MAX_BOUND),
    unit: z.string().max(16).optional(),
  })
  .refine((c) => c.min < c.max, "Stepper min must be less than max.");

const toggleControlSchema = z.object({
  kind: z.literal("toggle"),
  bind: safeKeySchema,
  label: z.string().min(1).max(80),
});

const selectOptionSchema = z.object({
  label: z.string().min(1).max(60),
  value: z.string().min(1).max(60),
});

const selectControlSchema = z.object({
  kind: z.literal("select"),
  bind: safeKeySchema,
  label: z.string().min(1).max(80),
  options: z.array(selectOptionSchema).min(1).max(LIMITS.maxSelectOptions),
});

const textInputControlSchema = z.object({
  kind: z.literal("text_input"),
  bind: safeKeySchema,
  label: z.string().min(1).max(80),
  placeholder: z.string().max(100).optional(),
});

export const nativeControlSchema = z.discriminatedUnion("kind", [
  stepperControlSchema,
  toggleControlSchema,
  selectControlSchema,
  textInputControlSchema,
]);

const controlsBlockSchema = z.object({
  type: z.literal("controls"),
  items: z.array(nativeControlSchema).min(1).max(LIMITS.maxControlItems),
});

const flowNodeSchema = z.object({
  title: z.string().min(1).max(80),
  subtitle: z.string().max(160).optional(),
  icon: iconNameSchema.optional(),
  tone: z.enum(["default", "muted", "accent", "success", "warning", "danger"]).optional(),
});

const flowLayerSchema = z.object({
  connector: z.enum(["single", "parallel", "none"]).optional(),
  nodes: z.array(flowNodeSchema).min(1).max(LIMITS.maxFlowNodesPerLayer),
});

const flowBlockSchema = z.object({
  type: z.literal("flow"),
  layers: z.array(flowLayerSchema).min(1).max(LIMITS.maxFlowLayers),
});

const calloutBlockSchema = z.object({
  type: z.literal("callout"),
  title: z.string().max(100).optional(),
  content: z.string().min(1).max(LIMITS.maxTextLength),
  icon: iconNameSchema.optional(),
  tone: z.enum(["info", "success", "warning", "danger"]).optional(),
});

const kvItemSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.string().min(1).max(160),
  badge: z.string().max(40).optional(),
  tone: toneSchema.optional(),
});

const kvBlockSchema = z.object({
  type: z.literal("kv"),
  items: z.array(kvItemSchema).min(1).max(LIMITS.maxKvItems),
});

const comparisonItemSchema = z.object({
  title: z.string().min(1).max(80),
  subtitle: z.string().max(120).optional(),
  badge: z.string().max(40).optional(),
  highlight: z.boolean().optional(),
  pros: z.array(z.string().min(1).max(120)).max(LIMITS.maxComparisonPoints).optional(),
  cons: z.array(z.string().min(1).max(120)).max(LIMITS.maxComparisonPoints).optional(),
  footer: z.string().max(120).optional(),
});

const comparisonBlockSchema = z.object({
  type: z.literal("comparison"),
  items: z.array(comparisonItemSchema).min(1).max(LIMITS.maxComparisonItems),
});

const walkthroughStepSchema = z.object({
  title: z.string().min(1).max(100),
  summary: z.string().min(1).max(260),
  detail: z.string().max(500).optional(),
  badge: z.string().max(40).optional(),
  tone: toneSchema.optional(),
});

const walkthroughBlockSchema = z.object({
  type: z.literal("walkthrough"),
  steps: z.array(walkthroughStepSchema).min(1).max(LIMITS.maxWalkthroughSteps),
});

const checklistItemSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(120),
  note: z.string().max(200).optional(),
  checked: z.boolean().optional(),
});

const checklistBlockSchema = z.object({
  type: z.literal("checklist"),
  title: z.string().max(100).optional(),
  items: z.array(checklistItemSchema).min(1).max(LIMITS.maxChecklistItems),
});

export type NativeTreeNode = {
  id: string;
  label: string;
  badge?: string;
  note?: string;
  defaultOpen?: boolean;
  children?: NativeTreeNode[];
};

function createBoundedTreeNodeSchema(depth: number): z.ZodType<NativeTreeNode> {
  const base = {
    id: z.string().min(1).max(48),
    label: z.string().min(1).max(100),
    badge: z.string().max(40).optional(),
    note: z.string().max(160).optional(),
    defaultOpen: z.boolean().optional(),
  };
  if (depth <= 0) {
    return z.object(base) as z.ZodType<NativeTreeNode>;
  }
  return z.object({
    ...base,
    children: z.array(createBoundedTreeNodeSchema(depth - 1)).max(20).optional(),
  }) as z.ZodType<NativeTreeNode>;
}

const treeBlockSchema = z.object({
  type: z.literal("tree"),
  nodes: z.array(createBoundedTreeNodeSchema(3)).min(1).max(20),
});

const progressItemSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.union([z.number().finite(), z.string().min(1).max(60)]),
  max: z.number().finite().positive().optional(),
  unit: z.string().max(20).optional(),
  note: z.string().max(160).optional(),
  tone: toneSchema.optional(),
});

const progressBlockSchema = z.object({
  type: z.literal("progress"),
  items: z.array(progressItemSchema).min(1).max(LIMITS.maxProgressItems),
});

const funnelStageSchema = z.object({
  label: z.string().min(1).max(80),
  detail: z.string().max(120).optional(),
  value: z.union([z.number().finite(), z.string().min(1).max(40)]).optional(),
  tone: toneSchema.optional(),
});

const funnelBlockSchema = z.object({
  type: z.literal("funnel"),
  variant: z.enum(["funnel", "pyramid"]).optional(),
  caption: z.string().max(140).optional(),
  stages: z.array(funnelStageSchema).min(2).max(LIMITS.maxFunnelStages),
});

const timelineItemSchema = z.object({
  time: z.string().min(1).max(40),
  title: z.string().min(1).max(100),
  detail: z.string().max(240).optional(),
  badge: z.string().max(40).optional(),
  tone: toneSchema.optional(),
});

const timelineBlockSchema = z.object({
  type: z.literal("timeline"),
  items: z.array(timelineItemSchema).min(1).max(LIMITS.maxTimelineItems),
});

const quadrantItemSchema = z.object({
  title: z.string().min(1).max(60),
  badge: z.string().max(40).optional(),
  tone: toneSchema.optional(),
  points: z.array(z.string().min(1).max(100)).min(1).max(LIMITS.maxQuadrantPoints),
});

const quadrantBlockSchema = z.object({
  type: z.literal("quadrant"),
  xAxis: z.string().max(60).optional(),
  yAxis: z.string().max(60).optional(),
  items: z.array(quadrantItemSchema).length(4),
});

const distributionSegmentSchema = z.object({
  label: z.string().min(1).max(60),
  value: z.union([z.number().finite(), z.string().min(1).max(60)]),
  note: z.string().max(140).optional(),
  tone: toneSchema.optional(),
});

const distributionBlockSchema = z.object({
  type: z.literal("distribution"),
  title: z.string().max(100).optional(),
  unit: z.string().max(20).optional(),
  segments: z.array(distributionSegmentSchema).min(2).max(LIMITS.maxDistributionSegments),
});

const leafBlockSchema = z.discriminatedUnion("type", [
  textBlockSchema,
  metricBlockSchema,
  tableBlockSchema,
  barChartBlockSchema,
  stepsBlockSchema,
  controlsBlockSchema,
  flowBlockSchema,
  calloutBlockSchema,
  kvBlockSchema,
  comparisonBlockSchema,
  walkthroughBlockSchema,
  checklistBlockSchema,
  treeBlockSchema,
  progressBlockSchema,
  funnelBlockSchema,
  timelineBlockSchema,
  quadrantBlockSchema,
  distributionBlockSchema,
]);

function createBoundedBlockSchema(depth: number): z.ZodType<NativeBlock> {
  if (depth <= 0) {
    return leafBlockSchema as z.ZodType<NativeBlock>;
  }
  const childSchema = createBoundedBlockSchema(depth - 1);
  return z.discriminatedUnion("type", [
    textBlockSchema,
    metricBlockSchema,
    tableBlockSchema,
    barChartBlockSchema,
    stepsBlockSchema,
    controlsBlockSchema,
    flowBlockSchema,
    calloutBlockSchema,
    kvBlockSchema,
    comparisonBlockSchema,
    walkthroughBlockSchema,
    checklistBlockSchema,
    treeBlockSchema,
    progressBlockSchema,
    funnelBlockSchema,
    timelineBlockSchema,
    quadrantBlockSchema,
    distributionBlockSchema,
    z.object({
      type: z.literal("stack"),
      direction: z.enum(["row", "column"]),
      gap: z.number().int().min(0).max(24).optional(),
      children: z.array(childSchema).min(1).max(16),
    }),
    z.object({
      type: z.literal("tabs"),
      items: z
        .array(
          z.object({
            id: z.string().min(1).max(40),
            label: z.string().min(1).max(40),
            children: z.array(childSchema).min(1).max(16),
          }),
        )
        .min(1)
        .max(LIMITS.maxTabItems),
    }),
    z.object({
      type: z.literal("accordion"),
      items: z
        .array(
          z.object({
            id: z.string().min(1).max(40),
            title: z.string().min(1).max(100),
            badge: z.string().max(40).optional(),
            defaultOpen: z.boolean().optional(),
            children: z.array(childSchema).min(1).max(12),
          }),
        )
        .min(1)
        .max(LIMITS.maxAccordionItems),
    }),
  ]) as z.ZodType<NativeBlock>;
}

export type NativeControl = z.output<typeof nativeControlSchema>;

export type NativeBlock =
  | z.output<typeof textBlockSchema>
  | z.output<typeof metricBlockSchema>
  | z.output<typeof tableBlockSchema>
  | z.output<typeof barChartBlockSchema>
  | z.output<typeof stepsBlockSchema>
  | z.output<typeof controlsBlockSchema>
  | z.output<typeof flowBlockSchema>
  | z.output<typeof calloutBlockSchema>
  | z.output<typeof kvBlockSchema>
  | z.output<typeof comparisonBlockSchema>
  | z.output<typeof walkthroughBlockSchema>
  | z.output<typeof checklistBlockSchema>
  | z.output<typeof treeBlockSchema>
  | z.output<typeof progressBlockSchema>
  | z.output<typeof funnelBlockSchema>
  | z.output<typeof timelineBlockSchema>
  | z.output<typeof quadrantBlockSchema>
  | z.output<typeof distributionBlockSchema>
  | {
      type: "stack";
      direction: "row" | "column";
      gap?: number;
      children: NativeBlock[];
    }
  | {
      type: "tabs";
      items: Array<{
        id: string;
        label: string;
        children: NativeBlock[];
      }>;
    }
  | {
      type: "accordion";
      items: Array<{
        id: string;
        title: string;
        badge?: string;
        defaultOpen?: boolean;
        children: NativeBlock[];
      }>;
    };

export const nativeActionSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(48),
  variant: z.enum(["primary", "secondary"]).optional(),
});

export type NativeAction = z.output<typeof nativeActionSchema>;

const boundedBlockSchema = createBoundedBlockSchema(3);

export const nativeUiDocumentSchema = z
  .object({
    state: z.record(safeKeySchema, scalarValueSchema).optional(),
    computed: z.record(safeKeySchema, z.string().min(1).max(LIMITS.maxFormulaLength)).optional(),
    blocks: z.array(boundedBlockSchema).min(1).max(LIMITS.maxNativeNodes),
    actions: z.array(nativeActionSchema).max(LIMITS.maxActions).optional(),
  })
  .superRefine((doc, ctx) => {
    const state = createSafeDict(doc.state);
    const stateKeys = Object.keys(state);
    if (stateKeys.length > LIMITS.maxStateKeys) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `state exceeds maximum of ${LIMITS.maxStateKeys} keys.`,
      });
    }

    if (doc.computed) {
      const compKeys = Object.keys(doc.computed);
      if (compKeys.length > LIMITS.maxComputedKeys) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `computed exceeds maximum of ${LIMITS.maxComputedKeys} keys.`,
        });
      }
      for (const key of compKeys) {
        if (hasOwnKey(state, key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `computed key "${key}" conflicts with state key.`,
          });
          continue;
        }
        const evalRes = evaluateFormula(doc.computed[key], state);
        if (!evalRes.ok) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `computed["${key}"] invalid: ${evalRes.error}`,
          });
        }
      }
    }

    if (doc.actions) {
      const seen = new Set<string>();
      for (const action of doc.actions) {
        if (seen.has(action.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Duplicate action id "${action.id}".`,
          });
        }
        seen.add(action.id);
      }
    }

    let nodeCount = 0;
    let tableCells = 0;

    const visit = (blocks: NativeBlock[]) => {
      for (const block of blocks) {
        nodeCount += 1;
        if (nodeCount > LIMITS.maxNativeNodes) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `blocks exceed maximum of ${LIMITS.maxNativeNodes} total nodes.`,
          });
          return;
        }

        if (block.type === "table") {
          tableCells += block.columns.length + block.rows.reduce((acc, row) => acc + row.length, 0);
          if (tableCells > LIMITS.maxTableCells) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Total table cells exceed maximum of ${LIMITS.maxTableCells}.`,
            });
            return;
          }
        } else if (block.type === "controls") {
          for (const control of block.items) {
            if (!hasOwnKey(state, control.bind)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Control bind "${control.bind}" must be declared in state.`,
              });
              continue;
            }
            const initial = state[control.bind];
            if (control.kind === "stepper") {
              if (typeof initial !== "number") {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `Stepper bind "${control.bind}" must reference a numeric state value.`,
                });
              } else if (initial < control.min || initial > control.max) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `Stepper bind "${control.bind}" initial value (${initial}) must be within [${control.min}, ${control.max}].`,
                });
              }
            }
            if (control.kind === "toggle" && typeof initial !== "boolean") {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Toggle bind "${control.bind}" must reference a boolean state value.`,
              });
            }
            if (control.kind === "select") {
              const optionValues = new Set<string>();
              for (const opt of control.options) {
                if (optionValues.has(opt.value)) {
                  ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: `Duplicate select option value "${opt.value}" on "${control.bind}".`,
                  });
                }
                optionValues.add(opt.value);
              }
              if (typeof initial !== "string") {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `Select bind "${control.bind}" must reference a string state value.`,
                });
              } else if (!optionValues.has(initial)) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `Select bind "${control.bind}" initial value "${initial}" must match one of its options.`,
                });
              }
            }
            if (control.kind === "text_input" && typeof initial !== "string") {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Control "${control.bind}" must reference a string state value.`,
              });
            }
          }
        } else if (block.type === "stack") {
          visit(block.children);
        } else if (block.type === "tabs") {
          const tabIds = new Set<string>();
          for (const tab of block.items) {
            if (tabIds.has(tab.id)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Duplicate tab id "${tab.id}".`,
              });
            }
            tabIds.add(tab.id);
            visit(tab.children);
          }
        } else if (block.type === "checklist") {
          const checkIds = new Set<string>();
          for (const item of block.items) {
            if (checkIds.has(item.id)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Duplicate checklist item id "${item.id}".`,
              });
            }
            checkIds.add(item.id);
          }
        } else if (block.type === "tree") {
          let treeCount = 0;
          const seenTreeIds = new Set<string>();
          const visitTree = (nodes: NativeTreeNode[]) => {
            for (const node of nodes) {
              treeCount += 1;
              if (treeCount > LIMITS.maxTreeNodes) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `tree exceeds maximum of ${LIMITS.maxTreeNodes} total nodes.`,
                });
                return;
              }
              if (seenTreeIds.has(node.id)) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `Duplicate tree node id "${node.id}".`,
                });
              }
              seenTreeIds.add(node.id);
              if (node.children) visitTree(node.children);
            }
          };
          visitTree(block.nodes);
        } else if (block.type === "accordion") {
          const accIds = new Set<string>();
          for (const acc of block.items) {
            if (accIds.has(acc.id)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Duplicate accordion id "${acc.id}".`,
              });
            }
            accIds.add(acc.id);
            visit(acc.children);
          }
        }
      }
    };

    visit(doc.blocks);
  });

export type NativeUiDocument = z.output<typeof nativeUiDocumentSchema>;

export const htmlUiDocumentSchema = z.object({
  code: z.string().min(1).max(LIMITS.maxHtmlCodeLength),
  fallbackSummary: z.string().max(LIMITS.maxFallbackSummaryLength).optional(),
});

export type HtmlUiDocument = z.output<typeof htmlUiDocumentSchema>;

const basePayloadFields = {
  title: z.string().min(1).max(LIMITS.maxTitleLength),
  summary: z.string().max(LIMITS.maxSummaryLength).optional(),
  mode: z.enum(["native", "html"]),
  height: z.number().int().min(LIMITS.minHtmlHeight).max(LIMITS.maxHtmlHeight).optional(),
  native: nativeUiDocumentSchema.optional(),
  html: htmlUiDocumentSchema.optional(),
};

function refinePayloadMode(
  data: { mode: "native" | "html"; native?: NativeUiDocument; html?: HtmlUiDocument },
  ctx: z.RefinementCtx,
) {
  if (data.mode === "native" && !data.native) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'mode "native" requires the "native" document.',
    });
  }
  if (data.mode === "html" && !data.html) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'mode "html" requires the "html" document.',
    });
  }
}

export const renderIntelligentUiInputSchema = z
  .object({
    ...basePayloadFields,
  })
  .superRefine((data, ctx) => {
    refinePayloadMode(data, ctx);
    if (data.mode === "html" && data.html) {
      const check = validateStaticHtmlSnippet(data.html.code);
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `HTML validation failed: ${check.reason}`,
        });
      }
    }
  });

export const intelligentUiDataSchema = z
  .object({
    widgetId: z.string().min(1).max(LIMITS.maxWidgetIdLength),
    ...basePayloadFields,
  })
  .superRefine(refinePayloadMode);

export type RenderIntelligentUiInput = z.output<typeof renderIntelligentUiInputSchema>;
export type IntelligentUiPayload = z.output<typeof intelligentUiDataSchema>;

/** Pure JS UTF-8 byte counter (works in both Node and React Native without DOM/Node globals). */
export function measureUtf8Bytes(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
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

export function validateSerializedPayloadSize(
  payload: IntelligentUiPayload,
): { ok: true; bytes: number } | { ok: false; bytes: number; limit: number } {
  const bytes = measureUtf8Bytes(JSON.stringify(payload));
  if (bytes > LIMITS.maxPayloadUtf8Bytes) {
    return { ok: false, bytes, limit: LIMITS.maxPayloadUtf8Bytes };
  }
  return { ok: true, bytes };
}
