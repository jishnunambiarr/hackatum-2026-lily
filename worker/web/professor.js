import {
  STORAGE_BUDGET_BYTES,
  UploadError,
  checkVideo,
  formatBytes,
  readTranscript,
  titleFromFilename,
} from "./upload-checks.mjs";
import { leaveInsights, showInsights } from "./insights.js";
import { showCourse } from "./course-insights.js";

const el = (id) => document.getElementById(id);
const videoBucket = "lectures";
const captionBucket = "lecture-captions";
const views = {
  studio: el("studio-view"),
  professor: el("professor-view"),
  admin: el("admin-view"),
  insights: el("insights-view"),
  course: el("course-view"),
};
const canUpload = (state) =>
  state?.mode === "supabase" && ["professor", "admin"].includes(state.role);
const isAdmin = (state) => state?.mode === "supabase" && state.role === "admin";
const allowed = {
  studio: () => true,
  professor: canUpload,
  admin: isAdmin,
  // Postgres checks that the viewer owns the lecture or is an admin.
  insights: canUpload,
  course: canUpload,
};
const roleNames = {
  student: "Student",
  professor: "Professor",
  admin: "Admin",
};

function playsHere(file) {
  return new Promise((resolve, reject) => {
    const probe = document.createElement("video");
    const source = URL.createObjectURL(file);
    probe.muted = true;
    probe.preload = "auto";
    const finish = (ok) => {
      clearTimeout(timer);
      probe.onloadeddata = probe.onerror = null;
      probe.removeAttribute("src");
      probe.load();
      URL.revokeObjectURL(source);
      if (ok) resolve();
      else
        reject(
          new UploadError(
            "This browser can't play that video. Re-encode it as MP4 (H.264 video, AAC audio) or WebM (VP9 video, Opus audio).",
          ),
        );
    };
    const timer = setTimeout(() => finish(false), 20000);
    probe.onloadeddata = () => finish(probe.videoWidth > 0);
    probe.onerror = () => finish(false);
    probe.src = source;
  });
}

function databaseMessage(error) {
  if (error.code === "42501")
    return "Only professors and admins can upload lectures.";
  return error.message || "The upload was refused. Try again.";
}

export function mountRoleViews({ onLibraryChanged, onLeaveStudio }) {
  let state = null;
  let generation = 0;
  const form = el("upload-form");
  const uploadStatus = el("upload-status");

  function route() {
    // #insights/<lecture id> carries the lecture after the view name.
    let [name, lectureId] = (location.hash.slice(1) || "studio").split("/");
    if (name === "insights" && !lectureId) name = "professor";
    if (!views[name] || !allowed[name](state)) name = "studio";
    for (const [key, view] of Object.entries(views)) view.hidden = key !== name;
    for (const link of el("view-links").querySelectorAll("a"))
      if (
        link.getAttribute("href") ===
        "#" + (["insights", "course"].includes(name) ? "professor" : name)
      )
        link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    if (name !== "studio") onLeaveStudio();
    if (name !== "insights") leaveInsights();
    if (name === "professor") refreshProfessor();
    if (name === "admin") {
      el("admin-status").textContent = "";
      refreshAdmin();
    }
    if (name === "insights") showInsights(state.client, lectureId);
    if (name === "course") showCourse(state.client, state.user.id);
  }
  window.addEventListener("hashchange", route);

  async function refreshProfessor() {
    if (!canUpload(state)) return;
    const { client, user } = state;
    const id = generation;
    const [mine, usage] = await Promise.all([
      client
        .from("lectures")
        .select("id,title,published_at,video_bytes,transcript_bytes")
        .eq("owner", user.id)
        .order("created_at", { ascending: false }),
      client.rpc("lecture_storage_usage"),
    ]);
    if (id !== generation) return;
    const used = usage.data?.[0]?.used;
    const budget = usage.data?.[0]?.budget ?? STORAGE_BUDGET_BYTES;
    el("storage-usage").textContent =
      used === undefined
        ? ""
        : `Library storage: ${formatBytes(used)} of ${formatBytes(budget)} used.`;
    const list = el("my-lectures");
    list.replaceChildren();
    if (mine.error) {
      el("my-lectures-empty").hidden = false;
      el("my-lectures-empty").textContent =
        "Could not load your lectures. Refresh to retry.";
      return;
    }
    el("my-lectures-empty").hidden = mine.data.length > 0;
    el("my-lectures-empty").textContent =
      "You haven't uploaded any lectures yet.";
    for (const lecture of mine.data) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      const size = lecture.video_bytes + (lecture.transcript_bytes ?? 0);
      label.textContent =
        `${lecture.title} · ${formatBytes(size)}` +
        (lecture.transcript_bytes ? " · captions" : "") +
        (lecture.published_at ? "" : " · upload incomplete");
      const remove = document.createElement("button");
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", "Delete " + lecture.title);
      remove.onclick = async () => {
        if (!confirm(`Delete "${lecture.title}" for everyone?`)) return;
        remove.disabled = true;
        const message = await deleteLecture(client, lecture.id);
        uploadStatus.textContent = message;
        onLibraryChanged();
        refreshProfessor();
      };
      item.append(label, " ");
      if (lecture.published_at) {
        const insights = document.createElement("a");
        insights.href = "#insights/" + lecture.id;
        insights.textContent = "Insights";
        insights.setAttribute(
          "aria-label",
          "Question insights for " + lecture.title,
        );
        item.append(insights, " ");
      }
      item.append(remove);
      list.append(item);
    }
  }

  async function deleteLecture(client, id) {
    const { data, error } = await client
      .from("lectures")
      .select("video_path,transcript_path")
      .eq("id", id)
      .single();
    if (error) return "Could not delete the lecture. Try again.";
    // Remove the files first: Storage only lets owners delete files of an existing lecture.
    const removals = [
      client.storage.from(videoBucket).remove([data.video_path]),
    ];
    if (data.transcript_path)
      removals.push(
        client.storage.from(captionBucket).remove([data.transcript_path]),
      );
    const removed = await Promise.all(removals);
    // Keep the row until both removals succeed: the Storage delete policy
    // needs it to authorize a retry, and its files still count against quota.
    if (removed.some((result) => result.error))
      return "Could not remove the lecture's files. Try deleting it again.";
    const deleted = await client.from("lectures").delete().eq("id", id);
    return deleted.error
      ? "Could not delete the lecture. Try again."
      : "Lecture deleted.";
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!canUpload(state)) return;
    const { client } = state;
    const id = generation;
    const videoFile = el("upload-video").files[0];
    const transcriptFile = el("upload-transcript").files[0];
    const submit = el("upload-submit");
    submit.disabled = true;
    let draft = null;
    const say = (text) => {
      if (id === generation) uploadStatus.textContent = text;
    };
    try {
      if (!videoFile) throw new UploadError("Choose a video to upload.");
      say("Checking the video…");
      const { type } = await checkVideo(videoFile);
      await playsHere(videoFile);
      const transcript = transcriptFile
        ? await readTranscript(transcriptFile)
        : null;
      const title =
        el("upload-title").value.trim() || titleFromFilename(videoFile.name);
      const reserved = await client
        .from("lectures")
        .insert({
          title,
          video_type: type,
          video_bytes: videoFile.size,
          transcript_bytes: transcript?.size ?? null,
        })
        .select("id,video_path,transcript_path")
        .single();
      if (reserved.error)
        throw new UploadError(databaseMessage(reserved.error));
      draft = reserved.data;
      say(`Uploading the video (${formatBytes(videoFile.size)})…`);
      const video = await client.storage
        .from(videoBucket)
        // storage-js sends Blobs as multipart and ignores contentType, so
        // label the bytes with the verified type rather than the browser's guess.
        .upload(draft.video_path, videoFile.slice(0, videoFile.size, type));
      if (video.error)
        throw new UploadError(
          "Storage refused the video: " + video.error.message,
        );
      if (transcript) {
        say("Uploading the transcript…");
        const captions = await client.storage
          .from(captionBucket)
          .upload(draft.transcript_path, transcript, {
            contentType: "text/vtt",
          });
        if (captions.error)
          throw new UploadError(
            "Storage refused the transcript: " + captions.error.message,
          );
      }
      const published = await client.rpc("publish_lecture", {
        lecture: draft.id,
      });
      if (published.error) throw new UploadError(published.error.message);
      draft = null;
      form.reset();
      say(`"${title}" is now in the lecture library.`);
      onLibraryChanged();
    } catch (error) {
      say(
        error instanceof UploadError
          ? error.message
          : "The upload failed. Check your connection and try again.",
      );
    } finally {
      if (draft) await deleteLecture(client, draft.id);
      submit.disabled = false;
      if (id === generation) refreshProfessor();
    }
  };

  async function refreshAdmin() {
    if (!isAdmin(state)) return;
    const { client, user } = state;
    const id = generation;
    const status = el("admin-status");
    const { data, error } = await client
      .from("profiles")
      .select("id,email,role")
      .order("email");
    if (id !== generation) return;
    const rows = el("user-rows");
    rows.replaceChildren();
    // Only report load failures here; role-change results stay visible.
    if (error) status.textContent = "Could not load users. Refresh to retry.";
    for (const profile of data ?? []) {
      const row = document.createElement("tr");
      const email = document.createElement("td");
      email.textContent = profile.email;
      const cell = document.createElement("td");
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Role for " + profile.email);
      if (!profile.role) select.add(new Option("Not chosen yet", ""));
      for (const [value, label] of Object.entries(roleNames))
        select.add(new Option(label, value));
      select.value = profile.role ?? "";
      select.disabled = profile.id === user.id;
      select.onchange = async () => {
        select.disabled = true;
        const result = await client.rpc("set_user_role", {
          target: profile.id,
          new_role: select.value,
        });
        if (id !== generation) return;
        status.textContent = result.error
          ? result.error.message
          : `${profile.email} is now ${roleNames[select.value].toLowerCase()}.`;
        refreshAdmin();
      };
      cell.append(select);
      if (profile.id === user.id) cell.append(" (you)");
      row.append(email, cell);
      rows.append(row);
    }
  }

  const identity = (s) => (s ? `${s.mode}:${s.user?.id}:${s.role}` : "");
  return function update(next) {
    // Token refreshes keep the same identity and must not interrupt an upload.
    const changed = identity(next) !== identity(state);
    state = next;
    if (!changed) return;
    generation++;
    el("view-links").hidden = state?.mode !== "supabase";
    el("professor-link").hidden = !canUpload(state);
    el("admin-link").hidden = !isAdmin(state);
    uploadStatus.textContent = "";
    if (!canUpload(state)) form.reset();
    route();
  };
}
