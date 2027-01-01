import { Hono } from "hono";
import type { HealthReport } from "./health-service.js";

export type HealthChecker = {
  check(): Promise<HealthReport>;
};

type HealthResponse = {
  status: "healthy" | "unhealthy";
  components: {
    postgresql: { status: "healthy" | "unhealthy" };
    qdrant: { status: "healthy" | "unhealthy" };
    ollama: { status: "healthy" | "unhealthy" };
  };
};

function toResponse(report: HealthReport): HealthResponse {
  return {
    status: report.status,
    components: {
      postgresql: { status: report.components.postgresql.status },
      qdrant: { status: report.components.qdrant.status },
      ollama: { status: report.components.ollama.status },
    },
  };
}

export function healthRoutes(health: HealthChecker) {
  const routes = new Hono();

  routes.get("/health", async (c) => {
    const report = await health.check();
    return c.json(toResponse(report), report.status === "healthy" ? 200 : 503);
  });

  return routes;
}
