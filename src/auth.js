import { timingSafeEqual } from "node:crypto";

function equal(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function basicAuth(username, password) {
  if (!username && !password) return (_request, _response, next) => next();
  if (!username || !password) {
    throw new Error(
      "LINKBOARD_USERNAME and LINKBOARD_PASSWORD must be configured together",
    );
  }
  return (request, response, next) => {
    const [scheme, encoded = ""] = (request.headers.authorization || "").split(
      " ",
      2,
    );
    let suppliedUsername = "";
    let suppliedPassword = "";
    if (scheme.toLowerCase() === "basic") {
      [suppliedUsername, suppliedPassword] = Buffer.from(encoded, "base64")
        .toString("utf8")
        .split(/:(.*)/s, 2);
      suppliedUsername ||= "";
      suppliedPassword ||= "";
    }
    if (
      equal(username, suppliedUsername) &&
      equal(password, suppliedPassword)
    ) {
      next();
      return;
    }
    response.set("WWW-Authenticate", 'Basic realm="LinkBoard"');
    response.status(401).send("Authentication required");
  };
}
