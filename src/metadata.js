import { DomUtils, parseDocument } from "htmlparser2";
import { safeFetchText } from "./safe-fetch.js";

const USER_AGENT =
  "LinkBoard/1.0 (+https://github.com/joonfjp/linkboard) Mozilla/5.0";

function documentFields(html) {
  const fields = new Map();
  let title = null;
  let favicon = null;

  function visit(node) {
    if (node.type === "tag") {
      const attributes = node.attribs || {};
      if (node.name === "meta" && attributes.content) {
        for (const attribute of ["property", "name"]) {
          if (attributes[attribute]) {
            const key = `${attribute}:${attributes[attribute].toLowerCase()}`;
            if (!fields.has(key)) fields.set(key, attributes.content.trim());
          }
        }
      }
      if (node.name === "title") title ||= DomUtils.textContent(node).trim();
      if (
        node.name === "link" &&
        attributes.href &&
        attributes.rel?.toLowerCase().split(/\s+/).includes("icon")
      ) {
        favicon ||= attributes.href;
      }
    }
    for (const child of node.children || []) visit(child);
  }

  visit(parseDocument(html));
  return { fields, favicon, title };
}

export function metaContent(html, key, attribute = "property") {
  return (
    documentFields(html).fields.get(`${attribute}:${key.toLowerCase()}`) || null
  );
}

function absoluteUrl(value, base) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function youtubeId(target) {
  const url = new URL(target);
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") return url.pathname.slice(1) || null;
  if (host === "youtube.com" || host.endsWith(".youtube.com")) {
    if (url.pathname === "/watch") return url.searchParams.get("v");
    return url.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/)?.[1] || null;
  }
  return null;
}

export function parseMetadata(html, finalUrl, fallbackHostname) {
  const { fields, favicon, title } = documentFields(html);
  const field = (key, attribute = "property") =>
    fields.get(`${attribute}:${key}`) || null;

  return {
    title:
      field("og:title") ||
      field("twitter:title", "name") ||
      title ||
      fallbackHostname,
    description:
      field("og:description") ||
      field("twitter:description", "name") ||
      field("description", "name"),
    image: absoluteUrl(
      field("og:image") ||
        field("twitter:image", "name") ||
        field("twitter:image:src", "name"),
      finalUrl,
    ),
    siteName: field("og:site_name") || fallbackHostname,
    favicon: absoluteUrl(favicon || "/favicon.ico", finalUrl),
  };
}

export async function fetchMetadata(
  target,
  {
    showImages = true,
    timeoutMs = 8_000,
    maxBytes = 2_000_000,
    fetchText = safeFetchText,
  } = {},
) {
  const parsed = new URL(target);
  if (
    !/^https?:$/.test(parsed.protocol) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error("Invalid URL");
  }

  let metadata;
  if (youtubeId(target)) {
    try {
      const response = await fetchText(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(target)}&format=json`,
        {
          timeoutMs,
          maxBytes: 100_000,
          headers: { "User-Agent": USER_AGENT },
        },
      );
      if (response.status >= 200 && response.status < 300) {
        const data = JSON.parse(response.body);
        metadata = {
          title: data.title || target,
          description: data.author_name ? `by ${data.author_name}` : null,
          image: data.thumbnail_url || null,
          siteName: "YouTube",
          favicon: "https://www.youtube.com/favicon.ico",
        };
      }
    } catch {
      // Fall through to the generic metadata fetch.
    }
  }

  if (!metadata) {
    const response = await fetchText(target, {
      timeoutMs,
      maxBytes,
      headers: { "User-Agent": USER_AGENT },
    });
    const contentType = String(response.headers["content-type"] || "");
    if (
      response.status < 200 ||
      response.status >= 300 ||
      !contentType.toLowerCase().includes("text/html")
    ) {
      metadata = {
        title: parsed.hostname,
        description: null,
        image: null,
        siteName: parsed.hostname,
        favicon: absoluteUrl("/favicon.ico", response.url),
      };
    } else {
      metadata = parseMetadata(response.body, response.url, parsed.hostname);
    }
  }

  return {
    url: target,
    ...metadata,
    image: showImages ? metadata.image : null,
    favicon: showImages ? metadata.favicon : null,
  };
}
