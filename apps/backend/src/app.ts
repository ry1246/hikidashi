import { Hono } from "hono";

export function createApp() {
  const app = new Hono();

  app.get("/api/v1/ping", (c) => c.json({ message: "pong" }));

  return app;
}
