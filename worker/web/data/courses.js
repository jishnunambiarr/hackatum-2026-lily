export const sampleCourse = {
  id: "sample-algorithms",
  title: "Algorithms and data structures",
};
export const sampleSheet = {
  id: "sample-paths",
  course_id: sampleCourse.id,
  title: "Shortest paths",
  week_no: 3,
  kind: "assignment",
  sheet_path: "/images/paths-sheet.svg",
  lecture_example:
    "In the lecture example, a route to U cost 3 and the edge from U to V cost 2. We compared their sum, 5, with the previous tentative distance to V.",
};
export async function rows(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
export async function loadWorkspace(account) {
  if (!account.user || !account.client)
    return {
      courses: [sampleCourse],
      assignments: [sampleSheet],
      lectures: [
        {
          id: "demo-networks",
          title: "Routing: finding a path through the network",
          course_id: sampleCourse.id,
          week_no: 3,
        },
      ],
      subscriptions: [],
      sample: true,
    };
  const db = account.client;
  const [courses, assignments, lectures, subscriptions, submissions] =
    await Promise.all([
      rows(db.from("courses").select("id,title,owner").order("title")),
      rows(db.from("assignments").select("*").order("week_no")),
      rows(
        db
          .from("lectures")
          .select("id,title,course_id,week_no,owner")
          .not("published_at", "is", null),
      ),
      rows(
        db
          .from("subscriptions")
          .select("course_id")
          .eq("student", account.user.id),
      ),
      rows(
        db
          .from("submissions")
          .select("assignment_id,answer,grade,feedback")
          .eq("student", account.user.id),
      ),
    ]);
  return {
    courses,
    assignments,
    lectures,
    subscriptions: subscriptions.map((s) => s.course_id),
    submissions,
  };
}
export async function publishSheet(db, form) {
  const file = form.get("sheet");
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 5242880)
    throw Error("Choose a PNG or JPEG up to 5 MiB.");
  const path =
    crypto.randomUUID() + (file.type === "image/png" ? ".png" : ".jpg");
  const bucket = db.storage.from("sheets");
  await rows(bucket.upload(path, file));
  try {
    await rows(
      db.from("assignments").insert({
        course_id: form.get("course"),
        title: form.get("title").trim(),
        week_no: Number(form.get("week")),
        kind: form.get("kind"),
        lecture_example: form.get("example")?.trim() || null,
        sheet_path: path,
      }),
    );
  } catch (e) {
    await bucket.remove([path]);
    throw e;
  }
}
