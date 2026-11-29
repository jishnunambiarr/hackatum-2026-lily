import React, { useState } from "react";
import { Button } from "@radix-ui/themes";
import { BookOpen } from "lucide-react";
import { useLoad, Resource } from "./CourseControls.jsx";
import { rows, publishSheet } from "../data/courses.js";
export function CourseManagement({ account, data, save, busy, status }) {
  const db = account.client,
    mine = data.courses.filter((c) => c.owner === account.user.id),
    sheets = data.assignments.filter((a) => a.owner === account.user.id);
  const [managingCourses, setManagingCourses] = useState(false),
    [selected, select] = useState(""),
    [tab, setTab] = useState("grading");
  const queue = useLoad(async () => {
    const groups = await Promise.all(
      sheets.map(async (a) =>
        (await rows(db.rpc("list_submissions", { a: a.id }))).map((s) => ({
          ...s,
          title: a.title,
        })),
      ),
    );
    return groups
      .flat()
      .sort((a, b) => Number(a.grade != null) - Number(b.grade != null));
  }, [data]);
  const usage = useLoad(
    () =>
      selected && tab === "usage"
        ? rows(db.rpc("assignment_usage", { a: selected }))
        : [],
    [selected, tab, data],
  );
  function submit(fn, msg) {
    return (e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      save(() => fn(form), msg);
    };
  }
  const courses = (
    <label>
      Course
      <select name="course" required>
        {mine.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="course-space">
      <div className="course-tabs" role="group" aria-label="Course tools">
        <Button
          variant="soft"
          aria-pressed={!managingCourses}
          onClick={() => setManagingCourses(false)}
        >
          Review queue
        </Button>
        <Button
          variant="soft"
          aria-pressed={managingCourses}
          onClick={() => setManagingCourses(true)}
        >
          Manage courses
        </Button>
      </div>
      {managingCourses ? (
        <>
          <form
            className="course-form"
            onSubmit={submit(
              (f) =>
                rows(
                  db.from("courses").insert({ title: f.get("title").trim() }),
                ),
              "Course created.",
            )}
          >
            <label>
              Course title
              <input name="title" maxLength="200" required />
            </label>
            <Button disabled={busy}>Create course</Button>
          </form>
          {mine.map((c) => (
            <Resource key={c.id} icon={BookOpen} href={"#/course/" + c.id}>
              {c.title}
            </Resource>
          ))}
          {mine.length > 0 && (
            <form
              className="course-form"
              onSubmit={submit(
                (f) =>
                  rows(
                    db
                      .from("lectures")
                      .update({
                        course_id: f.get("course"),
                        week_no: Number(f.get("week")),
                      })
                      .eq("id", f.get("lecture")),
                  ),
                "Lecture linked.",
              )}
            >
              {courses}
              <label>
                Lecture
                <select required name="lecture">
                  {data.lectures
                    .filter((l) => l.owner === account.user.id)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Week
                <input
                  name="week"
                  defaultValue="1"
                  type="number"
                  min="1"
                  required
                />
              </label>
              <Button disabled={busy}>Link lecture</Button>
            </form>
          )}
        </>
      ) : (
        <>
          <div className="course-tabs">
            <Button variant="soft" onClick={() => setTab("grading")}>
              Submissions
            </Button>
            <Button variant="soft" onClick={() => setTab("usage")}>
              Anonymous help patterns
            </Button>
          </div>
          {tab === "grading" ? (
            <>
              <h2>Review queue</h2>
              {queue.error && <p role="status">{queue.error}</p>}
              {queue.data?.length === 0 && <p>No submissions yet.</p>}
              {queue.data?.map((s) => (
                <form
                  className="course-form"
                  key={s.id}
                  onSubmit={submit(
                    (f) =>
                      rows(
                        db.rpc("grade_submission", {
                          submission: s.id,
                          new_grade: f.get("grade"),
                          new_feedback: f.get("feedback"),
                        }),
                      ),
                    "Grade saved.",
                  )}
                >
                  <strong>
                    {s.title} · {s.email}
                  </strong>
                  <p>{s.answer}</p>
                  <label>
                    Grade
                    <input
                      name="grade"
                      defaultValue={s.grade}
                      required
                      maxLength="20"
                    />
                  </label>
                  <label>
                    Feedback
                    <textarea
                      name="feedback"
                      defaultValue={s.feedback}
                      maxLength="4000"
                    />
                  </label>
                  <Button disabled={busy}>Save grade</Button>
                </form>
              ))}
            </>
          ) : (
            <>
              <label>
                Assignment
                <select
                  value={selected}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Choose assignment</option>
                  {sheets.map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>
              {selected && usage.data?.length === 0 && (
                <p>No help category has three contributing learners yet.</p>
              )}
              {usage.error && <p>{usage.error}</p>}
              {usage.data?.map((u) => (
                <p key={[u.mode, u.help_level, u.category].join(":")}>
                  {u.learner_count} learners · {u.mode} ·{" "}
                  {u.help_level.replaceAll("_", " ")} ·{" "}
                  {u.category?.replaceAll("_", " ") ?? "Uncategorized"}
                </p>
              ))}
            </>
          )}
          <details>
            <summary>Publish assignment</summary>
            {mine.length ? (
              <form
                className="course-form"
                onSubmit={submit(
                  (f) => publishSheet(db, f),
                  "Assignment published.",
                )}
              >
                {courses}
                <label>
                  Lecture example (optional)
                  <textarea name="example" maxLength={1200} />
                </label>
                <label>
                  Assignment title
                  <input name="title" required maxLength="200" />
                </label>
                <label>
                  Week
                  <input
                    type="number"
                    min="1"
                    defaultValue="1"
                    name="week"
                    required
                  />
                </label>
                <label>
                  Mode
                  <select name="kind">
                    <option value="assignment">Study</option>
                    <option value="exam">Exam</option>
                  </select>
                </label>
                <label>
                  Problem sheet
                  <input
                    type="file"
                    name="sheet"
                    accept="image/png,image/jpeg"
                    required
                  />
                </label>
                <Button disabled={busy}>Publish</Button>
              </form>
            ) : (
              <Button variant="ghost" onClick={() => setManagingCourses(true)}>
                Create a course first
              </Button>
            )}
          </details>
        </>
      )}
      {status}
    </section>
  );
}
