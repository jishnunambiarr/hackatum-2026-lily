import React, { useState } from "react";
import {
  BookOpen,
  ArrowUpRight,
  FilePenLine,
  Play,
  Paperclip,
} from "lucide-react";
import { Button } from "@radix-ui/themes";
import { loadWorkspace, rows } from "../data/courses.js";
import { can } from "../store.js";
import "./courses.css";

import { Teaching } from "./TeachingPage.jsx";
import { Worksheet } from "./AssignmentPage.jsx";
import { useLoad, Resource } from "./CourseControls.jsx";
export function CourseWorkspace({ route, account, setStage }) {
  const [revision, refresh] = useState(0),
    [browse, setBrowse] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const { data, error } = useLoad(
    () => loadWorkspace(account),
    [revision, account.user?.id, account.phase],
  );
  const db = account.client;
  async function save(work, success) {
    setBusy(true);
    setMessage("");
    try {
      await work();
      setMessage(success);
      refresh((v) => v + 1);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p role="status">{error || "Loading courses…"}</p>;
  const course = data.courses.find((c) => c.id === route.split("/")[1]),
    assignment = data.assignments.find((a) => a.id === route.split("/")[1]);
  const status = <p role="status">{message}</p>;
  if (route === "courses") {
    const showAll = browse || data.sample,
      visible = data.courses.filter(
        (c) => showAll || data.subscriptions.includes(c.id),
      );
    return (
      <section className="course-space">
        <div className="course-heading">
          <h1>Courses</h1>
          {!data.sample && (
            <Button variant="soft" onClick={() => setBrowse((v) => !v)}>
              {browse ? "My courses" : "Browse courses"}
            </Button>
          )}
        </div>
        {data.sample && <small>Sample course</small>}
        {!visible.length && (
          <>
            <p>
              {browse
                ? "No courses published yet."
                : "Browse courses to add one to your timetable."}
            </p>
            <Resource icon={Play} href="#/sample-slide">
              Try a sample slide
            </Resource>
          </>
        )}
        {visible.map((c) => {
          const next = data.assignments.find(
            (a) =>
              a.course_id === c.id &&
              !data.submissions?.some((s) => s.assignment_id === a.id),
          );
          return (
            <div className="course-line" key={c.id}>
              <BookOpen />
              <a href={"#/course/" + c.id}>
                <strong>{c.title}</strong>
                <small>
                  {next ? "Up next · " + next.title : "Open course"}
                </small>
              </a>
              {!data.sample && (
                <Button
                  variant="soft"
                  disabled={busy}
                  onClick={() =>
                    save(
                      () =>
                        rows(
                          data.subscriptions.includes(c.id)
                            ? db
                                .from("subscriptions")
                                .delete()
                                .eq("course_id", c.id)
                                .eq("student", account.user.id)
                            : db
                                .from("subscriptions")
                                .insert({ course_id: c.id }),
                        ),
                      "Courses updated.",
                    )
                  }
                >
                  {data.subscriptions.includes(c.id)
                    ? "Unsubscribe"
                    : "Subscribe"}
                </Button>
              )}
            </div>
          );
        })}
        {status}
      </section>
    );
  }
  if (route.startsWith("teach/") && can.upload(account))
    return <Teaching {...{ account, data, save, busy, status, route }} />;
  if (route.startsWith("assignment/") && assignment)
    return (
      <Worksheet
        key={assignment.id}
        {...{ assignment, data, account, setStage, save, busy, status }}
      />
    );
  if (!course)
    return (
      <p>
        Course item unavailable. <a href="#/courses">Back to courses</a>
      </p>
    );
  return <CourseHome course={course} data={data} db={db} />;
}
function CourseHome({ course, data, db }) {
  const sheets = data.assignments.filter((a) => a.course_id === course.id),
    lectures = data.lectures.filter((l) => l.course_id === course.id);
  const next = sheets.find(
    (a) => !data.submissions?.some((s) => s.assignment_id === a.id),
  );
  const materials = useLoad(async () => {
    if (data.sample)
      return [
        {
          id: "sample-notes",
          title: "Lecture notes · Relaxing an edge",
          week_no: 3,
          url: "/images/relaxation-notes.svg",
        },
      ];
    const { data: files, error } = await db
      .from("materials")
      .select("id,title,path,lecture_id")
      .eq("course_id", course.id);
    if (error && ["PGRST205", "42P01"].includes(error.code)) return [];
    if (error) throw error;
    return Promise.all(
      files.map(async (f) => ({
        ...f,
        url: (
          await rows(db.storage.from("materials").createSignedUrl(f.path, 3600))
        ).signedUrl,
        week_no: lectures.find((l) => l.id === f.lecture_id)?.week_no,
      })),
    );
  }, [course.id]);
  const files = materials.data || [],
    weeks = [
      ...new Set([...sheets, ...lectures, ...files].map((x) => x.week_no || 0)),
    ].sort((a, b) => a - b);
  return (
    <section className="course-space">
      <a href="#/courses">← Courses</a>
      <h1>{course.title}</h1>
      {next && (
        <a className="course-next" href={"#/assignment/" + next.id}>
          <small>Continue assignment</small>
          <strong>{next.title}</strong>
          <ArrowUpRight />
        </a>
      )}
      {weeks.map((w) => (
        <section className="course-week" key={w}>
          <h2>{w ? "Week " + w : "Course resources"}</h2>
          <div>
            {lectures
              .filter((l) => (l.week_no || 0) === w)
              .map((l) => (
                <Resource key={l.id} icon={Play} href={"#/lecture/" + l.id}>
                  {l.title}
                </Resource>
              ))}
            {files
              .filter((f) => (f.week_no || 0) === w)
              .map((f) => (
                <Resource key={f.id} icon={Paperclip} href={f.url}>
                  {f.title}
                </Resource>
              ))}
            {sheets
              .filter((a) => a.week_no === w)
              .map((a) => (
                <Resource
                  key={a.id}
                  icon={FilePenLine}
                  href={"#/assignment/" + a.id}
                >
                  {a.title}
                </Resource>
              ))}
          </div>
        </section>
      ))}
      {!weeks.length && <p>No coursework published yet.</p>}
      {materials.error && <p role="status">Materials unavailable.</p>}
    </section>
  );
}
