import type { PluginClientContext } from "@getpaseo/plugin/client";
import { IntelligentUiSettingsScreen } from "./client/settings-screen";
import { createStagePanelComponent } from "./client/stage-panel";
import { clearStore } from "./client/store";
import { createIntelligentUiTimelineComponent } from "./client/ui-card";
import { STAGE_PANEL_ID, TIMELINE_KIND, TIMELINE_VERSION } from "./shared/constants";
import { demoRpc } from "./shared/rpc";
import { intelligentUiDataSchema } from "./shared/schema";

export default function contribute(client: PluginClientContext) {
  const removeRenderer = client.addTimelineRenderer({
    kind: TIMELINE_KIND,
    version: TIMELINE_VERSION,
    schema: intelligentUiDataSchema,
    Component: createIntelligentUiTimelineComponent(client),
  });

  const removeStagePanel = client.addAgentPanel({
    id: STAGE_PANEL_ID,
    title: "UI Stage",
    icon: "LayoutGrid",
    Component: createStagePanelComponent(client),
  });

  const removeSettings = client.addSettingsScreen({
    id: "intelligent-ui-settings",
    title: "Intelligent UI",
    icon: "Sparkles",
    Component: IntelligentUiSettingsScreen,
  });

  const removeDemoCommand = client.addSlashCommand({
    name: "ui-demo",
    description: "在当前会话生成 Native 与受限 HTML/SVG 混合演示卡片",
    argumentHint: "",
    context: "agent",
    async onSubmit({ agent, rpc }) {
      const result = await rpc(demoRpc, { agentId: agent.id });
      if (result.created.length === 0 && result.errors.length > 0) {
        throw new Error(`演示卡片生成失败：${result.errors.join("；")}`);
      }
      if (result.errors.length > 0) {
        throw new Error(
          `已生成 ${result.created.length} 张演示卡片，但部分失败：${result.errors.join("；")}`,
        );
      }
    },
  });

  return () => {
    removeRenderer();
    removeStagePanel();
    removeSettings();
    removeDemoCommand();
    clearStore();
  };
}
