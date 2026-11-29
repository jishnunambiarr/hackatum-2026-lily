// One lecture: the player. The Lily companion attaches to it for tutoring.
import { companion } from "../../components/companion/companion.js";
import { openRemoteLecture } from "../../data/lectures.js";
import { loadTemplate } from "../../router.js";
import { catalog } from "../../services/catalog.js";
import { store } from "../../store.js";

export const styles = new URL("./page.css", import.meta.url);

const unplayable =
  "This recording could not be played. Return to the library and reopen it, or try a browser that supports its codec.";
const unopened =
  "Could not open this recording. Return to the library and reopen it to retry.";

export async function mount(root, { params, navigate, focus }) {
  root.append(await loadTemplate(new URL("./page.html", import.meta.url)));
  const $ = (id) => root.querySelector("#" + id);
  const video = $("video");
  const status = $("media-status");
  let active = true;
  let captionUrl = null;
  video.addEventListener("loadeddata", () => (status.textContent = ""));
  video.addEventListener("error", () => (status.textContent = unplayable));
  companion.attach({ video, ink: $("ink") });

  function addCaptions(blob) {
    if (!blob) return;
    const track = document.createElement("track");
    track.kind = "captions";
    track.label = "Transcript";
    track.srclang = "en";
    track.default = true;
    track.src = captionUrl = URL.createObjectURL(blob);
    video.append(track);
  }

  async function open() {
    let id;
    try {
      id = decodeURIComponent(params.id);
    } catch {
      id = null;
    }
    const lecture = (await catalog.ready()).find((item) => item.id === id);
    if (!active) return;
    if (!lecture) {
      navigate("#/library", { replace: true });
      // After the redirect has unmounted this page, so the notice survives.
      setTimeout(() =>
        catalog.notify(
          "This lecture is not available. Choose another recording from the library.",
        ),
      );
      return;
    }
    document.title = lecture.title + " · Lily";
    $("title").textContent = lecture.title;
    $("lecture-course").textContent = lecture.course;
    $("lecture-meta").textContent =
      lecture.semester +
      (lecture.duration ? " · " + lecture.duration : "") +
      (lecture.demo ? " · Demo lecture" : "");
    $("lecture-poster").src = lecture.poster;
    const playable = Boolean(lecture.source || lecture.remote);
    $("empty").hidden = playable;
    video.hidden = !playable;
    status.textContent = playable ? "Loading video…" : "";
    if (focus) $("title").focus();
    let source = lecture.source;
    if (lecture.remote) {
      try {
        const opened = await openRemoteLecture(store.get(), lecture);
        // A superseded open (sign-out, another lecture) must never be shown.
        if (!active) return;
        // Storage serves media cross-origin. CORS keeps the frame readable for Ask.
        video.crossOrigin = "anonymous";
        addCaptions(opened.captions);
        source = opened.source;
      } catch {
        if (active) status.textContent = unopened;
        return;
      }
    }
    if (source) video.src = source;
  }
  // Not awaited: the router gets unmount() at once, so it can supersede this open.
  open();

  return {
    unmount() {
      active = false;
      companion.detach();
      video.removeAttribute("src");
      video.load();
      if (captionUrl) URL.revokeObjectURL(captionUrl);
    },
  };
}
