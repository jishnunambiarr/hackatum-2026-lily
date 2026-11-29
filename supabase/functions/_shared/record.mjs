// Records one lecture question for the professor's insights dashboard (#31, 3.1).
//
//   await recordQuestion(env, { userId, lectureId, atSec, question, followUp })
//
// A separate small model call labels the question with a topic, a neutral
// summary (question_tag) and a category, so the teaching schema stays as it is.
// The row stores those labels, the moment and a learner key, never the
// student's wording or account. Run it after responding (EdgeRuntime.waitUntil)
// and on cache hits too. It never throws: a failure is logged without the
// question and never affects the answer. Resolves to { recorded, reason? }.
import { serviceDb } from "./db.mjs";
import { createLearnerKeys } from "./learner-key.mjs";

export const categories = [
  "explanation",
  "why",
  "how_to",
  "example",
  "definition",
  "prerequisite",
  "notation",
  "other",
];
const defaultModel = "gpt-5.4-mini";
const maxQuestion = 1200;

const labelFormat = {
  type: "json_schema",
  json_schema: {
    name: "question_labels",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["topic", "question_tag", "category"],
      properties: {
        topic: { type: "string" },
        question_tag: { type: "string" },
        category: { type: "string", enum: categories },
      },
    },
  },
};

const prompt = [
  "You label one student question about a lecture for an anonymous statistics dashboard that professors read.",
  "topic: the lecture concept the question is about, in 1 to 5 words, at most 60 characters, for example 'Dijkstra relaxation'.",
  "question_tag: a neutral summary of what the student wants to know, at most 80 characters, in your own words, for example 'Why relaxation can lower a distance'. Never quote the student, and leave out names, feelings and anything personal.",
  "category: explanation (explain this part), why (the reason something holds), how_to (how to do a step), example (asks for an example), definition (what a term means), prerequisite (earlier knowledge it builds on), notation (how to read symbols), other.",
  "Write topic and question_tag in English.",
].join(" ");

const normalized = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function label(text, max) {
  if (typeof text !== "string") return null;
  const clean = text.replace(/\s+/g, " ").trim();
  return clean && clean.length <= max ? clean : null;
}

// Asks the small model for labels. Resolves to nulls when it cannot.
async function labelQuestion(env, question, fetchUpstream) {
  const none = { topic: null, question_tag: null, category: null };
  if (!env.OPENAI_API_KEY) return none;
  try {
    const response = await fetchUpstream(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.LILY_INSIGHTS_MODEL_ID || defaultModel,
          max_completion_tokens: 200,
          response_format: labelFormat,
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: question },
          ],
        }),
      },
    );
    if (!response.ok) {
      console.error("Question labels failed", { status: response.status });
      return none;
    }
    const raw = (await response.json()).choices?.[0]?.message?.content;
    const labels = JSON.parse(raw);
    const tag = label(labels.question_tag, 80);
    return {
      topic: label(labels.topic, 60),
      // A summary that repeats the student's words would store their wording.
      question_tag:
        tag && normalized(tag) !== normalized(question) ? tag : null,
      category: categories.includes(labels.category) ? labels.category : null,
    };
  } catch (error) {
    console.error("Question labels failed", { error: error?.name });
    return none;
  }
}

export async function recordQuestion(
  env,
  { userId, lectureId, atSec, question, followUp = false },
  fetchUpstream = fetch,
) {
  try {
    const learnerKey = createLearnerKeys(env);
    if (!learnerKey) return skip("no learner key secret");
    const db = serviceDb(env, fetchUpstream);
    if (!db) return skip("no service credentials");
    const at = Number(atSec);
    if (!Number.isFinite(at) || at < 0 || at > 86400)
      return skip("invalid moment");
    if (
      typeof question !== "string" ||
      !question.trim() ||
      question.length > maxQuestion
    )
      return skip("invalid question");
    const [learner_key, labels] = await Promise.all([
      learnerKey(userId, lectureId),
      labelQuestion(env, question.trim(), fetchUpstream),
    ]);
    const { error } = await db.insert("lecture_questions", {
      lecture_id: lectureId,
      learner_key,
      at_sec: Math.round(at * 10) / 10,
      ...labels,
      follow_up: followUp === true,
    });
    if (error) {
      console.error("Recording a question failed", error);
      return { recorded: false, reason: "insert failed" };
    }
    return { recorded: true };
  } catch (error) {
    // For example a malformed user or lecture id. Never log the question.
    console.error("Recording a question failed", { error: error?.name });
    return { recorded: false, reason: "error" };
  }
}

function skip(reason) {
  console.warn("Question not recorded", { reason });
  return { recorded: false, reason };
}
