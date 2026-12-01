import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const demoRpc = defineRpc({
  name: "intelligent-ui.demo",
  input: z.object({
    agentId: z.string().min(1).max(128),
  }),
  output: z.object({
    created: z.array(
      z.object({
        widgetId: z.string(),
        title: z.string(),
        mode: z.enum(["native", "html"]),
      }),
    ),
    errors: z.array(z.string()),
  }),
});
