import { Hono } from "hono";
import { healthRoutes, type HealthChecker } from "./health/health-handler.js";

export type AppDependencies = {
  health: HealthChecker;
};

export function createApp(deps: AppDependencies) {
  const app = new Hono();

  app.get("/api/v1/ping", (c) => c.json({ message: "pong" }));
  app.route("/api/v1", healthRoutes(deps.health));

  return app;
}
