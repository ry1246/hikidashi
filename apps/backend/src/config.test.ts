import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  QDRANT_URL: "http://localhost:6333",
  OLLAMA_URL: "http://localhost:11434",
  EMBEDDING_MODEL: "sample-embed",
  EMBEDDING_DIMENSION: "768",
  GENERATION_MODEL: "sample-gen"
};

describe("loadConfig", () => {
  it("applies defaults and coerces numbers", () => {
    const config = loadConfig(valid);
    expect(config.PORT).toBe(3000);
    expect(config.EMBEDDING_DIMENSION).toBe(768);
  });

  it("throws and names the missing variable", () => {
    const { DATABASE_URL: _omit, ...rest } = valid;
    expect(() => loadConfig(rest)).toThrow(/DATABASE_URL/);
  });

  it("defaults QDRANT_TIMEOUT_MS to 5000", () => {
    expect(loadConfig(valid).QDRANT_TIMEOUT_MS).toBe(5000);
  });
});
