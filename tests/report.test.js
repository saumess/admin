import test from "node:test";
import assert from "node:assert/strict";
import { breakdown, inGroup } from "../src/report.js";

const sample = [
  {
    meal: "Veg",
    amount_inr: 0,
    card: "1",
    status: "approved",
    dinner_passes: {},
  },
  {
    meal: "Non-veg",
    amount_inr: 70,
    card: "2",
    status: "approved",
    dinner_passes: { used_at: "now", dinner_mail_log: [{}, {}] },
  },
  {
    meal: "Non-veg",
    amount_inr: 170,
    status: "approved",
    dinner_passes: { dinner_mail_log: [{}] },
  },
  { meal: "Veg", amount_inr: 80, status: "pending" },
  { meal: "Non-veg", amount_inr: 170, status: "rejected" },
];
test("Meal counts and amount exclude unapproved registrations", () => {
  const [veg, non, total] = breakdown(sample);
  assert.equal(veg.pending, 1);
  assert.equal(veg.subscribers, 1);
  assert.equal(non.approved, 2);
  assert.deepEqual(total, {
    meal: "Total",
    approved: 3,
    subscribers: 2,
    guests: 1,
    amount: 240,
    served: 1,
    pending: 1,
  });
  assert.equal(breakdown([])[2].amount, 0);
});
test("Resends count once and used or missing passes cannot enter send queue", () => {
  for (const [key, n] of Object.entries({
    pending: 1,
    unsent: 1,
    sent: 2,
    used: 1,
    all: 5,
    rejected: 1,
  })) {
    assert.equal(sample.filter((r) => inGroup(r, key)).length, n);
  }
  assert.equal(inGroup({ status: "approved" }, "unsent"), false);
  assert.equal(
    inGroup(
      { status: "approved", dinner_passes: { used_at: "now" } },
      "unsent",
    ),
    false,
  );
});
