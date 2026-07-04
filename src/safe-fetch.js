import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import ipaddr from "ipaddr.js";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export function isPublicAddress(address) {
  if (!ipaddr.isValid(address)) return false;
  let parsed = ipaddr.parse(address);
  if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) {
    parsed = parsed.toIPv4Address();
  }
  return parsed.range() === "unicast";
}

async function publicLookup(hostname, options, callback) {
  try {
    const results = await dnsLookup(hostname, { all: true, verbatim: true });
    const publicResults = results.filter(({ address }) =>
      isPublicAddress(address),
    );
    if (publicResults.length === 0) {
      callback(new Error("Destination resolves to a non-public address"));
      return;
    }
    if (options?.all) {
      callback(null, publicResults);
      return;
    }
    const [result] = publicResults;
    callback(null, result.address, result.family);
  } catch (error) {
    callback(error);
  }
}

export function requestTextOnce(
  url,
  { timeoutMs, maxBytes, headers, lookup = publicLookup },
) {
  return new Promise((resolve, reject) => {
    if (ipaddr.isValid(url.hostname) && !isPublicAddress(url.hostname)) {
      reject(new Error("Destination address is not public"));
      return;
    }

    const transport = url.protocol === "https:" ? https : http;
    const request = transport.get(
      url,
      {
        headers,
        lookup,
        signal: AbortSignal.timeout(timeoutMs),
      },
      (response) => {
        const chunks = [];
        let bytes = 0;
        response.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            response.destroy(new Error(`Response exceeds ${maxBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode || 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
        response.on("error", reject);
      },
    );
    request.on("error", reject);
  });
}

export async function safeFetchText(
  target,
  {
    timeoutMs = 8_000,
    maxBytes = 2_000_000,
    maxRedirects = 5,
    headers = {},
    request = requestTextOnce,
  } = {},
) {
  let url = new URL(target);
  const deadline = Date.now() + timeoutMs;
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Error("Only HTTP and HTTPS URLs are supported");
  }

  for (let redirects = 0; ; redirects += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) throw new Error("Request timed out");
    const response = await request(url, {
      timeoutMs: remainingMs,
      maxBytes,
      headers: {
        Accept: "text/html,application/json;q=0.9,*/*;q=0.1",
        "Accept-Encoding": "identity",
        ...headers,
      },
    });
    if (REDIRECT_STATUSES.has(response.status) && response.headers.location) {
      if (redirects >= maxRedirects) throw new Error("Too many redirects");
      url = new URL(response.headers.location, url);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
        throw new Error("Redirect uses an unsupported protocol");
      }
      continue;
    }
    return { ...response, url: url.href };
  }
}
