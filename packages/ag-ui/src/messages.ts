import type {
  Message as AGUIMessage,
  ResumeEntry,
} from "@ag-ui/core";
import type { ModelMessage } from "ai";

export type ApprovalMetadata = {
  approvalId: string;
  signature: string;
  toolCall: {
    input: unknown;
    providerExecuted?: boolean;
    toolCallId: string;
    toolName: string;
  };
};

export function toModelMessages(
  messages: readonly AGUIMessage[],
  options?: {
    excludeToolCallIds?: ReadonlySet<string>;
    maxMessages?: number;
  },
) {
  const toolNames = new Map<string, string>();
  const output: ModelMessage[] = [];
  const maxMessages = options?.maxMessages;
  const boundedMessages =
    typeof maxMessages === "number" && Number.isFinite(maxMessages)
      ? messages.slice(-Math.max(1, Math.floor(maxMessages)))
      : messages;

  for (const message of boundedMessages) {
    if (message.role === "user") {
      const text =
        typeof message.content === "string"
          ? message.content
          : message.content
              .filter((part) => part.type === "text")
              .map((part) => part.text)
              .join("\n");
      if (text.trim()) output.push({ role: "user", content: text });
      continue;
    }

    if (message.role === "assistant") {
      const content: Extract<
        ModelMessage,
        { role: "assistant" }
      >["content"] = [];
      if (message.content?.trim()) {
        content.push({ type: "text", text: message.content });
      }
      for (const call of message.toolCalls ?? []) {
        if (options?.excludeToolCallIds?.has(call.id)) continue;
        toolNames.set(call.id, call.function.name);
        content.push({
          type: "tool-call",
          input: parseJSON(call.function.arguments),
          toolCallId: call.id,
          toolName: call.function.name,
        });
      }
      if (content.length) output.push({ role: "assistant", content });
      continue;
    }

    if (message.role === "tool") {
      const toolName = toolNames.get(message.toolCallId);
      if (!toolName) continue;
      output.push({
        role: "tool",
        content: [
          {
            type: "tool-result",
            output: message.error
              ? { type: "error-text", value: message.error }
              : { type: "text", value: message.content },
            toolCallId: message.toolCallId,
            toolName,
          },
        ],
      });
    }
  }

  return output;
}

export function approvalResponsesToModelMessages(
  resume: readonly ResumeEntry[] | undefined,
) {
  if (!resume?.length) return [];

  return resume.flatMap((entry): ModelMessage[] => {
    const payload = parseApprovalPayload(entry.payload);
    const approval = payload.approval;
    const toolCall = approval.toolCall;

    return [
      {
        role: "assistant",
        content: [
          {
            type: "tool-call",
            input: toolCall.input,
            providerExecuted: toolCall.providerExecuted,
            toolCallId: toolCall.toolCallId,
            toolName: toolCall.toolName,
          },
          {
            type: "tool-approval-request",
            approvalId: approval.approvalId,
            signature: approval.signature,
            toolCallId: toolCall.toolCallId,
          },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-approval-response",
            approvalId: approval.approvalId,
            approved:
              entry.status === "resolved" && payload.approved === true,
            reason: payload.reason,
            providerExecuted: toolCall.providerExecuted,
          },
        ],
      },
    ];
  });
}

export function approvalToolCallIds(
  resume: readonly ResumeEntry[] | undefined,
) {
  return new Set(
    (resume ?? []).map(
      (entry) => parseApprovalPayload(entry.payload).approval.toolCall.toolCallId,
    ),
  );
}

function parseApprovalPayload(value: unknown): {
  approval: ApprovalMetadata;
  approved?: boolean;
  reason?: string;
} {
  if (!isRecord(value) || !isApprovalMetadata(value.approval)) {
    throw new Error("Invalid OpenAGUI approval response.");
  }

  return {
    approval: value.approval,
    approved: value.approved === true,
    reason: typeof value.reason === "string" ? value.reason : undefined,
  };
}

function isApprovalMetadata(value: unknown): value is ApprovalMetadata {
  if (!isRecord(value) || !isRecord(value.toolCall)) return false;
  return (
    typeof value.approvalId === "string" &&
    typeof value.signature === "string" &&
    typeof value.toolCall.toolCallId === "string" &&
    typeof value.toolCall.toolName === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJSON(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}
