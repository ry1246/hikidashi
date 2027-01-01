import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { HealthReport } from "./health-service.js";

function appWith(report: HealthReport) {
  return createApp({ health: { check: async () => report } });
}

describe("GET /api/v1/health", () => {
  it("returns 200 when everything is healthy", async () => {
    const app = appWith({
      status: "healthy",
      components: {
        postgresql: { status: "healthy" },
        qdrant: { status: "healthy" },
        ollama: { status: "healthy" },
      },
    });

    const res = await app.request("/api/v1/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "healthy",
      components: {
        postgresql: { status: "healthy" },
        qdrant: { status: "healthy" },
        ollama: { status: "healthy" },
      },
    });
  });

  it("returns 503 when a component is unhealthy", async () => {
    const app = appWith({
      status: "unhealthy",
      components: {
        postgresql: { status: "healthy" },
        qdrant: { status: "healthy" },
        ollama: { status: "unhealthy" },
      },
    });

    const res = await app.request("/api/v1/health");

    expect(res.status).toBe(503);
    const body = (await res.json()) as { status: string; components: { ollama: { status: string } } };
    expect(body.status).toBe("unhealthy");
    expect(body.components.ollama.status).toBe("unhealthy");
  });
});
