import React, { useEffect, useRef, useState } from "react";
import { Button, TextField, Badge, Table } from "@radix-ui/themes";
import {
  Upload,
  FileVideo,
  FileText,
  Trash2,
  Users,
  ShieldCheck,
} from "lucide-react";
import {
  listMyLectures,
  storageUsage,
  uploadLecture,
  deleteLecture,
} from "../data/lectures.js";
import {
  formatBytes,
  titleFromFilename,
  STORAGE_BUDGET_BYTES,
} from "../upload-checks.mjs";
import { IconControl, Status } from "./ui.jsx";
export function Professor({ account, onChanged }) {
  const [items, setItems] = useState([]),
    [usage, setUsage] = useState(null),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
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
      transcript = data.get("transcript");
    setBusy(true);
    setStatus("");
    const title = data.get("title").trim() || titleFromFilename(video.name);
    try {
      await uploadLecture(
        account.client,
        { title, video, transcript: transcript.size ? transcript : null },
        (text) => {
          if (alive.current) setStatus(text);
        },
      );
      onChanged();
      if (alive.current) {
        form.reset();
        setStatus(`"${title}" is now in the lecture library.`);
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
            <span>MP4 or WebM · up to 50 MB</span>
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
            <strong>Transcript (optional)</strong>
            <span>VTT or SRT · up to 1 MB</span>
            <input
              id="upload-transcript"
              aria-label="Transcript (optional)"
              name="transcript"
              type="file"
              accept=".vtt,.srt"
            />
          </label>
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
          <a href="#course">Course overview</a>
          {!items.length && (
            <p className="muted" id="my-lectures-empty">
              You haven't uploaded any lectures yet.
            </p>
          )}
          <ul id="my-lectures" className="managed-list">
            {items.map((item) => (
              <li key={item.id}>
                <FileVideo size={18} />
                <div>
                  <strong>{item.title}</strong>
                  <span>
                    {formatBytes(
                      item.video_bytes + (item.transcript_bytes ?? 0),
                    )}
                    {item.transcript_bytes ? " · captions" : ""}
                    {!item.published_at ? " · upload incomplete" : ""}
                  </span>
                </div>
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
