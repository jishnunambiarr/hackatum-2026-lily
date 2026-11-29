export const sampleInsightsId = "sample-shortest-paths";

export function sampleInsights(now = Date.now()) {
  const day = 86_400_000;
  const daysAgo = (days) => new Date(now - day * days).toISOString();
  const questions = [];
  const add = (learner, seconds, topic, category, summary, days, followUp) =>
    questions.push({
      learner_key: learner,
      at_sec: seconds,
      topic,
      category,
      question_tag: summary,
      follow_up: followUp,
      created_at: daysAgo(days),
    });
  for (let learner = 1; learner <= 12; learner++) {
    const days = learner <= 8 ? 9 : 2;
    add(
      learner,
      734 + learner,
      "Edge relaxation",
      "why",
      "Why a shorter route replaces the previous distance",
      days,
      false,
    );
    if (learner <= 5) {
      add(
        learner,
        749 + learner,
        "Edge relaxation",
        "why",
        "Why a shorter route replaces the previous distance",
        days,
        true,
      );
    }
  }
  for (let learner = 5; learner <= 10; learner++) {
    add(
      learner,
      327 + learner,
      "Priority queues",
      "definition",
      "What a priority queue stores",
      7,
      false,
    );
  }
  for (let learner = 12; learner <= 18; learner++) {
    add(
      learner,
      1090 + learner,
      "Tracing Dijkstra's algorithm",
      "example",
      "A worked example with two routes to the same node",
      5,
      false,
    );
  }
  return {
    title: "Shortest paths with Dijkstra’s algorithm",
    questions,
    spans: Array.from({ length: 24 }, (_, index) => ({
      learner_key: index + 1,
      start_sec: 0,
      end_sec: index < 9 ? 1120 : index < 14 ? 1720 : 2280,
      created_at: daysAgo(9),
    })),
  };
}
