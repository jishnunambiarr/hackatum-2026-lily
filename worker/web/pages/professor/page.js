// Upload lectures and manage your own. Professors and admins only.
import {
  deleteLecture,
  listMyLectures,
  storageUsage,
  uploadLecture,
} from "../../data/lectures.js";
import { fillIcons, icon } from "../../icons.js";
import { loadTemplate } from "../../router.js";
import { catalog } from "../../services/catalog.js";
import { store } from "../../store.js";
import {
  STORAGE_BUDGET_BYTES,
  formatBytes,
  titleFromFilename,
} from "../../upload-checks.mjs";

export const title = "Professor uploads";
export const styles = new URL("./page.css", import.meta.url);

export async function mount(root) {
  root.append(await loadTemplate(new URL("./page.html", import.meta.url)));
  fillIcons(root);
  const $ = (id) => root.querySelector("#" + id);
  const state = store.get();
  const { client } = state;
  let active = true;
  const status = $("upload-status");
  const say = (text) => {
    if (active) status.textContent = text;
  };

  async function refresh() {
    const [mine, usage] = await Promise.all([
      listMyLectures(state).catch(() => null),
      storageUsage(state).catch(() => null),
    ]);
    if (!active) return;
    $("storage-usage").textContent = usage
      ? `Library storage: ${formatBytes(usage.used)} of ${formatBytes(usage.budget ?? STORAGE_BUDGET_BYTES)} used.`
      : "";
    const list = $("my-lectures");
    list.replaceChildren();
    const empty = $("my-lectures-empty");
    if (!mine) {
      empty.hidden = false;
      empty.textContent = "Could not load your lectures. Refresh to retry.";
      return;
    }
    empty.hidden = mine.length > 0;
    for (const lecture of mine) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      const size = lecture.video_bytes + (lecture.transcript_bytes ?? 0);
      label.textContent =
        `${lecture.title} · ${formatBytes(size)}` +
        (lecture.transcript_bytes ? " · captions" : "") +
        (lecture.published_at ? "" : " · upload incomplete");
      const remove = document.createElement("button");
      remove.className = "btn btn-danger btn-small";
      remove.append(icon("delete"), " Delete");
      remove.setAttribute("aria-label", "Delete " + lecture.title);
      remove.onclick = async () => {
        if (!confirm(`Delete "${lecture.title}" for everyone?`)) return;
        remove.disabled = true;
        say(await deleteLecture(client, lecture.id));
        catalog.refresh(store.get());
        refresh();
      };
      item.append(label, remove);
      list.append(item);
    }
  }

  $("upload-form").onsubmit = async (event) => {
    event.preventDefault();
    const video = $("upload-video").files[0];
    const transcript = $("upload-transcript").files[0];
    const submit = $("upload-submit");
    submit.disabled = true;
    try {
      if (!video) throw new Error("Choose a video to upload.");
      const title =
        $("upload-title").value.trim() || titleFromFilename(video.name);
      await uploadLecture(client, { title, video, transcript }, say);
      catalog.refresh(store.get());
      if (!active) return;
      $("upload-form").reset();
      say(`"${title}" is now in the lecture library.`);
    } catch (error) {
      say(error.message);
    } finally {
      submit.disabled = false;
      if (active) refresh();
    }
  };

  refresh();
  return {
    unmount() {
      active = false;
    },
  };
}
