// What the teach handler does around a lecture question (#31, stage 4):
// check that the caller may open the lecture, answer from the cache, record the
// question for the professor's insights and store new answers.
//
//   const lecture = await insights.open(input, { userId, authorization, apikey, signal });
//   const hit = await lecture.cached(context);  // a Response, or null
//   ... teach ...
//   await lecture.answered(result, context);    // records and stores in the background
//
// A request takes part only when it names a lecture the caller can open:
// context: { kind: "lecture", id, atSec }. Anything else is taught as before,
// with nothing looked up or recorded. Recording and storing run after the
// response (waitUntil) and never affect it.
import {
  answerFromPlan,
  cacheKey,
  lookupAnswer,
  storeAnswer,
} from "../_shared/cache.mjs";
import { serviceDb, userDb } from "../_shared/db.mjs";
import { recordQuestion } from "../_shared/record.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const none = { cached: async () => null, answered: async () => {} };

// Edge Functions keep running background work after the response with
// EdgeRuntime.waitUntil; elsewhere the promise simply runs on.
const defaultWaitUntil = (promise) =>
  globalThis.EdgeRuntime?.waitUntil
    ? globalThis.EdgeRuntime.waitUntil(promise)
    : promise.catch(() => {});

export function createLectureInsights(
  env,
  fetchUpstream = fetch,
  { waitUntil = defaultWaitUntil } = {},
) {
  const db = serviceDb(env, fetchUpstream);

  async function open(input, { userId, authorization, apikey, signal }) {
    const context = input?.context;
    if (
      context?.kind !== "lecture" ||
      !uuid.test(context.id ?? "") ||
      !Number.isFinite(context.atSec) ||
      // The student agreed to share the question, which labelling sends to OpenAI.
      input.authorized !== true ||
      typeof input.question !== "string" ||
      !input.question.trim() ||
      input.question.length > 1200
    )
      return none;
    const lectureId = context.id.toLowerCase();
    // With the caller's token, so row-level security decides access.
    const { data } = await userDb(
      env,
      authorization,
      apikey,
      fetchUpstream,
    ).select("lectures", `id=eq.${lectureId}&select=*`, { signal });
    if (!data?.length) return none;
    // content_version arrives with the ingestion migration; 1 until then.
    const contentVersion = Number.isInteger(data[0].content_version)
      ? data[0].content_version
      : 1;
    const keyFor = (built) =>
      cacheKey(input, {
        lectureId,
        atSec: context.atSec,
        segment: built?.segmentSeq ?? undefined,
        contentVersion,
      });
    const record = () =>
      waitUntil(
        recordQuestion(
          env,
          {
            userId,
            lectureId,
            atSec: context.atSec,
            question: input.question,
            followUp: Array.isArray(input.history) && input.history.length > 0,
          },
          fetchUpstream,
        ),
      );

    return {
      // A cached answer as a Response, or null. Served only to clients that
      // say they can show a text answer without a teaching plan.
      async cached(built) {
        if (input.acceptCached !== true) return null;
        const hit = await lookupAnswer(db, keyFor(built), { signal });
        if (!hit) return null;
        record();
        return Response.json({
          cached: true,
          mode: hit.mode,
          answer: hit.answer,
          citations: hit.citations,
        });
      },
      // After teaching: record the question and keep a new answer for others.
      async answered(result, built) {
        if (!result.ok) return;
        record();
        const key = keyFor(built);
        if (!key || !db) return;
        const payload = await result.clone().json();
        const answer = answerFromPlan(payload.plan);
        if (answer)
          waitUntil(
            storeAnswer(db, key, {
              answer,
              citations: payload.citations ?? [],
            }),
          );
      },
    };
  }

  return { open };
}
