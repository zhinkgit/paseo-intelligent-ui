import { formatIntelligentUiDraft } from "../shared/draft-format";
import type { StateRecord } from "../shared/expr";

export interface FrozenDraftProposal {
  readonly hostId: string;
  readonly agentId: string;
  readonly widgetId: string;
  readonly actionId: string;
  readonly actionLabel: string;
  readonly draftText: string;
}

export function buildFixedDraftProposal(input: {
  hostId: string;
  agentId: string;
  widgetId: string;
  title: string;
  actionId: string;
  actionLabel: string;
  state: StateRecord;
  computed: Record<string, number | string>;
}): FrozenDraftProposal {
  return Object.freeze({
    hostId: input.hostId,
    agentId: input.agentId,
    widgetId: input.widgetId,
    actionId: input.actionId,
    actionLabel: input.actionLabel,
    draftText: formatIntelligentUiDraft(input),
  });
}
