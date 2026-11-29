const rules = {
  explain: "",
  study:
    "Teach from the worksheet. Give a partial setup, leave the solution to the student and finish with one guiding question.",
  exam: "Ask the student for their attempt before giving hints. If their question or history includes an attempt, give feedback on their reasoning without completing the solution.",
};
export async function resolveMode(db, context) {
  if (!context?.id) return { mode: "explain", rule: rules.explain };
  const assignment = await db.assignment(context.id);
  if (
    !assignment &&
    context.kind === "lecture" &&
    (await db.lecture(context.id))
  )
    return { mode: "explain", rule: rules.explain };
  if (assignment?.kind !== "exam" && assignment?.kind !== "assignment")
    throw Error("Assignment unavailable");
  const mode = assignment.kind === "exam" ? "exam" : "study";
  return { mode, rule: rules[mode] };
}
