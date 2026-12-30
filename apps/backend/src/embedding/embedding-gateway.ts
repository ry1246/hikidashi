export interface EmbeddingGateway {
  // inputs と同じ順序・同じ個数のベクトルを返す
  embed(inputs: string[], options?: { signal?: AbortSignal }): Promise<number[][]>;
}
