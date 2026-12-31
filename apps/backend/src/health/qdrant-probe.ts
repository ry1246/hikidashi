import type { QdrantClient } from "@qdrant/js-client-rest";
import { UpstreamUnavailableError } from "../errors.js";
import type { DependencyProbe } from "./dependency-probe.js";

export type QdrantProbeApi = Pick<QdrantClient, "getCollections">;

export class QdrantProbe implements DependencyProbe {
  constructor(private readonly client: QdrantProbeApi) {}

  async ping(): Promise<void> {
    try {
      await this.client.getCollections();
    } catch (error) {
      throw new UpstreamUnavailableError("qdrant", "Qdrant request failed", {
        cause: error,
      });
    }
  }
}
