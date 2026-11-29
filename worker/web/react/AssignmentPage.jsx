import React, { useRef, useEffect } from "react";
import { Button } from "@radix-ui/themes";
import { useLoad } from "./CourseControls.jsx";
import { rows } from "../data/courses.js";
export function Worksheet({
  assignment: a,
  data,
  account,
  setStage,
  save,
  busy,
  status,
}) {
  const image = useRef(null),
    ink = useRef(null),
    studentInk = useRef(null),
    stroke = useRef(null);
  const file = useLoad(
    async () =>
      data.sample
        ? a.sheet_path
        : (
            await rows(
              account.client.storage
                .from("sheets")
                .createSignedUrl(a.sheet_path, 3600),
            )
          ).signedUrl,
    [a.id],
  );
  const usage = useLoad(
    () =>
      data.sample ? [] : rows(account.client.rpc("my_usage", { a: a.id })),
    [a.id],
  );
  useEffect(() => () => setStage(null), [a.id, setStage]);
  const submission = data.submissions?.find((s) => s.assignment_id === a.id);
  function ready() {
    const img = image.current,
      canvas = studentInk.current;
    const scale = Math.min(
      1,
      1280 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    setStage({
      kind: a.kind,
      id: a.id,
      example: a.lecture_example,
      courseTitle: data.courses.find((c) => c.id === a.course_id)?.title,
      lectures: data.lectures
        .filter((l) => l.course_id === a.course_id && l.week_no === a.week_no)
        .slice(0, 4)
        .map((l) => l.title),
      ink: ink.current,
      ready: () => img.complete && img.naturalWidth > 0,
      pause: () => {},
      position: () => null,
      selection: () => null,
      snapshot: () => {
        const c = document.createElement("canvas");
        c.width = canvas.width;
        c.height = canvas.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        ctx.drawImage(canvas, 0, 0);
        return c;
      },
    });
  }
  function annotate(event) {
    const canvas = event.currentTarget;
    if (event.type === "pointerdown") {
      if (event.button !== 0 || stroke.current || !image.current?.naturalWidth)
        return;
      canvas.setPointerCapture(event.pointerId);
    } else if (stroke.current?.id !== event.pointerId) return;
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) * canvas.width) / bounds.width;
    const y = ((event.clientY - bounds.top) * canvas.height) / bounds.height;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#9d174d";
    ctx.lineWidth = Math.max(3, canvas.width / 200);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(stroke.current?.x ?? x - 0.01, stroke.current?.y ?? y);
    ctx.lineTo(x, y);
    ctx.stroke();
    stroke.current = { id: event.pointerId, x, y };
  }
  return (
    <section className="course-space">
      <a href={"#/course/" + a.course_id}>← Course</a>
      <h1>{a.title}</h1>
      <div className="sheet-layout">
        <div className="sheet-paper">
          {file.data && (
            <img
              ref={image}
              crossOrigin="anonymous"
              src={file.data}
              alt={a.title + " problem sheet"}
              onLoad={ready}
            />
          )}
          <canvas ref={ink} aria-hidden="true" />
          <canvas
            ref={studentInk}
            className="student-ink"
            aria-hidden="true"
            onPointerDown={annotate}
            onPointerMove={annotate}
            onLostPointerCapture={() => {
              stroke.current = null;
            }}
          />
          {file.error && <p role="status">Sheet unavailable.</p>}
        </div>
        <form
          className="course-form"
          onSubmit={(e) => {
            e.preventDefault();
            const answer = new FormData(e.currentTarget).get("answer");
            save(
              () =>
                rows(
                  account.client.rpc("submit_assignment", {
                    a: a.id,
                    body: answer,
                  }),
                ),
              "Answer submitted.",
            );
          }}
        >
          {a.lecture_example && (
            <details>
              <summary>Lecture example</summary>
              <p>{a.lecture_example}</p>
            </details>
          )}
          {account.target ? (
            <button
              type="button"
              className="worksheet-ask"
              onClick={() => {
                const launcher = document.getElementById("lily-launcher");
                if (launcher?.getAttribute("aria-expanded") !== "true")
                  launcher?.click();
                document.getElementById("question")?.focus();
              }}
            >
              Ask Lily
            </button>
          ) : (
            <small>Sign in to ask Lily about published worksheets.</small>
          )}
          <Button
            type="button"
            variant="soft"
            disabled={!file.data}
            onClick={() => {
              const canvas = studentInk.current;
              canvas
                .getContext("2d")
                .clearRect(0, 0, canvas.width, canvas.height);
            }}
          >
            Clear your marks
          </Button>
          <label>
            Your answer
            <textarea
              key={submission?.answer}
              name="answer"
              rows="7"
              maxLength="20000"
              required
              defaultValue={submission?.answer}
              readOnly={submission?.grade != null}
            />
          </label>
          <Button disabled={busy || data.sample || submission?.grade != null}>
            Submit answer
          </Button>
          {data.sample && <small>Sample sheet · submissions disabled</small>}
          {submission && (
            <p>
              {submission.grade == null
                ? "Submitted for review"
                : "Grade: " + submission.grade}{" "}
              {submission.feedback}
            </p>
          )}
          {status}
          {usage.data?.length > 0 && (
            <details>
              <summary>Your Lily usage</summary>
              {usage.data.map((u, i) => (
                <p key={i}>
                  {u.category?.replaceAll("_", " ")} ·{" "}
                  {u.help_level?.replaceAll("_", " ")}
                </p>
              ))}
            </details>
          )}
        </form>
      </div>
    </section>
  );
}
