import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const app = createApp();

serve({ fetch: app.fetch, port: 3000, hostname: "127.0.0.1" }, (info) => {
  console.log(`listening on http://${info.address}:${info.port}`);
});
