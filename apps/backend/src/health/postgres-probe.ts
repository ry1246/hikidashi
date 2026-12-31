import type { Pool } from "pg";
import { UpstreamUnavailableError } from "../errors.js";
import type { DependencyProbe } from "./dependency-probe.js"

export type PostgresApi = Pick<Pool, "query">;

export class PostgresProbe implements DependencyProbe {
  constructor(private readonly pool: PostgresApi) {}

  async ping(): Promise<void> {
    try {
      await this.pool.query("select 1");
    } catch (error) {
      throw new UpstreamUnavailableError("postgres", "PostgreSQL request failed", {
        cause: error,
      });
    }
  }
}
