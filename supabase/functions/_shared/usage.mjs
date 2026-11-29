// Analytics must never prevent a student receiving their explanation.
export async function recordUsage(db, { userId, assignmentId, mode, meta }) {
  if (mode === "explain") return;
  try {
    await db.record({
      s: userId,
      a: assignmentId,
      m: mode,
      h: meta.helpLevel,
      c: meta.category,
      t: meta.summary,
    });
  } catch {
    console.warn("Assignment usage recording unavailable");
  }
}
