import { serve } from "@hono/node-server";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { QdrantChunkRepository } from "./chunks/qdrant-chunk-repository.js";

const config = loadConfig();

const chunks = new QdrantChunkRepository(
  new QdrantClient({ url: config.QDRANT_URL, timeout: config.QDRANT_TIMEOUT_MS }),
);
await chunks.ensureCollection({ dimension: config.EMBEDDING_DIMENSION });

const app = createApp();

serve({ fetch: app.fetch, port: config.PORT, hostname: config.HOST }, (info) => {
  console.log(`listening on http://${info.address}:${info.port}`);
});
