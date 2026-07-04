import express from "express";
import { basicAuth } from "./auth.js";
import { createLink } from "./links.js";
import { fetchMetadata } from "./metadata.js";
import {
  errorHandler,
  rejectCrossSiteApi,
  securityHeaders,
} from "./middleware.js";
import { rateLimit } from "./rate-limit.js";

export function createApp({
  config,
  store,
  publicDir,
  metadataFetcher = fetchMetadata,
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders, rejectCrossSiteApi);
  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });
  app.use(basicAuth(config.username, config.password));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/config", (_request, response) => {
    response.json({ showImages: config.showImages });
  });
  app.get("/api/links", (_request, response) => {
    response.json(store.all());
  });
  app.post("/api/links", async (request, response, next) => {
    try {
      const link = createLink(request.body);
      if (!link) {
        response.status(400).json({ error: "A valid HTTP(S) URL is required" });
        return;
      }
      const result = await store.add(link);
      response.status(result.created ? 201 : 409).json(result.link);
    } catch (error) {
      next(error);
    }
  });
  app.delete("/api/links/:id", async (request, response, next) => {
    try {
      if (!(await store.remove(request.params.id))) {
        response.status(404).json({ error: "Link not found" });
        return;
      }
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  app.get(
    "/api/metadata",
    rateLimit({ limit: 30 }),
    async (request, response) => {
      const target = request.query.url;
      try {
        if (typeof target !== "string" || target.length > 4_096) {
          throw new Error("Invalid URL");
        }
        response.json(
          await metadataFetcher(target, {
            showImages: config.showImages,
            timeoutMs: config.metadataTimeoutMs,
            maxBytes: config.metadataMaxBytes,
          }),
        );
      } catch {
        response.status(422).json({ error: "Metadata could not be fetched" });
      }
    },
  );
  app.use(
    express.static(publicDir, {
      etag: true,
      maxAge: config.env === "production" ? "1h" : 0,
    }),
  );
  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
