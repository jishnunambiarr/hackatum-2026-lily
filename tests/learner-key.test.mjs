import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { createLearnerKeys } from "../supabase/functions/_shared/learner-key.mjs";

const secret = "synthetic-learner-key-secret-0123456789abcdef";
const userA = "00000000-0000-4000-8000-0000000000a1";
const userB = "00000000-0000-4000-8000-0000000000b2";
const lecture1 = "11111111-1111-4111-8111-111111111111";
const lecture2 = "22222222-2222-4222-8222-222222222222";
// The lecture_questions and lecture_watch_spans check constraint.
const column = /^[0-9a-f]{64}$/;

test("a learner keeps one key per lecture, so reopening it counts once", async () => {
  const learnerKey = createLearnerKeys({ LILY_LEARNER_KEY_SECRET: secret });
  const first = await learnerKey(userA, lecture1);
  assert.match(first, column);
  assert.equal(await learnerKey(userA, lecture1), first);
  // A fresh instance, as after a function cold start, gives the same key.
  const again = createLearnerKeys({ LILY_LEARNER_KEY_SECRET: secret });
  assert.equal(await again(userA, lecture1), first);
  // Supabase ids are lowercase, but an uppercase copy is the same learner.
  assert.equal(
    await learnerKey(userA.toUpperCase(), lecture1.toUpperCase()),
    first,
  );
});

test("keys follow the documented formula", async () => {
  const learnerKey = createLearnerKeys({ LILY_LEARNER_KEY_SECRET: secret });
  const expected = createHmac("sha256", secret)
    .update(userA + ":" + lecture1)
    .digest("hex");
  assert.equal(await learnerKey(userA, lecture1), expected);
});

test("keys cannot be linked across lectures, learners or secrets", async () => {
  const learnerKey = createLearnerKeys({ LILY_LEARNER_KEY_SECRET: secret });
  const other = createLearnerKeys({
    LILY_LEARNER_KEY_SECRET: secret.replace("synthetic", "different"),
  });
  const keys = new Set([
    await learnerKey(userA, lecture1),
    await learnerKey(userA, lecture2),
    await learnerKey(userB, lecture1),
    await other(userA, lecture1),
  ]);
  assert.equal(keys.size, 4);
});

test("without a long enough secret no keys are made", () => {
  assert.equal(createLearnerKeys({}), null);
  assert.equal(createLearnerKeys({ LILY_LEARNER_KEY_SECRET: "  " }), null);
  assert.equal(createLearnerKeys({ LILY_LEARNER_KEY_SECRET: "short" }), null);
});

test("a key needs a real user id and lecture id", async () => {
  const learnerKey = createLearnerKeys({ LILY_LEARNER_KEY_SECRET: secret });
  for (const [user, lecture] of [
    [undefined, lecture1],
    [userA, ""],
    ["not-a-uuid", lecture1],
    [userA, lecture1 + "x"],
  ])
    await assert.rejects(learnerKey(user, lecture), TypeError);
});
