import { describe, expect, it, vi } from "vitest";
import { UpstreamUnavailableError } from "../errors.js";
import { PostgresProbe, type PostgresApi } from "./postgres-probe.js";

describe("PostgresProbe", () => {
  it("runs select 1", async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const probe = new PostgresProbe({ query } as unknown as PostgresApi);

    await expect(probe.ping()).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledWith("select 1");
  });

  it("maps a failure to UpstreamUnavailableError", async () => {
    const query = vi.fn(async () => {
      throw new Error("connection refused");
    });
    const probe = new PostgresProbe({ query } as unknown as PostgresApi);

    await expect(probe.ping()).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });
});
