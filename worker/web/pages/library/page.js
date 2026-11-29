// The lecture catalog. Filters live in the sidebar; cards open #/lecture/<id>.
import { loadTemplate } from "../../router.js";
import { catalog, filtered } from "../../services/catalog.js";
import { store } from "../../store.js";

export const title = "Lecture library";
export const styles = new URL("./page.css", import.meta.url);

const text = (tag, className, value) => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
};

function card(item) {
  const link = document.createElement("a");
  link.className = "recording";
  link.href = "#/lecture/" + encodeURIComponent(item.id);
  const thumb = document.createElement("div");
  thumb.className = "thumbnail";
  const image = document.createElement("img");
  image.src = item.poster;
  image.alt = "";
  image.loading = "lazy";
  image.width = 640;
  image.height = 360;
  thumb.append(image);
  if (item.demo) thumb.append(text("span", "badge", "Demo"));
  if (item.duration) thumb.append(text("span", "duration", item.duration));
  link.append(
    thumb,
    text("p", "recording-course", item.course),
    text("h2", "recording-title", item.title),
    text(
      "p",
      "recording-date",
      item.recorded
        ? new Date(item.recorded).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : "Recording date not provided",
    ),
  );
  return link;
}

export async function mount(root, { focus }) {
  root.append(await loadTemplate(new URL("./page.html", import.meta.url)));
  const $ = (id) => root.querySelector("#" + id);

  function render(state) {
    const items = filtered(state);
    $("recording-grid").replaceChildren(...items.map(card));
    $("library-status").textContent = state.notice || state.status;
    $("result-count").textContent =
      items.length + (items.length === 1 ? " lecture" : " lectures");
    $("no-results").hidden = state.loading || items.length > 0;
    $("reload-library").disabled = state.loading;
  }
  const unsubscribe = catalog.subscribe(render);
  render(catalog.get());
  $("reload-library").onclick = () => {
    catalog.notify("");
    catalog.refresh(store.get());
  };
  $("clear-filters").onclick = () => {
    catalog.clearFilters();
    document.getElementById("search").focus();
  };
  // Keep the cursor in the search box while the learner types there.
  if (focus && document.activeElement?.id !== "search")
    document.getElementById("main-content").focus();

  return {
    unmount() {
      unsubscribe();
      catalog.notify("");
    },
  };
}
