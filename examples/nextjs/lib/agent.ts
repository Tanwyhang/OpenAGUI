import { createAgent, defineTool, type AgentContext } from "@openagui/core";
import { OpenAGUIAuthError } from "@openagui/next";
import { z } from "zod";

type AppContext = AgentContext & {
  permissions: string[];
};

export function getAgent() {
  return createAgent<AppContext>({
    approvalSecret: process.env.OPENAGUI_APPROVAL_SECRET!,
    instructions: ({ tenantId }) =>
      `You are the operations assistant for tenant ${tenantId}.`,
    model: "openai/gpt-5.5",
    tools: [
      defineTool({
        description: "Read the current workspace status.",
        execute: ({ context }) => ({ tenantId: context.tenantId, ok: true }),
        inputSchema: z.object({}),
        name: "workspace_status",
        risk: "read",
        strict: true,
      }),
    ],
  });
}

export async function authenticateRequest(request: Request) {
  const userId = request.headers.get("x-user-id");
  const tenantId = request.headers.get("x-tenant-id");
  if (!userId || !tenantId) throw new OpenAGUIAuthError();

  return {
    actor: { id: userId },
    tenantId,
    permissions: [],
  };
}
