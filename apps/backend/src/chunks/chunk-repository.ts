export type CollectionSpec = {
  dimension: number;
};

export interface ChunkRepository {
  ensureCollection(spec: CollectionSpec): Promise<void>;
}

export class VectorStoreUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "VectorStoreUnavailableError";
  }
}

export class CollectionMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CollectionMismatchError";
  }
}
