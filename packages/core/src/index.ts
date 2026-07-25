import {
  ToolLoopAgent,
  stepCountIs,
  tool,
  type FlexibleSchema,
  type LanguageModel,
  type ModelMessage,
  type StreamTextResult,
  type ToolSet,
} from "ai";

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
  | ((context: TContext) => string | PromiseLike<string>);

export type AgentModel =
  | LanguageModel
  | (() => LanguageModel | PromiseLike<LanguageModel>);

export type CreateAgentOptions<TContext extends AgentContext> = {
  approvalSecret?: string | Uint8Array;
  id?: string;
  instructions: AgentInstructions<TContext>;
  maxSteps?: number;
  model: AgentModel;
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

  async prepare(context: TContext): Promise<PreparedAgent<TContext>> {
    const model =
      typeof this.options.model === "function"
        ? await this.options.model()
        : this.options.model;
    const instructions =
      typeof this.options.instructions === "function"
        ? await this.options.instructions(context)
        : this.options.instructions;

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
