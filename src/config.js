import { join } from "node:path";

function booleanValue(value, fallback, name) {
  if (value === undefined) return fallback;
  if (/^(true|1|yes|on)$/i.test(value)) return true;
  if (/^(false|0|no|off)$/i.test(value)) return false;
  throw new Error(`${name} must be true or false`);
}

function integerValue(value, fallback, name, min, max) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return number;
}

function stringValue(value, fallback, name) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${name} must be a non-empty string`);
  }
  return value.trim();
}

export function loadConfig({ rootDir, env = process.env } = {}) {
  const username = env.LINKBOARD_USERNAME || "";
  const password = env.LINKBOARD_PASSWORD || "";
  if (Boolean(username) !== Boolean(password)) {
    throw new Error(
      "LINKBOARD_USERNAME and LINKBOARD_PASSWORD must be configured together",
    );
  }

  return {
    host: stringValue(env.HOST, "127.0.0.1", "HOST"),
    port: integerValue(env.PORT, 3000, "PORT", 0, 65_535),
    dataDir: stringValue(env.DATA_DIR, join(rootDir, "data"), "DATA_DIR"),
    showImages: booleanValue(env.SHOW_IMAGES, false, "SHOW_IMAGES"),
    metadataTimeoutMs: integerValue(
      env.METADATA_TIMEOUT_MS,
      8_000,
      "METADATA_TIMEOUT_MS",
      500,
      30_000,
    ),
    metadataMaxBytes: integerValue(
      env.METADATA_MAX_BYTES,
      2_000_000,
      "METADATA_MAX_BYTES",
      10_000,
      2_000_000,
    ),
    username,
    password,
    env: env.NODE_ENV || "development",
  };
}
