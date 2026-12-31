import { describe, expect, it, vi } from "vitest";
import { UpstreamUnavailableError } from "../errors.js";
import { QdrantProbe, type QdrantProbeApi } from "./qdrant-probe.js";


describe("QdrantProbe", () => {
  it("calls getCollections", async () => {
    const getCollections = vi.fn(async () => ({ collections: [] }));
    const probe = new QdrantProbe({ getCollections } as unknown as QdrantProbeApi);

    await expect(probe.ping()).resolves.toBeUndefined();
    expect(getCollections).toHaveBeenCalledOnce();
  });

  it("maps a failure to UpstreamUnavailableError", async () => {
    const getCollections = vi.fn(async () => {
      throw new Error("connection refused");
    });
    const probe = new QdrantProbe({ getCollections } as unknown as QdrantProbeApi);

    await expect(probe.ping()).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });
});
