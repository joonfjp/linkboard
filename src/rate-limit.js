export function rateLimit({
  windowMs = 60_000,
  limit = 30,
  now = Date.now,
} = {}) {
  const clients = new Map();
  return (request, response, next) => {
    const key = request.ip;
    const current = now();
    const record = clients.get(key);
    if (!record || record.resetAt <= current) {
      if (clients.size >= 10_000) {
        for (const [client, entry] of clients) {
          if (entry.resetAt <= current) clients.delete(client);
        }
        if (clients.size >= 10_000) clients.delete(clients.keys().next().value);
      }
      clients.set(key, { count: 1, resetAt: current + windowMs });
      next();
      return;
    }
    record.count += 1;
    if (record.count > limit) {
      response.set(
        "Retry-After",
        String(Math.ceil((record.resetAt - current) / 1000)),
      );
      response.status(429).json({ error: "Too many metadata requests" });
      return;
    }
    next();
  };
}
