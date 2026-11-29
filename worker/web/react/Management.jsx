import React, { useEffect, useRef, useState } from "react";
import { Button, TextField, Badge, Table } from "@radix-ui/themes";
import {
  Upload,
  Play,
  FileVideo,
  FileText,
  Trash2,
  Users,
  ShieldCheck,
  ChartColumn,
} from "lucide-react";
import {
  listMyLectures,
  storageUsage,
  uploadLecture,
  deleteLecture,
} from "../data/lectures.js";
import { processLecture } from "../ingest/process.js";
import { sampleInsights, sampleInsightsId } from "../data/sample-insights.js";
import {
  formatBytes,
  titleFromFilename,
  STORAGE_BUDGET_BYTES,
} from "../upload-checks.mjs";
import { IconControl, Status } from "./ui.jsx";
import { CourseWorkspace } from "./CourseWorkspace.jsx";
const demoLecture = sampleInsights();
function SampleAnalyticsLink() {
  return (
    <IconControl asChild label="Sample analytics" variant="soft">
      <a href={"#insights/" + sampleInsightsId}>
        <ChartColumn size={18} aria-hidden="true" />
      </a>
    </IconControl>
  );
}
export function Professor({ account, onChanged, demoRecording }) {
  const [items, setItems] = useState([]),
    [usage, setUsage] = useState(null),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0),
    [courseToolsOpen, setCourseToolsOpen] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([listMyLectures(account), storageUsage(account)]).then(
      ([rows, usage]) => {
        if (active) {
          setItems(rows);
          setUsage(usage);
        }
      },
      () => {
        if (active) setStatus("Could not load your lectures. Try again.");
      },
    );
    return () => {
      active = false;
    };
  }, [version]);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      data = new FormData(form),
      video = data.get("video"),
      slides = data.get("slides");
    setBusy(true);
    setStatus("");
    const title = data.get("title").trim() || titleFromFilename(video.name);
    try {
      const { warning } = await uploadLecture(
        account.client,
        { title, video, slides: slides.size ? slides : null },
        (text) => {
          if (alive.current) setStatus(text);
        },
      );
      onChanged();
      if (alive.current) {
        form.reset();
        setStatus(
          `"${title}" is now in the lecture library.` +
            (warning ? ` The transcript is not ready: ${warning}` : ""),
        );
        setVersion((v) => v + 1);
      }
    } catch (error) {
      if (alive.current) setStatus(error.message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function remove(item) {
    if (!confirm(`Delete "${item.title}" for everyone?`)) return;
    setBusy(true);
    const message = await deleteLecture(account.client, item.id);
    onChanged();
    if (alive.current) {
      setStatus(message);
      setBusy(false);
      setVersion((v) => v + 1);
    }
  }
  async function transcribe(item) {
    setBusy(true);
    try {
      await processLecture(account.client, item.id, (text) => {
        if (alive.current) setStatus(text);
      });
      if (alive.current)
        setStatus(`The transcript of "${item.title}" is ready.`);
    } catch (error) {
      if (alive.current) setStatus(error.message);
    }
    if (alive.current) {
      setBusy(false);
      setVersion((v) => v + 1);
    }
  }
  return (
    <section id="professor-view" className="management">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Teaching space</span>
          <h1>Professor uploads</h1>
        </div>
        <Upload size={24} />
      </div>
      <div className="upload-layout">
        <form id="upload-form" className="surface stack" onSubmit={submit}>
          <h2>Publish a lecture</h2>
          <label>
            Title
            <TextField.Root
              id="upload-title"
              name="title"
              maxLength={200}
              placeholder="Lecture title"
            />
          </label>
          <label className="file-drop">
            <FileVideo size={26} />
            <strong>Video</strong>
            <span>MP4 or WebM · up to 200 MB</span>
            <input
              id="upload-video"
              aria-label="Video"
              name="video"
              type="file"
              accept=".mp4,.webm,video/mp4,video/webm"
              required
            />
          </label>
          <label className="file-drop compact">
            <FileText size={20} />
            <strong>Slides (optional)</strong>
            <span>PDF · up to 50 MB</span>
            <input
              id="upload-slides"
              aria-label="Slides (optional)"
              name="slides"
              type="file"
              accept=".pdf,application/pdf"
            />
          </label>
          <p className="muted">
            The transcript is generated automatically. The recording is sent to
            ElevenLabs, and the transcript and slide text to OpenAI.
          </p>
          <Button id="upload-submit" type="submit" disabled={busy}>
            <Upload size={16} />
            Upload lecture
          </Button>
          <Status id="upload-status">{status}</Status>
        </form>
        <div>
          <div className="storage-card">
            <span className="eyebrow">Storage</span>
            <p id="storage-usage">
              {usage
                ? `Library storage: ${formatBytes(usage.used)} of ${formatBytes(usage.budget ?? STORAGE_BUDGET_BYTES)} used.`
                : "Loading…"}
            </p>
            <progress
              aria-label="Storage used"
              value={usage?.used ?? 0}
              max={usage?.budget ?? STORAGE_BUDGET_BYTES}
            />
          </div>
          <h2>Your lectures</h2>
          <div className="lecture-insights-links">
            <a href="#course">Course overview</a>
            {items.length > 0 && <SampleAnalyticsLink />}
          </div>
          {demoRecording && (
            <article className="surface professor-demo-recording">
              <div>
                <span className="eyebrow">Published recording</span>
                <h3>{demoRecording.title}</h3>
              </div>
              <div className="sample-slide-actions">
                <Button asChild variant="soft">
                  <a href={"#/lecture/" + encodeURIComponent(demoRecording.id)}>
                    <Play size={16} /> Open AI 101
                  </a>
                </Button>
                <Button asChild variant="ghost">
                  <a href="#/sample-slide">Try a sample slide</a>
                </Button>
              </div>
            </article>
          )}
          {usage && !items.length && (
            <>
              <p className="muted" id="my-lectures-empty">
                You haven't uploaded any lectures yet.
              </p>
              <article className="surface professor-sample">
                <div className="professor-sample-header">
                  <Badge variant="soft">Sample data</Badge>
                  <SampleAnalyticsLink />
                </div>
                <h3>{demoLecture.title}</h3>
                <p className="muted">Algorithms and data structures</p>
                <dl>
                  <div>
                    <dt>Learners who watched</dt>
                    <dd>{demoLecture.spans.length}</dd>
                  </div>
                  <div>
                    <dt>Questions asked</dt>
                    <dd>{demoLecture.questions.length}</dd>
                  </div>
                </dl>
              </article>
            </>
          )}
          <ul id="my-lectures" className="managed-list">
            {items.map((item) => (
              <li key={item.id}>
                <FileVideo size={18} />
                <div>
                  <strong>{item.title}</strong>
                  <span>
                    {formatBytes(
                      item.video_bytes +
                        (item.transcript_bytes ?? 0) +
                        (item.slides_bytes ?? 0),
                    )}
                    {item.slides_bytes ? " · slides" : ""}
                    {item.lecture_ingestions?.status === "ready"
                      ? " · transcript ready"
                      : item.lecture_ingestions?.status === "running"
                        ? " · processing"
                        : item.lecture_ingestions?.status === "failed"
                          ? " · transcript failed"
                          : ""}
                    {!item.published_at ? " · upload incomplete" : ""}
                  </span>
                </div>
                {item.published_at &&
                  item.lecture_ingestions?.status !== "ready" && (
                    <Button
                      size="1"
                      variant="soft"
                      onClick={() => transcribe(item)}
                      disabled={busy}
                    >
                      Generate transcript
                    </Button>
                  )}
                <a
                  href={"#insights/" + item.id}
                  aria-label={"Question insights for " + item.title}
                  hidden={!item.published_at}
                >
                  Insights
                </a>
                <IconControl
                  label={"Delete " + item.title}
                  color="gray"
                  onClick={() => remove(item)}
                  disabled={busy}
                >
                  <Trash2 size={16} />
                </IconControl>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <details
        className="surface professor-course-tools"
        onToggle={(event) => setCourseToolsOpen(event.currentTarget.open)}
      >
        <summary>Courses and assignments</summary>
        {courseToolsOpen && <CourseWorkspace account={account} manage />}
      </details>
    </section>
  );
}
export function Admin({ account }) {
  const [users, setUsers] = useState([]),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(null);
  useEffect(() => {
    let active = true;
    account.client
      .from("profiles")
      .select("id,email,role")
      .order("email")
      .then(({ data, error }) => {
        if (active) {
          if (error) setStatus("Could not load users.");
          else setUsers(data ?? []);
        }
      });
    return () => {
      active = false;
    };
  }, [account.client]);
  async function update(user, role) {
    setBusy(user.id);
    const { error } = await account.client.rpc("set_user_role", {
      target: user.id,
      new_role: role,
    });
    if (!error)
      setUsers((rows) =>
        rows.map((row) => (row.id === user.id ? { ...row, role } : row)),
      );
    setStatus(error?.message ?? `${user.email} is now ${role}.`);
    setBusy(null);
  }
  return (
    <section id="admin-view" className="management">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Administration</span>
          <h1>Settings</h1>
        </div>
        <ShieldCheck size={24} />
      </div>
      <div className="surface">
        <h2 className="with-icon">
          <Users size={18} />
          Users
        </h2>
        <Table.Root>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell>Email</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Role</Table.ColumnHeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body id="user-rows">
            {users.map((user) => (
              <Table.Row key={user.id}>
                <Table.Cell>
                  {user.email}
                  {user.id === account.user.id && (
                    <Badge color="gray" ml="2">
                      You
                    </Badge>
                  )}
                </Table.Cell>
                <Table.Cell>
                  <select
                    aria-label={"Role for " + user.email}
                    value={user.role ?? ""}
                    disabled={user.id === account.user.id || busy === user.id}
                    onChange={(e) => update(user, e.target.value)}
                  >
                    {!user.role && <option value="">Not chosen yet</option>}
                    {["student", "professor", "admin"].map((role) => (
                      <option key={role} value={role}>
                        {role[0].toUpperCase() + role.slice(1)}
                      </option>
                    ))}
                  </select>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
        <Status id="admin-status">{status}</Status>
      </div>
    </section>
  );
}
