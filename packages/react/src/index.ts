"use client";

import { HttpAgent } from "@ag-ui/client";
import type { Interrupt, Message } from "@ag-ui/core";
import {
  useCallback,
  useEffect,
  useState,
} from "react";

export type UseOpenAGUIOptions = {
  agentId?: string;
  description?: string;
  endpoint: string;
  forwardedProps?: Record<string, unknown>;
};

export type ResolveInterruptOptions = {
  approved: boolean;
  interrupt: Interrupt;
  reason?: string;
};

export function useOpenAGUI({
  agentId = "openagui",
  description = "OpenAGUI agent",
  endpoint,
  forwardedProps,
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
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const sync = useCallback(() => {
    setMessages([...agent.messages]);
    setInterrupts([...agent.pendingInterrupts]);
  }, [agent]);

  useEffect(() => {
    const subscription = agent.subscribe({
      onMessagesChanged: sync,
      onRunFailed: ({ error: runError }) => setError(runError),
    });
    return subscription.unsubscribe;
  }, [agent, sync]);

  const run = useCallback(async () => {
    setError(null);
    setIsRunning(true);
    try {
      await agent.runAgent({ forwardedProps });
      sync();
    } catch (runError) {
      setError(
        runError instanceof Error
          ? runError
          : new Error("The OpenAGUI run failed."),
      );
    } finally {
      setIsRunning(false);
    }
  }, [agent, forwardedProps, sync]);

  const send = useCallback(
    async (content: string) => {
      const text = content.trim();
      if (!text || isRunning) return;
      agent.addMessage({
        id: crypto.randomUUID(),
        role: "user",
        content: text,
      });
      sync();
      await run();
    },
    [agent, isRunning, run, sync],
  );

  const resolveInterrupt = useCallback(
    async ({
      approved,
      interrupt,
      reason,
    }: ResolveInterruptOptions) => {
      const approval = interrupt.metadata?.openagui;
      if (!approval) {
        throw new Error("The interrupt is missing OpenAGUI approval metadata.");
      }

      setError(null);
      setIsRunning(true);
      try {
        await agent.runAgent({
          forwardedProps,
          resume: [
            {
              interruptId: interrupt.id,
              status: approved ? "resolved" : "cancelled",
              payload: { approval, approved, reason },
            },
          ],
        });
        sync();
      } catch (runError) {
        setError(
          runError instanceof Error
            ? runError
            : new Error("The OpenAGUI approval failed."),
        );
      } finally {
        setIsRunning(false);
      }
    },
    [agent, forwardedProps, sync],
  );

  return {
    abort: () => agent.abortRun(),
    agent,
    error,
    interrupts,
    isRunning,
    messages,
    resolveInterrupt,
    run,
    send,
  };
}
