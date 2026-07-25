import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createAgent, defineTool, type AgentContext } from "./index.js";

type TestContext = AgentContext & {
  canWrite: boolean;
};

describe("OpenAGUI core", () => {
  it("rejects unsafe tool names", () => {
    expect(() =>
      defineTool<TestContext, { value: string }, string>({
        description: "Unsafe name",
        execute: ({ input }) => input.value,
        inputSchema: z.object({ value: z.string() }),
        name: "unsafe.tool",
        risk: "read",
      }),
    ).toThrow("Invalid tool name");
  });

  it("requires signed approvals for mutating tools", () => {
    const writeTool = defineTool<TestContext, { value: string }, string>({
      description: "Write a value",
      execute: ({ input }) => input.value,
      inputSchema: z.object({ value: z.string() }),
      name: "write_value",
      risk: "write",
    });

    expect(() =>
      createAgent<TestContext>({
        instructions: "Test",
        model: "openai/gpt-5.5",
        tools: [writeTool],
      }),
    ).toThrow("approvalSecret");
  });
});
