// Search box and sidebar filters. Changing a filter returns to the library.
import { navigate } from "../router.js";
import { catalog } from "../services/catalog.js";

const el = (id) => document.getElementById(id);

export function startSidebar() {
  const search = el("search");
  const semester = el("semester");
  const courses = el("courses");
  let rendered = "";

  function filter(patch) {
    navigate("#/library");
    catalog.filter(patch);
  }
  search.oninput = () => filter({ search: search.value });
  semester.onchange = () => filter({ semester: semester.value });

  function render(state) {
    if (search.value !== state.search) search.value = state.search;
    const semesters = [...new Set(state.items.map((item) => item.semester))];
    const names = [
      ...new Set(
        state.items
          .filter(
            (item) =>
              state.semester === "all" || item.semester === state.semester,
          )
          .map((item) => item.course),
      ),
    ];
    // A course outside the chosen semester no longer applies.
    if (
      !state.loading &&
      state.course !== "all" &&
      !names.includes(state.course)
    )
      return catalog.filter({ course: "all" });
    const key = JSON.stringify([
      semesters,
      names,
      state.semester,
      state.course,
    ]);
    if (key === rendered) return;
    rendered = key;
    semester.replaceChildren(
      new Option("All semesters", "all"),
      ...semesters.map((value) => new Option(value, value)),
    );
    semester.value = semesters.includes(state.semester)
      ? state.semester
      : "all";
    courses.replaceChildren(
      ...["all", ...names].map((course) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice";
        button.textContent = course === "all" ? "All courses" : course;
        button.setAttribute("aria-pressed", String(course === state.course));
        button.onclick = () => filter({ course });
        return button;
      }),
    );
  }
  catalog.subscribe(render);
  render(catalog.get());
}
