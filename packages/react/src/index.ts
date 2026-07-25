"use client";

import { HttpAgent } from "@ag-ui/client";
import type { Interrupt, Message } from "@ag-ui/core";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  capturePageContext,
  type CapturePageContextOptions,
} from "./page-context.js";

export {
  capturePageContext,
  type CapturePageContextOptions,
} from "./page-context.js";

export type ForwardedProps =
  | Record<string, unknown>
  | (() => Record<string, unknown>);

export type PageContextSource =
  | true
  | CapturePageContextOptions
  | (() => ReturnType<typeof capturePageContext>);

export type UseOpenAGUIOptions = {
  agentId?: string;
  description?: string;
  endpoint: string;
  forwardedProps?: ForwardedProps;
  pageContext?: false | PageContextSource;
};

export type ResolveInterruptOptions = {
  approved: boolean;
  interrupt: Interrupt;
  reason?: string;
};

export type OpenAGUIStatus = "approving" | "idle" | "running";

export function useOpenAGUI({
  agentId = "openagui",
  description = "OpenAGUI agent",
  endpoint,
  forwardedProps,
  pageContext = false,
}: UseOpenAGUIOptions) {
  const [agent] = useState(
    () =>
      new HttpAgent({
        agentId,
        description,
        url: endpoint,
      }),
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [interrupts, setInterrupts] = useState<Interrupt[]>([]);
  const [status, setStatus] = useState<OpenAGUIStatus>("idle");
  const [error, setError] = useState<Error | null>(null);
  const pendingRunsRef = useRef(0);
  const runQueueRef = useRef<Promise<void>>(Promise.resolve());

  const sync = useCallback(() => {
    setMessages([...agent.messages]);
    setInterrupts([...agent.pendingInterrupts]);
  }, [agent]);

  useEffect(() => {
    const subscription = agent.subscribe({
      onMessagesChanged: sync,
      onRunFailed: ({ error: runError }) => {
        setError(runError);
        sync();
      },
    });
    return subscription.unsubscribe;
  }, [agent, sync]);

  const executeRun = useCallback(async (
    nextStatus: Exclude<OpenAGUIStatus, "idle">,
    resume?: Array<{
      interruptId: string;
      payload: Record<string, unknown>;
      status: "cancelled" | "resolved";
    }>,
  ) => {
    setError(null);
    setStatus(nextStatus);
    try {
      await agent.runAgent({
        forwardedProps: resolveForwardedProps(forwardedProps, pageContext),
        ...(resume?.length ? { resume } : {}),
      });
      sync();
    } catch (runError) {
      setError(
        runError instanceof Error
          ? runError
          : new Error("The OpenAGUI run failed."),
      );
    } finally {
      pendingRunsRef.current = Math.max(0, pendingRunsRef.current - 1);
      if (pendingRunsRef.current === 0) setStatus("idle");
    }
  }, [agent, forwardedProps, pageContext, sync]);

  const enqueueRun = useCallback((
    nextStatus: Exclude<OpenAGUIStatus, "idle">,
    resume?: Array<{
      interruptId: string;
      payload: Record<string, unknown>;
      status: "cancelled" | "resolved";
    }>,
  ) => {
    pendingRunsRef.current += 1;
    const queuedRun = runQueueRef.current
      .catch(() => undefined)
      .then(() => executeRun(nextStatus, resume));
    runQueueRef.current = queuedRun;
    return queuedRun;
  }, [executeRun]);

  const run = useCallback(
    () => enqueueRun("running"),
    [enqueueRun],
  );

  const send = useCallback(
    async (content: string) => {
      const text = content.trim();
      if (
        !text ||
        pendingRunsRef.current > 0 ||
        agent.pendingInterrupts.length > 0
      ) {
        return;
      }
      agent.addMessage({
        id: crypto.randomUUID(),
        role: "user",
        content: text,
      });
      sync();
      await run();
    },
    [agent, run, sync],
  );

  const resolveInterrupts = useCallback(
    (decisions: readonly ResolveInterruptOptions[]) => {
      if (!decisions.length) return Promise.resolve();

      const resume = decisions.map(({ approved, interrupt, reason }) => {
        const approval = interrupt.metadata?.openagui;
        if (!approval) {
          throw new Error(
            "The interrupt is missing OpenAGUI approval metadata.",
          );
        }

        return {
          interruptId: interrupt.id,
          status: approved
            ? "resolved" as const
            : "cancelled" as const,
          payload: { approval, approved, reason },
        };
      });

      return enqueueRun("approving", resume);
    },
    [enqueueRun],
  );

  const resolveInterrupt = useCallback(
    (decision: ResolveInterruptOptions) => resolveInterrupts([decision]),
    [resolveInterrupts],
  );

  const toolCalls = messages.flatMap((message) =>
    message.role === "assistant" ? message.toolCalls ?? [] : [],
  );
  const isRunning = status !== "idle";

  return {
    abort: () => agent.abortRun(),
    agent,
    error,
    interrupts,
    isApproving: status === "approving",
    isRunning,
    messages,
    resolveInterrupt,
    resolveInterrupts,
    run,
    send,
    status,
    toolCalls,
  };
}

function resolveForwardedProps(
  forwardedProps: ForwardedProps | undefined,
  pageContext: false | PageContextSource,
) {
  const base =
    typeof forwardedProps === "function"
      ? forwardedProps()
      : forwardedProps ?? {};
  if (!pageContext) return base;

  const captured =
    typeof pageContext === "function"
      ? pageContext()
      : capturePageContext(pageContext === true ? {} : pageContext);

  return captured
    ? { ...base, pageContext: captured }
    : base;
}
