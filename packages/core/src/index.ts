import {
  ToolLoopAgent,
  stepCountIs,
  tool,
  type ToolChoice,
  type FlexibleSchema,
  type LanguageModel,
  type ModelMessage,
  type StreamTextResult,
  type ToolSet,
} from "ai";

import {
  pageContextInstructions,
  type AgentRunContext,
} from "./page-context.js";

export {
  DEFAULT_PAGE_CONTEXT_MAX_CHARS,
  pageContextInstructions,
  parsePageContext,
  type AgentRunContext,
  type PageContext,
} from "./page-context.js";

export type ToolRisk = "read" | "write" | "external";

export type AgentActor = {
  id: string;
};

export type AgentContext = {
  actor: AgentActor;
  tenantId: string;
} & Record<string, unknown>;

export type ToolAuthorizationInput<
  TContext extends AgentContext,
  TInput,
> = {
  context: TContext;
  input: TInput;
};

export type ToolExecutionInput<
  TContext extends AgentContext,
  TInput,
> = ToolAuthorizationInput<TContext, TInput> & {
  abortSignal?: AbortSignal;
  toolCallId: string;
};

type ToolDefinitionInput<TContext extends AgentContext, TInput, TOutput> = {
  authorize?: (
    options: ToolAuthorizationInput<TContext, TInput>,
  ) => boolean | PromiseLike<boolean>;
  description: string;
  execute: (
    options: ToolExecutionInput<TContext, TInput>,
  ) => TOutput | PromiseLike<TOutput> | AsyncIterable<TOutput>;
  inputSchema: FlexibleSchema<TInput>;
  name: string;
  outputSchema?: FlexibleSchema<TOutput>;
  risk: ToolRisk;
  strict?: boolean;
};

export type AgentTool<TContext extends AgentContext = AgentContext> = {
  authorize?: (
    options: ToolAuthorizationInput<TContext, unknown>,
  ) => boolean | PromiseLike<boolean>;
  description: string;
  execute: (
    options: ToolExecutionInput<TContext, unknown>,
  ) => unknown | PromiseLike<unknown> | AsyncIterable<unknown>;
  inputSchema: FlexibleSchema<unknown>;
  name: string;
  outputSchema?: FlexibleSchema<unknown>;
  risk: ToolRisk;
  strict?: boolean;
};

export function defineTool<
  TContext extends AgentContext,
  TInput,
  TOutput,
>(
  definition: ToolDefinitionInput<TContext, TInput, TOutput>,
): AgentTool<TContext> {
  assertToolName(definition.name);

  return {
    ...definition,
    authorize: definition.authorize
      ? ({ context, input }) =>
          definition.authorize?.({
            context,
            input: input as TInput,
          }) ?? false
      : undefined,
    execute: ({ context, input, abortSignal, toolCallId }) =>
      definition.execute({
        context,
        input: input as TInput,
        abortSignal,
        toolCallId,
      }),
    inputSchema: definition.inputSchema as FlexibleSchema<unknown>,
    outputSchema: definition.outputSchema as
      | FlexibleSchema<unknown>
      | undefined,
  };
}

export type AgentInstructions<TContext extends AgentContext> =
  | string
  | ((
      context: TContext,
      runContext: AgentRunContext,
    ) => string | PromiseLike<string>);

export type AgentModel =
  | LanguageModel
  | (() => LanguageModel | PromiseLike<LanguageModel>);

export type AgentToolRoute = {
  activeTools?: readonly string[];
  toolChoice?:
    | "auto"
    | "none"
    | "required"
    | { type: "tool"; toolName: string };
};

export type AgentToolRoutingInput<TContext extends AgentContext> = {
  availableTools: readonly string[];
  context: TContext;
  messages: readonly ModelMessage[];
  runContext: AgentRunContext;
  stepNumber: number;
};

export type AgentToolRouter<TContext extends AgentContext> = (
  input: AgentToolRoutingInput<TContext>,
) => AgentToolRoute | undefined | PromiseLike<AgentToolRoute | undefined>;

export const DEFAULT_AGENT_HARNESS_INSTRUCTIONS = [
  "Tool definitions and schemas are private protocol data. Never quote, print, serialize, or narrate tool-call JSON; invoke tools through native tool calls.",
  "Use a relevant read tool immediately when application facts are required. Never invent records, metrics, state, or tool outcomes.",
  "A tool result is the sole authority for whether an operation happened. Never claim an action completed unless a matching result from the current run confirms success.",
  "If a tool execution is denied, do not retry it unless the user asks again.",
].join("\n");

export type CreateAgentOptions<TContext extends AgentContext> = {
  approvalSecret?: string | Uint8Array;
  harnessInstructions?: string | false;
  id?: string;
  instructions: AgentInstructions<TContext>;
  maxSteps?: number;
  model: AgentModel;
  routeTools?: AgentToolRouter<TContext>;
  timeout?: number;
  tools?: readonly AgentTool<TContext>[];
};

export type PreparedAgent<TContext extends AgentContext> = {
  stream: (
    messages: ModelMessage[],
    abortSignal?: AbortSignal,
  ) => Promise<StreamTextResult<ToolSet, TContext, never>>;
};

export class OpenAGUIAgent<TContext extends AgentContext> {
  readonly id: string;
  readonly tools: readonly AgentTool<TContext>[];

  private readonly options: CreateAgentOptions<TContext>;

  constructor(options: CreateAgentOptions<TContext>) {
    this.id = options.id ?? "openagui";
    this.options = options;
    this.tools = options.tools ?? [];

    const duplicate = findDuplicate(this.tools.map(({ name }) => name));
    if (duplicate) {
      throw new Error(`Duplicate OpenAGUI tool name: ${duplicate}`);
    }
    if (
      this.tools.some(({ risk }) => risk !== "read") &&
      !options.approvalSecret
    ) {
      throw new Error(
        "Write and external tools require approvalSecret for AI SDK 7 signed approvals.",
      );
    }
  }

  getTool(name: string) {
    return this.tools.find((candidate) => candidate.name === name);
  }

  async prepare(
    context: TContext,
    runContext: AgentRunContext = { forwardedProps: {} },
  ): Promise<PreparedAgent<TContext>> {
    const model =
      typeof this.options.model === "function"
        ? await this.options.model()
        : this.options.model;
    const applicationInstructions =
      typeof this.options.instructions === "function"
        ? await this.options.instructions(context, runContext)
        : this.options.instructions;
    const instructions = [
      this.options.harnessInstructions === false
        ? undefined
        : this.options.harnessInstructions ??
          DEFAULT_AGENT_HARNESS_INSTRUCTIONS,
      applicationInstructions,
      pageContextInstructions(runContext.pageContext),
    ]
      .filter((value): value is string => Boolean(value))
      .join("\n\n");

    const aiTools: ToolSet = Object.fromEntries(
      this.tools.map((definition) => [
        definition.name,
        tool({
          description: definition.description,
          execute: async (input, execution) => {
            const authorized =
              (await definition.authorize?.({
                context,
                input,
              })) ?? true;
            if (!authorized) {
              throw new Error(`Not authorized to run ${definition.name}.`);
            }

            return definition.execute({
              abortSignal: execution.abortSignal,
              context,
              input,
              toolCallId: execution.toolCallId,
            });
          },
          inputSchema: definition.inputSchema,
          ...(definition.outputSchema
            ? { outputSchema: definition.outputSchema }
            : {}),
          strict: definition.strict,
        }),
      ]),
    );
    const runtime = new ToolLoopAgent<never, ToolSet, TContext>({
      id: this.id,
      instructions,
      model,
      runtimeContext: context,
      stopWhen: stepCountIs(this.options.maxSteps ?? 12),
      ...(this.options.routeTools
        ? {
            prepareStep: async ({ messages, stepNumber }) => {
              const route = await this.options.routeTools?.({
                availableTools: this.tools.map(({ name }) => name),
                context,
                messages,
                runContext,
                stepNumber,
              });
              return normalizeToolRoute(route, this.tools);
            },
          }
        : {}),
      toolApproval: async ({ toolCall }) => {
        const definition = this.getTool(toolCall.toolName);
        if (!definition) {
          return { type: "denied", reason: "Unknown tool." };
        }
        const authorized =
          (await definition.authorize?.({
            context,
            input: toolCall.input,
          })) ?? true;
        if (!authorized) {
          return { type: "denied", reason: "Not authorized." };
        }
        return definition.risk === "read"
          ? "not-applicable"
          : "user-approval";
      },
      tools: aiTools,
      ...(this.options.approvalSecret
        ? {
            experimental_toolApprovalSecret: this.options.approvalSecret,
          }
        : {}),
    });

    return {
      stream: (messages, abortSignal) =>
        runtime.stream({
          abortSignal,
          messages,
          timeout: this.options.timeout,
        }),
    };
  }
}

export function createAgent<TContext extends AgentContext>(
  options: CreateAgentOptions<TContext>,
) {
  return new OpenAGUIAgent(options);
}

function assertToolName(name: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name)) {
    throw new Error(
      `Invalid tool name "${name}". Use letters, numbers, underscores or hyphens.`,
    );
  }
}

function findDuplicate(values: readonly string[]) {
  const seen = new Set<string>();
  return values.find((value) => {
    if (seen.has(value)) return true;
    seen.add(value);
    return false;
  });
}

function normalizeToolRoute<TContext extends AgentContext>(
  route: AgentToolRoute | undefined,
  tools: readonly AgentTool<TContext>[],
) {
  if (!route) return undefined;

  const available = new Set(tools.map(({ name }) => name));
  const activeTools = route.activeTools
    ? [...new Set(route.activeTools)]
    : undefined;
  for (const name of activeTools ?? []) {
    if (!available.has(name)) {
      throw new Error(`Tool router selected unknown tool: ${name}`);
    }
  }

  if (
    typeof route.toolChoice === "object" &&
    !available.has(route.toolChoice.toolName)
  ) {
    throw new Error(
      `Tool router forced unknown tool: ${route.toolChoice.toolName}`,
    );
  }
  if (
    typeof route.toolChoice === "object" &&
    activeTools &&
    !activeTools.includes(route.toolChoice.toolName)
  ) {
    throw new Error(
      `Forced tool is not active: ${route.toolChoice.toolName}`,
    );
  }

  return {
    ...(activeTools ? { activeTools } : {}),
    ...(route.toolChoice
      ? { toolChoice: route.toolChoice as ToolChoice<ToolSet> }
      : {}),
  };
}
