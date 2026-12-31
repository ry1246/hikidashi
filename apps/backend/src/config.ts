import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DATABASE_URL: z.url(),
  QDRANT_URL: z.url(),
  QDRANT_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  OLLAMA_URL: z.url(),
  OLLAMA_EMBED_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  OLLAMA_GENERATE_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  OLLAMA_PING_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  HEALTH_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),

  EMBEDDING_MODEL: z.string().min(1),
  EMBEDDING_DIMENSION: z.coerce.number().int().positive(),
  GENERATION_MODEL: z.string().min(1),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => ` - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return result.data;
}
