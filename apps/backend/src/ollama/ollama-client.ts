import { z } from "zod";
import { UpstreamTimeoutError, UpstreamUnavailableError } from "../errors.js";
import type { EmbeddingGateway } from "../embedding/embedding-gateway.js";
import type {
  ChatMessage,
  GenerationGateway,
  GenerationResult,
} from "../generation/generation-gateway.js";
import type { DependencyProbe } from "../health/dependency-probe.js";

export type OllamaClientOptions = {
  baseUrl: string;
  embeddingModel: string;
  generationModel: string;
  embedTimeoutMs: number;
  generateTimeoutMs: number;
  pingTimeoutMs: number;
  fetch?: typeof fetch;
};

type CallOptions = { signal?: AbortSignal };

const embedResponseSchema = z.object({
  embeddings: z.array(z.array(z.number())),
});

const chatResponseSchema = z.object({
  message: z.object({ content: z.string() }),
});

export class OllamaClient implements EmbeddingGateway, GenerationGateway, DependencyProbe {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: OllamaClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.fetchFn = options.fetch ?? fetch;
  }

  async embed(inputs: string[], callOptions?: CallOptions): Promise<number[][]> {
    if (inputs.length === 0) {
      return [];
    }
    const json = await this.request(
      "/api/embed",
      { method: "POST", body: { model: this.options.embeddingModel, input: inputs } },
      this.options.embedTimeoutMs,
      callOptions?.signal,
    );
    const { embeddings } = this.parse(embedResponseSchema, json, "/api/embed");
    if (embeddings.length !== inputs.length) {
      throw new UpstreamUnavailableError(
        "ollama",
        `Ollama returned ${embeddings.length} embeddings for ${inputs.length} inputs`,
      );
    }
    return embeddings;
  }

  async generate(
    messages: ChatMessage[],
    callOptions?: CallOptions,
  ): Promise<GenerationResult> {
    const json = await this.request(
      "/api/chat",
      {
        method: "POST",
        body: { model: this.options.generationModel, messages, stream: false },
      },
      this.options.generateTimeoutMs,
      callOptions?.signal,
    );
    const { message } = this.parse(chatResponseSchema, json, "/api/chat");
    return { content: message.content };
  }

  async ping(callOptions?: CallOptions): Promise<void> {
    await this.request(
      "/api/tags",
      { method: "GET" },
      this.options.pingTimeoutMs,
      callOptions?.signal,
    );
  }

  private async request(
    path: string,
    init: { method: "GET" | "POST"; body?: unknown },
    timeoutMs: number,
    callerSignal?: AbortSignal,
  ): Promise<unknown> {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = callerSignal
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : timeoutSignal;

    try {
      const response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: init.method,
        headers: init.body === undefined ? undefined : { "content-type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal,
      });
      if (!response.ok) {
        throw new UpstreamUnavailableError(
          "ollama",
          `Ollama returned HTTP ${response.status} for ${path}`,
        );
      }
      return await response.json();
    } catch (error) {
      if (error instanceof UpstreamUnavailableError) {
        throw error;
      }
      // 呼び出し側の取消は変換せずそのまま伝える
      if (callerSignal?.aborted) {
        throw error;
      }
      if (timeoutSignal.aborted) {
        throw new UpstreamTimeoutError(
          "ollama",
          `Ollama request to ${path} timed out after ${timeoutMs}ms`,
          { cause: error },
        );
      }
      throw new UpstreamUnavailableError("ollama", `Ollama request to ${path} failed`, {
        cause: error,
      });
    }
  }

  private parse<T>(schema: z.ZodType<T>, json: unknown, path: string): T {
    const result = schema.safeParse(json);
    if (!result.success) {
      throw new UpstreamUnavailableError(
        "ollama",
        `Unexpected response from Ollama for ${path}`,
        { cause: result.error },
      );
    }
    return result.data;
  }
}
