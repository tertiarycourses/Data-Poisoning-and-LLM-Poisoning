// Lab tab navigation: four parts (Learn, Attack, Defend, Debrief), keyboard-accessible, hash-linked.
const byId = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('[role="tab"]')];

export function showTab(tab, focus = false) {
  for (const other of tabs) {
    const selected = other === tab;
    other.setAttribute("aria-selected", String(selected));
    other.tabIndex = selected ? 0 : -1;
    byId(other.getAttribute("aria-controls")).hidden = !selected;
  }
  if (focus) tab.focus();
  history.replaceState(null, "", `#${tab.dataset.hash}`);
}

for (const tab of tabs) {
  tab.addEventListener("click", () => showTab(tab));
  tab.addEventListener("keydown", event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    showTab(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length], true);
  });
}

for (const button of document.querySelectorAll("[data-goto]")) {
  button.addEventListener("click", () => {
    showTab(byId(button.dataset.goto), true);
    byId("lab").scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

showTab(tabs.find(tab => `#${tab.dataset.hash}` === location.hash) || tabs[0]);
