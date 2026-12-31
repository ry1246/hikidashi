import { describe, expect, it } from "vitest";
import { UpstreamUnavailableError } from "../errors.js";
import type { DependencyProbe } from "./dependency-probe.js";
import { HealthService } from "./health-service.js";

const healthyProbe: DependencyProbe = { ping: async () => {} };
const failingProbe: DependencyProbe = {
  ping: async () => {
    throw new UpstreamUnavailableError("qdrant", "down");
  },
};

const hangingProbe: DependencyProbe = { ping: () => new Promise(() => {}) };

function createService(overrides: Partial<Record<"postgresql" | "qdrant" | "ollama", DependencyProbe>> = {}) {
  return new HealthService({
    probes: {
      postgresql: healthyProbe,
      qdrant: healthyProbe,
      ollama: healthyProbe,
      ...overrides,
    },
    timeoutMs: 20,
  });
}

describe("HealthService", () => {
  it("reports healthy when every probe succeeds", async () => {
    const report = await createService().check();

    expect(report).toEqual({
      status: "healthy",
      components: {
        postgresql: { status: "healthy" },
        qdrant: { status: "healthy" },
        ollama: { status: "healthy" },
      },
    });
  });

  it("marks only the failing component as unhealthy", async () => {
    const report = await createService({ qdrant: failingProbe }).check();

    expect(report.status).toBe("unhealthy");
    expect(report.components.qdrant.status).toBe("unhealthy");
    expect(report.components.postgresql.status).toBe("healthy");
    expect(report.components.ollama.status).toBe("healthy");
  });

  it("marks a probe that never answers as unhealthy after the timeout", async () => {
    const report = await createService({ ollama: hangingProbe }).check();

    expect(report.status).toBe("unhealthy");
    expect(report.components.ollama.status).toBe("unhealthy");
  });
});
