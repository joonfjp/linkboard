import assert from "node:assert/strict";
import test from "node:test";
import { rateLimit } from "../src/rate-limit.js";

function responseRecorder() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("rate limit blocks excess requests and resets after its window", () => {
  let currentTime = 1_000;
  const middleware = rateLimit({
    limit: 2,
    windowMs: 5_000,
    now: () => currentTime,
  });
  const request = { ip: "203.0.113.1" };
  let accepted = 0;

  middleware(request, responseRecorder(), () => {
    accepted += 1;
  });
  middleware(request, responseRecorder(), () => {
    accepted += 1;
  });
  const blocked = responseRecorder();
  middleware(request, blocked, () => {
    accepted += 1;
  });

  assert.equal(accepted, 2);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.headers["Retry-After"], "5");
  assert.deepEqual(blocked.body, { error: "Too many metadata requests" });

  currentTime += 5_000;
  middleware(request, responseRecorder(), () => {
    accepted += 1;
  });
  assert.equal(accepted, 3);
});
