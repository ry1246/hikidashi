import type { QdrantClient } from "@qdrant/js-client-rest";
import {
  CollectionMismatchError,
  VectorStoreUnavailableError,
  type ChunkRepository,
  type CollectionSpec,
} from "./chunk-repository.js";

export const COLLECTION_NAME = "knowledge_chunks";

const PAYLOAD_INDEXES = [
  { field: "collection", schema: "keyword" },
  { field: "language", schema: "keyword" },
  { field: "problem_id", schema: "keyword" },
  { field: "document_id", schema: "keyword" },
  { field: "chunk_index", schema: "integer" },
] as const;

export type QdrantApi = Pick<
  QdrantClient,
  "collectionExists" | "createCollection" | "createPayloadIndex" | "getCollection"
>;

export class QdrantChunkRepository implements ChunkRepository {
  constructor(private readonly client: QdrantApi) {}

  async ensureCollection(spec: CollectionSpec): Promise<void> {
    try {
      const { exists } = await this.client.collectionExists(COLLECTION_NAME);
      if (!exists) {
        await this.client.createCollection(COLLECTION_NAME, {
          vectors: { size: spec.dimension, distance: "Cosine" },
        });
      } else {
        await this.verifyCollection(spec);
      }
      // 作成途中で失敗しても次回起動で補えるよう、毎回実行する(既存 index でも成功する)
      for (const { field, schema } of PAYLOAD_INDEXES) {
        await this.client.createPayloadIndex(COLLECTION_NAME, {
          field_name: field,
          field_schema: schema,
        });
      }
    } catch (error) {
      if (error instanceof CollectionMismatchError) throw error;
      throw new VectorStoreUnavailableError("Qdrant request failed", {
        cause: error,
      });
    }
  }

  private async verifyCollection(spec: CollectionSpec): Promise<void> {
    const info = await this.client.getCollection(COLLECTION_NAME);
    const vectors = info.config.params.vectors;
    // 名前付きベクトルではなく、単一ベクトルの設定だけを想定する
    if (!vectors || !("size" in vectors)) {
      throw new CollectionMismatchError(
        `${COLLECTION_NAME}: unexpected vector configuration`,
      );
    }
    if (vectors.size !== spec.dimension) {
      throw new CollectionMismatchError(
        `${COLLECTION_NAME}: dimension is ${vectors.size}, expected ${spec.dimension}. ` +
          "Recreate the collection and re-ingest all documents.",
      );
    }
    if (vectors.distance !== "Cosine") {
      throw new CollectionMismatchError(
        `${COLLECTION_NAME}: distance is ${vectors.distance}, expected Cosine`,
      );
    }
  }
}
