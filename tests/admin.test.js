import test from "node:test";
import assert from "node:assert/strict";
import {
  admin,
  pass,
  matches,
} from "../supabase/functions/dinner-admin/handler.js";
import { excel } from "../src/export.js";
import { unzipSync, strFromU8 } from "fflate";
const id = crypto.randomUUID(),
  request = crypto.randomUUID();
const secret = "S".repeat(48);
const env = (k) =>
  k === "DINNER_PASS_SECRET"
    ? secret
    : k === "SUPABASE_URL"
      ? "https://example.org"
      : k === "DINNER_ADMIN_ORIGIN"
        ? undefined
        : "configured";
const r = {
  email: "staff@example.org",
  category: "Staff",
  mobile: "+919876543210",
  status: "approved",
  meal: "Veg",
};
test("resend requires matching mobile, category and email", () => {
  assert(!matches({ ...r, email: "other@example.org" }, r));
  assert(!matches({ ...r, mobile: "+919876543211" }, r));
  assert(!matches({ ...r, category: "UG" }, r));
  assert(matches(r, r));
});
test("spreadsheet preserves untrusted strings as text", () => {
  const xml = strFromU8(
    unzipSync(excel([{ student: "=A1&<", reference: "000123" }]))[
      "xl/worksheets/sheet1.xml"
    ],
  );
  assert(
    xml.includes("=A1&amp;&lt;") &&
      xml.includes("000123") &&
      !xml.includes("<f>"),
  );
});
test("review and delivery guards", async () => {
  let limited = true;
  let role = "scanner",
    used = false,
    history = [],
    sent = [],
    reviews = 0;
  const ticket = await pass(secret, id);
  assert.deepEqual(await pass(secret, id), ticket);
  assert.notEqual((await pass(secret, request)).token, ticket.token);
  const mock = async (url, options) => {
    const path = new URL(url).pathname.split("/").pop();
    const data = JSON.parse(options.body || "{}");
    switch (path) {
      case "user":
        return Response.json({ id });
      case "dinner_operators":
        return Response.json([{ role, active: true }]);
      case "dinner_registrations":
        return Response.json([r]);
      case "dinner_resend_requests":
        return Response.json([r]);
      case "dinner_mail_log":
        return Response.json(history);
      case "dinner_passes":
        return Response.json([{ token_hash: ticket.hash, used_at: used }]);
      case "emails":
        if (limited)
          return Response.json(
            { name: "daily_quota_exceeded" },
            { status: 429 },
          );
        sent.push(data);
        return Response.json({ id: "abc" });
      case "dinner_review":
        reviews++;
        return Response.json(true);
      case "dinner_admin_action":
        history.push({ request_id: data.p_request });
        return Response.json(true);
      default:
        throw Error(path);
    }
  };
  const qr = () => ({
    addData(t) {
      assert.equal(t, ticket.token);
    },
    make() {},
    createDataURL() {
      return "data:image/gif;base64,abc";
    },
  });
  const handler = admin(env, qr, mock);
  const run = async (action, args = {}) =>
    (
      await handler(
        new Request("https://example.org", {
          method: "POST",
          headers: { authorization: "Bearer test" },
          body: JSON.stringify({ action, id, ...args }),
        }),
      )
    ).status;
  assert.equal(await run("list"), 403);
  role = "admin";
  r.status = "pending";
  assert.equal(await run("send"), 409);
  assert.equal(await run("approve"), 409);
  assert.equal(await run("approve", { verified: true }), 200);
  assert.equal(reviews, 1);
  assert.equal(await run("collect", { verified: true, collected: 80 }), 409);
  r.pay_at_dinner = true;
  r.amount_inr = 80;
  assert.equal(await run("approve", { verified: true }), 409);
  assert.equal(await run("collect", { verified: true, collected: 50 }), 409);
  assert.equal(await run("collect", { collected: 80 }), 409);
  assert.equal(await run("collect", { verified: true, collected: 80 }), 200);
  assert.equal(reviews, 2);
  assert.equal(sent.length, 0);
  r.status = "approved";
  assert.equal(await run("send"), 429);
  assert.equal(history.length, 0);
  limited = false;
  assert.equal(await run("send", { email: "override@example.org" }), 200);
  assert.equal(await run("send"), 409);
  used = true;
  assert.equal(await run("resend", { request }), 409);
  used = false;
  assert.equal(await run("resend", { request }), 200);
  assert.equal(await run("resend", { request }), 409);
  assert.deepEqual(sent[0].to, [r.email]);
  assert.equal(sent[0].reply_to, "saumessmanagement@gmail.com");
  assert.deepEqual(sent[0], sent[1]);
});
test("CORS allows only the admin site and exact HTTPS preview without granting access", async () => {
  const handle = admin(env, null, async () => {
    throw Error("unexpected request");
  });
  for (const origin of [
    "https://admin.saumess.in",
    "https://feature-dinner-admin-2026.admin-9aj.pages.dev",
    "http://feature-dinner-admin-2026.admin-9aj.pages.dev",
    "https://other.admin-9aj.pages.dev",
    "https://feature-dinner-admin-2026.admin-9aj.pages.dev.example.org",
  ]) {
    const allowed = [
      "https://admin.saumess.in",
      "https://feature-dinner-admin-2026.admin-9aj.pages.dev",
    ].includes(origin);
    const pre = await handle(
      new Request("https://example.org", {
        method: "OPTIONS",
        headers: { origin },
      }),
    );
    assert.equal(pre.status, allowed ? 204 : 403);
    assert.equal(
      pre.headers.get("access-control-allow-origin"),
      allowed ? origin : null,
    );
    const post = await handle(
      new Request("https://example.org", {
        method: "POST",
        headers: { origin },
      }),
    );
    assert.equal(post.status, allowed ? 401 : 403);
  }
});
