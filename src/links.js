import { randomUUID } from "node:crypto";

const LIMITS = {
  url: 4_096,
  title: 500,
  description: 2_000,
  image: 4_096,
  siteName: 200,
  favicon: 4_096,
};

function validHttpUrl(value, maxLength = LIMITS.url) {
  if (typeof value !== "string" || value.length > maxLength) return null;
  try {
    const url = new URL(value.trim());
    return /^https?:$/.test(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function text(value, maxLength, fallback = "") {
  return typeof value === "string"
    ? value.trim().slice(0, maxLength)
    : fallback;
}

function normalizeLink(
  body,
  { preserveTimestamp = false, preserveId = false } = {},
) {
  const url = validHttpUrl(body.url);
  if (!url) return null;

  const addedAt =
    preserveTimestamp &&
    Number.isFinite(body.addedAt) &&
    body.addedAt > 0 &&
    body.addedAt <= Date.now()
      ? body.addedAt
      : Date.now();

  return {
    id:
      preserveId &&
      typeof body.id === "string" &&
      body.id.length > 0 &&
      body.id.length <= 200
        ? body.id
        : randomUUID(),
    url,
    title: text(body.title, LIMITS.title, url) || url,
    description: text(body.description, LIMITS.description),
    image: validHttpUrl(body.image, LIMITS.image) || "",
    siteName: text(body.siteName, LIMITS.siteName),
    favicon: validHttpUrl(body.favicon, LIMITS.favicon) || "",
    addedAt,
  };
}

export function createLink(body = {}) {
  return normalizeLink(body);
}

export function normalizeStoredLink(body = {}) {
  return normalizeLink(body, {
    preserveTimestamp: true,
    preserveId: true,
  });
}
