export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type GenerationResult = {
  content: string;
};

export interface GenerationGateway {
  generate(
    messages: ChatMessage[],
    options?: { signal?: AbortSignal },
  ): Promise<GenerationResult>;
}
