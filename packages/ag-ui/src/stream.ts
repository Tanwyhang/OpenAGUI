import {
  EventType,
  type BaseEvent,
  type Interrupt,
} from "@ag-ui/core";
import type { TextStreamPart, ToolSet } from "ai";

import type { OpenAGUIAgent, AgentContext } from "@openagui/core";

import type { ApprovalMetadata } from "./messages.js";

export type BridgeStreamOptions<TContext extends AgentContext> = {
  agent: OpenAGUIAgent<TContext>;
  runId: string;
  send: (event: BaseEvent) => void;
  stream: AsyncIterable<TextStreamPart<ToolSet>>;
};

export async function bridgeAIStream<TContext extends AgentContext>({
  agent,
  runId,
  send,
  stream,
}: BridgeStreamOptions<TContext>) {
  const interrupts: Interrupt[] = [];
  const openToolCalls = new Set<string>();

  for await (const part of stream) {
    switch (part.type) {
      case "text-start":
        send({
          type: EventType.TEXT_MESSAGE_START,
          messageId: textId(runId, part.id),
          role: "assistant",
        });
        break;

      case "text-delta":
        send({
          type: EventType.TEXT_MESSAGE_CONTENT,
          messageId: textId(runId, part.id),
          delta: part.text,
        });
        break;

      case "text-end":
        send({
          type: EventType.TEXT_MESSAGE_END,
          messageId: textId(runId, part.id),
        });
        break;

      case "tool-input-start":
        openToolCalls.add(part.id);
        send({
          type: EventType.TOOL_CALL_START,
          toolCallId: part.id,
          toolCallName: part.toolName,
        });
        break;

      case "tool-input-delta":
        send({
          type: EventType.TOOL_CALL_ARGS,
          toolCallId: part.id,
          delta: part.delta,
        });
        break;

      case "tool-input-end":
        send({
          type: EventType.TOOL_CALL_END,
          toolCallId: part.id,
        });
        break;

      case "tool-call":
        if (!openToolCalls.has(part.toolCallId)) {
          send({
            type: EventType.TOOL_CALL_START,
            toolCallId: part.toolCallId,
            toolCallName: part.toolName,
          });
          send({
            type: EventType.TOOL_CALL_ARGS,
            toolCallId: part.toolCallId,
            delta: JSON.stringify(part.input),
          });
          send({
            type: EventType.TOOL_CALL_END,
            toolCallId: part.toolCallId,
          });
        }
        break;

      case "tool-result":
        sendToolResult(send, runId, part.toolCallId, part.output);
        break;

      case "tool-error":
        sendToolResult(send, runId, part.toolCallId, {
          error: errorMessage(part.error),
        });
        break;

      case "tool-output-denied":
        sendToolResult(send, runId, part.toolCallId, {
          denied: true,
        });
        break;

      case "tool-approval-request": {
        if (!part.signature) {
          throw new Error(
            "AI SDK returned an unsigned approval request. Configure approvalSecret.",
          );
        }
        const definition = agent.getTool(part.toolCall.toolName);
        const approval: ApprovalMetadata = {
          approvalId: part.approvalId,
          signature: part.signature,
          toolCall: {
            input: part.toolCall.input,
            providerExecuted: part.toolCall.providerExecuted,
            toolCallId: part.toolCall.toolCallId,
            toolName: part.toolCall.toolName,
          },
        };
        interrupts.push({
          id: part.approvalId,
          message: definition
            ? `The agent wants to ${definition.description.toLowerCase()}`
            : `The agent wants to run ${part.toolCall.toolName}.`,
          metadata: { openagui: approval },
          reason: "tool_approval",
          toolCallId: part.toolCall.toolCallId,
        });
        break;
      }

      case "error":
        throw part.error;

      case "abort":
        throw new Error("Agent run aborted.");
    }
  }

  return interrupts;
}

function sendToolResult(
  send: (event: BaseEvent) => void,
  runId: string,
  toolCallId: string,
  output: unknown,
) {
  send({
    type: EventType.TOOL_CALL_RESULT,
    messageId: `${runId}:tool-result:${toolCallId}`,
    toolCallId,
    content: JSON.stringify(output),
    role: "tool",
  });
}

function textId(runId: string, partId: string) {
  return `${runId}:text:${partId}`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
