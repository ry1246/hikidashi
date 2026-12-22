import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("GET /api/v1/ping", () => {
  it("returns pong", async () => {
    const app = createApp();
    const res = await app.request("/api/v1/ping");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: "pong" });
  });
});
