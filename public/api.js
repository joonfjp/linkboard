async function json(response, message) {
  if (!response.ok) throw new Error(message);
  return response.json();
}

export async function fetchConfig() {
  return json(await fetch("/api/config"), "Failed to load configuration");
}

export async function fetchLinks() {
  return json(await fetch("/api/links"), "Failed to load links");
}

export async function deleteLink(id) {
  const response = await fetch(`/api/links/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error("Failed to delete link");
}

export async function fetchLinkMetadata(url) {
  return json(
    await fetch(`/api/metadata?url=${encodeURIComponent(url)}`),
    "Failed to load preview",
  );
}

export async function createLink(item) {
  const response = await fetch("/api/links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(item),
  });
  if (!response.ok && response.status !== 409) {
    throw new Error("Failed to save link");
  }
  return { item: await response.json(), created: response.status === 201 };
}
