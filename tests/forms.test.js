import test from "node:test";
import assert from "node:assert/strict";
import { handler } from "../supabase/functions/_shared/dinner.js";
const headers = {
  origin: "https://saumess.in",
  apikey: "sb_publishable_F0Equ9trUKYHGcK7vpUDXw_zRFFTBFw",
};
const event = "sau-2026-12-30";
const upi = "2581427620001972023@cnrb";
test("Fund destination, pricing, mobile validation and manual resend", async () => {
  let cfg = { registration_open: true, resend_requests_open: true, upi };
  const saved = [];
  let conflict;
  async function send(url, options) {
    if (url.includes("rpc/dinner_allow")) return Response.json(true);
    if (url.includes("dinner_events?")) return Response.json([cfg]);
    if (url.includes("/storage/v1/bucket/"))
      return Response.json({
        id: "dinner-receipts",
        public: false,
        file_size_limit: 3145728,
      });
    if (url.includes("/storage/v1/object/")) return Response.json({});
    if (
      url.endsWith("dinner_registrations") ||
      url.endsWith("dinner_resend_requests")
    ) {
      if (conflict) return Response.json({
        code: "23505",
        message: 'duplicate key value violates unique constraint "' + conflict + '"',
        details: 'Private details must not leave the server',
      }, { status: 409 });
      saved.push(JSON.parse(options.body));
      return Response.json({});
    }
    throw Error("Unexpected operation");
  }
  const call = (action, payload) =>
    handler(
      action,
      () => "local",
      send,
    )(
      new Request("https://local.invalid", {
        method: "POST",
        headers:
          payload instanceof FormData
            ? headers
            : { ...headers, "content-type": "application/json" },
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
      }),
    );
  const offer = await (await call("status", { event })).json();
  assert.deepEqual(offer.prices, {
    subscriber: { Veg: 0, "Non-veg": 50 },
    guest: { Veg: 80, "Non-veg": 150 },
  });
  assert.equal(offer.upi, upi);
  const contact = {
    event,
    email: "qa@example.invalid",
    mobile: "9876543210",
    category: "Staff",
  };
  for (const [isSub, meal] of [
    [true, "Veg"],
    [true, "Non-veg"],
    [false, "Veg"],
    [false, "Non-veg"],
  ]) {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      ...contact,
      student: "Sample Student",
      meal,
    }))
      form.set(key, value);
    if (isSub) form.set("card", "M-123");
    if (!isSub || meal !== "Veg") {
      form.set("reference", "TEST12345");
      form.set(
        "receipt",
        new Blob(
          [new Uint8Array([255, 216, 255, ...Array(40).fill(0), 255, 217])],
          { type: "image/jpeg" },
        ),
        "test.jpg",
      );
    }
    assert.equal((await call("register", form)).status, 201);
    assert.equal(saved.at(-1).mobile, "+919876543210");
    assert.equal("enrolment" in saved.at(-1), false);
    if (isSub && meal === "Non-veg") {
      for (const [index, reason] of [
        ["dinner_email_once", "duplicate_email"],
        ["dinner_card_once", "duplicate_card"],
        ["dinner_payment_once", "duplicate_payment"],
        ["another_index", null],
      ]) {
        conflict = index;
        const response = await call("register", form);
        assert.equal(response.status, 409);
        assert.deepEqual(await response.json(), reason ? { accepted: false, reason } : { accepted: false });
      }
      conflict = undefined;
    }
  }
  for (const card of [null, "M-123"]) {
    for (const meal of ["Veg", "Non-veg"]) {
      const form = new FormData();
      for (const [key, value] of Object.entries({ ...contact, meal, student: "Test", payment: "at_dinner" })) form.set(key, value);
      if (card) form.set("card", card);
      const free = card && meal === "Veg";
      const result = await call("register", form);
      assert.equal(result.status, card && !free ? 201 : 400);
      if (card && !free) {
        assert.equal(saved.at(-1).pay_at_dinner, true);
        assert.equal(saved.at(-1).reference, undefined);
        assert.equal(saved.at(-1).receipt_path, undefined);
      }
      form.set("reference", "TEST12345");
      assert.equal((await call("register", form)).status, 400);
      form.delete("reference");
      form.set("payment", "invalid");
      assert.equal((await call("register", form)).status, 400);
      form.delete("payment");
      if (!free) assert.equal((await call("register", form)).status, 400);
    }
  }
  assert.equal((await call("resend-request", contact)).status, 202);
  assert.equal(saved.at(-1).mobile, "+919876543210");
  assert.equal(
    (await call("resend-request", { ...contact, mobile: "123" })).status,
    400,
  );
  cfg.upi = "someone@example";
  assert.equal((await call("status", { event })).status, 503);
  cfg.registration_open = false;
  assert.equal((await (await call("status", { event })).json()).upi, null);
});
