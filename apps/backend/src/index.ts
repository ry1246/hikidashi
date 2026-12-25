import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const app = createApp();

const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`listening on http://${info.address}:${info.port}`);
});
