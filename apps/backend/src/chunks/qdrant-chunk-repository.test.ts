import { describe, expect, it, vi } from "vitest";
import { CollectionMismatchError, VectorStoreUnavailableError } from "./chunk-repository.js";
import { COLLECTION_NAME, QdrantChunkRepository } from "./qdrant-chunk-repository.js";

function createFakeClient(overrides: Record<string, unknown> = {}) {
  return {
    collectionExists: vi.fn().mockResolvedValue({ exists: false }),
    createCollection: vi.fn().mockResolvedValue(true),
    createPayloadIndex: vi.fn().mockResolvedValue({}),
    getCollection: vi.fn(),
    ...overrides,
  };
}

function collectionInfo(size: number, distance: string) {
  return { config: { params: { vectors: { size, distance } } } };
}

function repo(client: ReturnType<typeof createFakeClient>) {
  return new QdrantChunkRepository(client as never);
}

describe("QdrantChunkRepository.ensureCollection", () => {
  it("creates the collection and payload indexes when missing", async () => {
    const client = createFakeClient();
    await repo(client).ensureCollection({ dimension: 1024 });

    expect(client.createCollection).toHaveBeenCalledWith(COLLECTION_NAME, {
      vectors: { size: 1024, distance: "Cosine" },
    });
    expect(client.createPayloadIndex).toHaveBeenCalledTimes(5);
  });

  it("keeps the collection but still ensures payload indexes when it matches", async () => {
    const client = createFakeClient({
      collectionExists: vi.fn().mockResolvedValue({ exists: true }),
      getCollection: vi.fn().mockResolvedValue(collectionInfo(1024, "Cosine")),
    });
    await repo(client).ensureCollection({ dimension: 1024 });

    expect(client.createCollection).not.toHaveBeenCalled();
    expect(client.createPayloadIndex).toHaveBeenCalledTimes(5);
  });

  it("creates missing payload indexes on the next call after a partial failure", async () => {
    const createPayloadIndex = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValue({});
    const first = createFakeClient({ createPayloadIndex });
    await expect(repo(first).ensureCollection({ dimension: 1024 })).rejects.toThrow(
      VectorStoreUnavailableError,
    );

    // 2回目: Collection は既に存在する
    const second = createFakeClient({
      collectionExists: vi.fn().mockResolvedValue({ exists: true }),
      getCollection: vi.fn().mockResolvedValue(collectionInfo(1024, "Cosine")),
      createPayloadIndex,
    });
    await repo(second).ensureCollection({ dimension: 1024 });

    expect(createPayloadIndex).toHaveBeenCalledTimes(2 + 5);
  });

  it("rejects a collection with a different dimension", async () => {
    const client = createFakeClient({
      collectionExists: vi.fn().mockResolvedValue({ exists: true }),
      getCollection: vi.fn().mockResolvedValue(collectionInfo(768, "Cosine")),
    });
    await expect(repo(client).ensureCollection({ dimension: 1024 })).rejects.toThrow(
      CollectionMismatchError,
    );
  });

  it("rejects a collection with a different distance", async () => {
    const client = createFakeClient({
      collectionExists: vi.fn().mockResolvedValue({ exists: true }),
      getCollection: vi.fn().mockResolvedValue(collectionInfo(1024, "Dot")),
    });
    await expect(repo(client).ensureCollection({ dimension: 1024 })).rejects.toThrow(
      CollectionMismatchError,
    );
  });

  it("wraps connection failures as VectorStoreUnavailableError", async () => {
    const client = createFakeClient({
      collectionExists: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
    });
    await expect(repo(client).ensureCollection({ dimension: 1024 })).rejects.toThrow(
      VectorStoreUnavailableError,
    );
  });
});
