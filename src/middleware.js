export function securityHeaders(request, response, next) {
  response.set({
    "Content-Security-Policy":
      "default-src 'self'; base-uri 'none'; connect-src 'self'; frame-ancestors 'none'; img-src 'self' data: https: http:; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
  next();
}

export function rejectCrossSiteApi(request, response, next) {
  if (
    request.path.startsWith("/api/") &&
    request.get("Sec-Fetch-Site") === "cross-site"
  ) {
    response.status(403).json({ error: "Cross-site requests are not allowed" });
    return;
  }
  next();
}

export function errorHandler(error, _request, response, _next) {
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
}
