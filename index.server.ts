import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runDemoWidgets } from "./server/demo";
import { INTELLIGENT_UI_SYSTEM_PROMPT } from "./server/prompt";
import { createRenderIntelligentUiTool } from "./server/tool";
import { demoRpc } from "./shared/rpc";
import { intelligentUiSettings } from "./shared/settings";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(intelligentUiSettings);
  const isEnabled = async () => {
    const state = await settings.read();
    return state.status === "ready" && state.values.enabled;
  };
  const renderTool = createRenderIntelligentUiTool(isEnabled);

  const removeOpenHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.background || request.purpose !== "interactive") {
      return undefined;
    }
    if (!(await isEnabled())) {
      return undefined;
    }
    return {
      ...request,
      appendSystemPrompt: [
        ...(request.appendSystemPrompt ?? []),
        INTELLIGENT_UI_SYSTEM_PROMPT,
      ],
      tools: [...request.tools, renderTool],
    };
  });

  server.handle(demoRpc, async ({ agentId }, { paseo }) => {
    return runDemoWidgets(paseo, agentId);
  });

  return () => {
    removeOpenHook();
  };
}
