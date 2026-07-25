import {
  EventType,
  RunAgentInputSchema,
  type BaseEvent,
  type RunAgentInput,
} from "@ag-ui/core";
import {
  approvalResponsesToModelMessages,
  approvalToolCallIds,
  bridgeAIStream,
  createAGUIEventStream,
  toModelMessages,
} from "@openagui/ag-ui";
import type {
  AgentContext,
  OpenAGUIAgent,
} from "@openagui/core";
import { parsePageContext } from "@openagui/core";

export type ResolveContext<TContext extends AgentContext> = (
  request: Request,
  input: RunAgentInput,
) => TContext | PromiseLike<TContext>;

export type OpenAGUIHandlerOptions<TContext extends AgentContext> = {
  maxMessages?: number;
  pageContext?: false | {
    forwardedProp?: string;
    maxChars?: number;
  };
  resolveContext: ResolveContext<TContext>;
};

export function createOpenAGUIHandler<TContext extends AgentContext>(
  agent: OpenAGUIAgent<TContext>,
  options: OpenAGUIHandlerOptions<TContext>,
) {
  return async function handleOpenAGUIRequest(request: Request) {
    if (request.method !== "POST") {
      return Response.json(
        { error: "Method not allowed." },
        { status: 405, headers: { Allow: "POST" } },
      );
    }

    const parsed = RunAgentInputSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return Response.json(
        { error: "Invalid AG-UI run input." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    let context: TContext;
    try {
      context = await options.resolveContext(request, input);
    } catch (error) {
      return Response.json(
        { error: errorMessage(error) },
        { status: statusFromError(error) },
      );
    }

    return createAGUIEventStream(
      request.headers.get("accept"),
      async (send) => {
        send({
          type: EventType.RUN_STARTED,
          threadId: input.threadId,
          runId: input.runId,
        });

        try {
          const resumedMessages = approvalResponsesToModelMessages(input.resume);
          const messages = [
            ...toModelMessages(input.messages, {
              excludeToolCallIds: approvalToolCallIds(input.resume),
              maxMessages: options.maxMessages ?? 50,
            }),
            ...resumedMessages,
          ];
          const forwardedProps = isRecord(input.forwardedProps)
            ? input.forwardedProps
            : {};
          const pageContextOptions =
            options.pageContext === false ? undefined : options.pageContext;
          const pageContext =
            options.pageContext === false
              ? undefined
              : parsePageContext(
                  forwardedProps[
                    pageContextOptions?.forwardedProp ?? "pageContext"
                  ],
                  pageContextOptions?.maxChars,
                );
          const prepared = await agent.prepare(context, {
            forwardedProps,
            pageContext,
          });
          const result = await prepared.stream(messages, request.signal);
          const interrupts = await bridgeAIStream({
            agent,
            runId: input.runId,
            send,
            stream: result.stream,
          });

          send({
            type: EventType.RUN_FINISHED,
            threadId: input.threadId,
            runId: input.runId,
            outcome: interrupts.length
              ? { type: "interrupt", interrupts }
              : { type: "success" },
          });
        } catch (error) {
          sendRunError(send, error);
        }
      },
    );
  };
}

export class OpenAGUIAuthError extends Error {
  readonly status: number;

  constructor(message = "Unauthorized.", status = 401) {
    super(message);
    this.name = "OpenAGUIAuthError";
    this.status = status;
  }
}

function sendRunError(send: (event: BaseEvent) => void, error: unknown) {
  send({
    type: EventType.RUN_ERROR,
    message: errorMessage(error),
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The OpenAGUI run failed unexpectedly.";
}

function statusFromError(error: unknown) {
  return error instanceof OpenAGUIAuthError ? error.status : 500;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
