// Answer cache for repeated lecture questions (contract K8, #31 task 3.3).
//
//   const key = cacheKey(input, { lectureId, atSec });
//   const hit = key && (await lookupAnswer(db, key));  // before teaching
//   if (!hit) await storeAnswer(db, key, { answer, citations, questionTag });
//
// db is serviceDb(env) from ./db.mjs. Check the caller may open the lecture
// with their own token before looking up. Nothing here throws: a failed lookup
// is a miss and a failed store is skipped.

const maxAnswer = 4000;
const maxQuestionKey = 300;
const windowSec = 30;

// Lowercase, punctuation removed, whitespace collapsed.
export function questionKey(question) {
  if (typeof question !== "string") return "";
  return question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxQuestionKey)
    .trim();
}

// 'seg:<n>' once the context builder knows the segment, until then the
// 30-second window holding the moment, 'win:<atSec rounded down to 30>'.
export function cacheScope({ atSec, segment } = {}) {
  if (Number.isInteger(segment) && segment >= 0) return `seg:${segment}`;
  const at = Number(atSec);
  if (!Number.isFinite(at) || at < 0 || at > 86400) return null;
  return `win:${Math.floor(at / windowSec) * windowSec}`;
}

// Only a first explanation about a lecture moment can be shared: follow-ups
// depend on history, a selection or a whiteboard changes the answer, and
// "Explain again" asks for a fresh one.
export function isCacheable(input) {
  return (
    input?.context?.kind === "lecture" &&
    (input.mode ?? "explain") === "explain" &&
    (!Array.isArray(input.history) || input.history.length === 0) &&
    input.selection == null &&
    input.whiteboard !== true &&
    input.fresh !== true
  );
}

// The cache key for a request, or null when it must not use the cache.
export function cacheKey(
  input,
  { lectureId, atSec, segment, contentVersion = 1 } = {},
) {
  if (!isCacheable(input) || typeof lectureId !== "string") return null;
  const scope = cacheScope({ atSec, segment });
  const question = questionKey(input.question);
  if (!scope || !question) return null;
  return { lectureId, scope, contentVersion, question };
}

// The cached text of a teaching plan: its step narrations joined.
export function answerFromPlan(plan) {
  const parts = (plan?.steps ?? [])
    .map((step) => step?.narration)
    .filter((text) => typeof text === "string" && text.trim())
    .map((text) => text.trim());
  return parts.join("\n\n");
}

// Resolves to { cached, mode, answer, citations } or null on a miss.
export async function lookupAnswer(db, key, { signal } = {}) {
  if (!db || !key) return null;
  const { data, error } = await db.rpc(
    "find_answer",
    {
      l: key.lectureId,
      s: key.scope,
      v: key.contentVersion,
      q: key.question,
    },
    { signal },
  );
  if (error) {
    console.error("Answer cache lookup failed", error);
    return null;
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row?.answer) return null;
  return {
    cached: true,
    mode: "explain",
    answer: row.answer,
    citations: Array.isArray(row.citations) ? row.citations : [],
    questionTag: row.question_tag ?? null,
  };
}

// Stores a new answer. Resolves to true when it was stored or already there.
export async function storeAnswer(
  db,
  key,
  { answer, citations = [], questionTag = null } = {},
  { signal } = {},
) {
  if (!db || !key) return false;
  const text = typeof answer === "string" ? answer.trim() : "";
  // Cutting a long answer would cache half an explanation, so skip it.
  if (!text || text.length > maxAnswer) return false;
  const { error } = await db.insert(
    "answer_cache",
    {
      lecture_id: key.lectureId,
      scope: key.scope,
      content_version: key.contentVersion,
      question_key: key.question,
      question_tag:
        typeof questionTag === "string" && questionTag.length <= 80
          ? questionTag
          : null,
      answer: text,
      citations: Array.isArray(citations) ? citations : [],
    },
    // Two students asking at once: the first answer wins.
    {
      onConflict: "lecture_id,scope,content_version,question_key",
      signal,
    },
  );
  if (error) {
    console.error("Answer cache store failed", error);
    return false;
  }
  return true;
}
