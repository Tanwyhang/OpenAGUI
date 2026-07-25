import { createServer, type IncomingMessage } from "node:http";

import { createAgent, defineTool, type AgentContext } from "@openagui/core";
import {
  OpenAGUIAuthError,
  createOpenAGUIHandler,
} from "@openagui/server";
import { z } from "zod";

type ExampleContext = AgentContext & {
  permissions: string[];
};

const approvalSecret = process.env.OPENAGUI_APPROVAL_SECRET;

if (!approvalSecret) {
  throw new Error("OPENAGUI_APPROVAL_SECRET is required");
}

const agent = createAgent<ExampleContext>({
  approvalSecret,
  id: "standalone-example",
  instructions:
    "You are a concise assistant. Use the echo tool when the user asks you to repeat something.",
  model: "openai/gpt-5.5",
  tools: [
    defineTool({
      description: "Echo a message without changing application state.",
      execute: ({ input }) => ({ echoed: input.message }),
      inputSchema: z.object({ message: z.string() }),
      name: "echo",
      risk: "read",
      strict: true,
    }),
    defineTool({
      authorize: ({ context }) =>
        context.permissions.includes("notes.write"),
      description: "Save a note in the host application.",
      execute: ({ input, context }) => ({
        note: input.note,
        savedForTenant: context.tenantId,
      }),
      inputSchema: z.object({ note: z.string().min(1) }),
      name: "save_note",
      risk: "write",
      strict: true,
    }),
  ],
});

const handleAgent = createOpenAGUIHandler(agent, {
  resolveContext(request) {
    const actorId = request.headers.get("x-user-id");
    const tenantId = request.headers.get("x-tenant-id");
    if (!actorId || !tenantId) {
      throw new OpenAGUIAuthError(
        "Provide x-user-id and x-tenant-id in this example.",
      );
    }

    return {
      actor: { id: actorId },
      tenantId,
      permissions: ["notes.write"],
    };
  },
});

const server = createServer(async (incoming, outgoing) => {
  const request = await toWebRequest(incoming);
  const response =
    new URL(request.url).pathname === "/agent"
      ? await handleAgent(request)
      : new Response("OpenAGUI standalone example", { status: 200 });

  outgoing.writeHead(
    response.status,
    Object.fromEntries(response.headers.entries()),
  );
  if (!response.body) {
    outgoing.end();
    return;
  }

  const reader = response.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    outgoing.write(value);
  }
  outgoing.end();
});

server.listen(3001, () => {
  console.log("OpenAGUI listening on http://localhost:3001/agent");
});

async function toWebRequest(request: IncomingMessage) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const body = chunks.length ? Buffer.concat(chunks) : undefined;

  return new Request(`http://${request.headers.host}${request.url}`, {
    body,
    headers: request.headers as HeadersInit,
    method: request.method,
  });
}
