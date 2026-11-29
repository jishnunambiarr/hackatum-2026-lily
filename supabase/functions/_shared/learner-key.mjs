// Stable pseudonym for one learner in one lecture: the learner_key column of
// lecture_questions and lecture_watch_spans (contract C8 in #21).
//
//   learner_key = hex(HMAC-SHA256(LILY_LEARNER_KEY_SECRET, user_id + ":" + lecture_id))
//
// The same learner gets the same key every time they open a lecture, so the
// dashboard's 3-learner minimum counts people, not lecture openings. Keys differ
// between lectures, so they cannot be linked across lectures, and without the
// secret they cannot be traced back to an account. Compute them only on the
// server: never send the secret or a key to the browser.
//
// Rotating the secret starts every learner over with a new key, so counts that
// span the rotation are inflated. Rotate it only when it may have leaked.

const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// At least as long as a SHA-256 digest, so the secret is not the weak link.
const minSecretBytes = 32;

// Returns learnerKey(userId, lectureId), or null when the secret is missing or
// too short, in which case nothing that needs a learner key may be recorded.
export function createLearnerKeys(env) {
  const secret = env.LILY_LEARNER_KEY_SECRET?.trim();
  if (!secret || encoder.encode(secret).length < minSecretBytes) return null;
  const key = crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return async function learnerKey(userId, lectureId) {
    if (!uuid.test(userId ?? "") || !uuid.test(lectureId ?? ""))
      throw new TypeError("A learner key needs a user id and a lecture id.");
    // Supabase returns lowercase ids; normalizing keeps one learner one key.
    const message = userId.toLowerCase() + ":" + lectureId.toLowerCase();
    const signature = await crypto.subtle.sign(
      "HMAC",
      await key,
      encoder.encode(message),
    );
    return Array.from(new Uint8Array(signature), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  };
}
