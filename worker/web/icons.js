// The only place icons are defined. Markup uses <span data-icon="name"></span>
// and code calls icon(name). To restyle every icon, edit this file.
const text = {
  back: "←",
  upload: "↑",
  delete: "×",
  close: "×",
  send: "↑",
  stop: "■",
  captions: "CC",
  semesters: "▦",
  courses: "▤",
};
const svg = {
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0014 0v-2M12 19v3m-4 0h8"/></svg>',
};

export function icon(name) {
  const span = document.createElement("span");
  span.className = "icon icon-" + name;
  span.setAttribute("aria-hidden", "true");
  if (svg[name]) span.innerHTML = svg[name];
  else span.textContent = text[name] ?? "";
  return span;
}

// Replaces <span data-icon="name"></span> placeholders in markup.
export function fillIcons(root) {
  for (const slot of root.querySelectorAll("span[data-icon]:empty"))
    slot.replaceWith(icon(slot.dataset.icon));
}
