import { serve } from "@hono/node-server";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { QdrantChunkRepository } from "./chunks/qdrant-chunk-repository.js";
import { createDb } from "./db/client.js";
import { HealthService } from "./health/health-service.js";
import { PostgresProbe } from "./health/postgres-probe.js";
import { QdrantProbe } from "./health/qdrant-probe.js";
import { OllamaClient } from "./ollama/ollama-client.js";

const config = loadConfig();

const qdrant = new QdrantClient({
  url: config.QDRANT_URL,
  timeout: config.QDRANT_TIMEOUT_MS,
});

const chunks = new QdrantChunkRepository(qdrant);
await chunks.ensureCollection({ dimension: config.EMBEDDING_DIMENSION });

const { pool } = createDb(config.DATABASE_URL);

const ollama = new OllamaClient({
  baseUrl: config.OLLAMA_URL,
  embeddingModel: config.EMBEDDING_MODEL,
  generationModel: config.GENERATION_MODEL,
  embedTimeoutMs: config.OLLAMA_EMBED_TIMEOUT_MS,
  generateTimeoutMs: config.OLLAMA_GENERATE_TIMEOUT_MS,
  pingTimeoutMs: config.OLLAMA_PING_TIMEOUT_MS,
});

const health = new HealthService({
  probes: {
    postgresql: new PostgresProbe(pool),
    qdrant: new QdrantProbe(qdrant),
    ollama,
  },
  timeoutMs: config.HEALTH_TIMEOUT_MS,
});

const app = createApp({ health });

serve({ fetch: app.fetch, port: config.PORT, hostname: config.HOST }, (info) => {
  console.log(`listening on http://${info.address}:${info.port}`);
});
