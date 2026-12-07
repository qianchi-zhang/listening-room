// Hover evidence: docs/rebuild-audit.md. Shared HTML tooltip also supports keyboard focus.
const tip = document.createElement("div");
tip.id = "chart-tooltip";
tip.className = "chart-tooltip";
tip.setAttribute("role", "tooltip");
tip.hidden = true;
document.body.append(tip);
let active = null;
let keyboardActive = false;
export function hideTooltip() {
  if (active) {
    active.classList.remove("tooltip-active");
    const ids = (active.getAttribute("aria-describedby") || "")
      .split(" ")
      .filter((id) => id && id !== tip.id);
    if (ids.length) active.setAttribute("aria-describedby", ids.join(" "));
    else active.removeAttribute("aria-describedby");
  }
  active = null;
  tip.hidden = true;
}
export function refreshTooltips(root = document) {
  hideTooltip();
  for (const el of root.querySelectorAll(
    "#report [title], #report svg title",
  )) {
    const target = el.tagName.toLowerCase() === "title" ? el.parentElement : el;
    const text =
      el.tagName.toLowerCase() === "title"
        ? el.textContent
        : el.getAttribute("title");
    if (!text) continue;
    target.dataset.tooltip = text;
    if (!target.hasAttribute("aria-label"))
      target.setAttribute("aria-label", text);
    if (
      !target.closest(".sparkline") &&
      !target.hasAttribute("tabindex") &&
      !["BUTTON", "A", "INPUT"].includes(target.tagName)
    )
      target.setAttribute("tabindex", "0");
    if (el === target) el.removeAttribute("title");
    else el.remove();
  }
}
function place(x, y) {
  if (active?.matches(".bar, .sparkline i")) {
    const r = active.getBoundingClientRect();
    x = r.x + r.width / 2;
    y = r.top;
  }
  if (active?.closest(".tags-chart")) {
    tip.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(8, Math.min(y - tip.offsetHeight / 2, innerHeight - tip.offsetHeight - 8))}px`;
    return;
  }
  const width = tip.offsetWidth,
    height = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(x - width / 2, innerWidth - width - 8))}px`;
  const top = y - height - 14;
  tip.style.top = `${Math.max(8, Math.min(top >= 8 ? top : y + 20, innerHeight - height - 8))}px`;
}
function show(target, x, y) {
  if (active !== target) hideTooltip();
  active = target;
  target.classList.add("tooltip-active");
  target.setAttribute(
    "aria-describedby",
    [target.getAttribute("aria-describedby"), tip.id].filter(Boolean).join(" "),
  );
  tip.textContent = target.dataset.tooltip.replaceAll("；", "\n");
  if (target.matches(".bar")) {
    const lines = target.dataset.tooltip.split("；");
    tip.replaceChildren(document.createTextNode(lines[0]));
    const count = document.createElement("strong");
    count.textContent = lines[1] || "";
    tip.append(count);
  }
  tip.classList.toggle("chart-tooltip--pink", !!target.closest(".hero"));
  tip.hidden = false;
  place(x, y);
}
document.addEventListener("pointerover", (e) => {
  if (e.pointerType === "touch" || keyboardActive) return;
  const target = e.target.closest?.("[data-tooltip]");
  if (target && target !== active) show(target, e.clientX, e.clientY);
});
document.addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch") return;
  keyboardActive = false;
  const target = e.target.closest?.("[data-tooltip]");
  if (target && target !== active) show(target, e.clientX, e.clientY);
  else if (target) place(e.clientX, e.clientY);
  else hideTooltip();
});
document.addEventListener("pointerout", (e) => {
  if (
    !keyboardActive &&
    active &&
    active.contains(e.target) &&
    !active.contains(e.relatedTarget)
  )
    hideTooltip();
});
document.addEventListener("focusin", (e) => {
  const target = e.target.closest?.("[data-tooltip]");
  if (target && target.matches(":focus-visible")) {
    keyboardActive = true;
    const r = target.getBoundingClientRect();
    show(target, r.x + r.width / 2, r.y);
  }
});
document.addEventListener("focusout", () => {
  keyboardActive = false;
  hideTooltip();
});
document.addEventListener("pointerdown", () => {
  keyboardActive = false;
  hideTooltip();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hideTooltip();
});
window.addEventListener(
  "scroll",
  () => {
    if (keyboardActive && active) {
      const r = active.getBoundingClientRect();
      place(r.x + r.width / 2, r.y);
    } else hideTooltip();
  },
  true,
);
window.addEventListener("resize", hideTooltip);
