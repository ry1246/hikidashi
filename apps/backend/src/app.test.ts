import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

const healthyChecker = {
  check: async () => ({
    status: "healthy" as const,
    components: {
      postgresql: { status: "healthy" as const },
      qdrant: { status: "healthy" as const },
      ollama: { status: "healthy" as const },
    },
  }),
};

describe("GET /api/v1/ping", () => {
  it("returns pong", async () => {
    const app = createApp({ health: healthyChecker });
    const res = await app.request("/api/v1/ping");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: "pong" });
  });
});
