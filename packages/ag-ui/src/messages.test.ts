import type { Message, ResumeEntry } from "@ag-ui/core";
import { describe, expect, it } from "vitest";

import {
  approvalResponsesToModelMessages,
  toModelMessages,
} from "./messages.js";

describe("AG-UI message bridge", () => {
  it("preserves text and tool history", () => {
    const messages: Message[] = [
      { id: "u1", role: "user", content: "Find the customer" },
      {
        id: "a1",
        role: "assistant",
        content: "Searching.",
        toolCalls: [
          {
            id: "call-1",
            type: "function",
            function: {
              name: "customer_search",
              arguments: '{"query":"Ada"}',
            },
          },
        ],
      },
      {
        id: "t1",
        role: "tool",
        toolCallId: "call-1",
        content: '{"name":"Ada"}',
      },
    ];

    expect(toModelMessages(messages)).toHaveLength(3);
  });

  it("converts AG-UI resumes into AI SDK approval messages", () => {
    const resume: ResumeEntry[] = [
      {
        interruptId: "approval-1",
        status: "resolved",
        payload: {
          approved: true,
          approval: {
            approvalId: "approval-1",
            signature: "signed",
            toolCall: {
              input: { message: "Hello" },
              toolCallId: "call-1",
              toolName: "message_send",
            },
          },
        },
      },
    ];

    const messages = approvalResponsesToModelMessages(resume);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toMatchObject({
      role: "tool",
      content: [{ approved: true, type: "tool-approval-response" }],
    });
  });

  it("bounds conversation history without breaking recent messages", () => {
    const messages: Message[] = Array.from({ length: 60 }, (_, index) => ({
      id: `u${index}`,
      role: "user",
      content: `Message ${index}`,
    }));

    const modelMessages = toModelMessages(messages, { maxMessages: 12 });
    expect(modelMessages).toHaveLength(12);
    expect(modelMessages[0]).toMatchObject({
      role: "user",
      content: "Message 48",
    });
  });
});
