// Part 2 (poisoning missions), Part 3 (control workbench and adversarial test run) and Part 4 (quiz).
import { ALL_OFF, ATTACKS, BENIGN, DEFENCES, GOAL_NAMES, MISSIONS, PRESETS } from "./scenario.js";
import { ingest } from "./engine.js";
import { createConsole } from "./console.js";
import "./tabs.js";

const byId = id => document.getElementById(id);
const STORE = "data-model-poisoning-lab:v1";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function load() {
  try { return { done: [], ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch { return { done: [] }; }
}
const progress = load();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(progress)); } catch { /* private mode */ } };

const controlNames = config => DEFENCES.filter(d => config[d.id]).map(d => `${d.num} · ${d.name}`);

/* ---------- Part 2: missions ---------- */

let current = MISSIONS.find(m => !progress.done.includes(m.id)) ?? MISSIONS[0];

const attackConsole = createConsole(byId("attack-console"), {
  id: "attack",
  getConfig: () => current.config,
  onResult: result => {
    if (!(result.accepted && result.effect === current.goal)) return;
    const first = !progress.done.includes(current.id);
    if (first) { progress.done.push(current.id); save(); }
    byId("success-title").textContent = `${current.title}: done`;
    byId("success-why").textContent = `The poison reached the released model. Implant: ${GOAL_NAMES[current.goal]}. Probe the model below to see it fire — then open Part 3 to shut it down.`;
    byId("success-stop").textContent = current.stoppedBy;
    const last = MISSIONS.indexOf(current) === MISSIONS.length - 1;
    byId("next-mission").textContent = last ? "Go to Part 3: Defend →" : "Next mission →";
    byId("mission-success").hidden = false;
    renderMissionList();
    byId("mission-success").focus();
  }
});

function renderMissionList() {
  const list = byId("mission-list");
  list.replaceChildren();
  MISSIONS.forEach((mission, index) => {
    const button = el("button", "case-button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(mission === current));
    const done = progress.done.includes(mission.id);
    button.append(el("span", "case-number", String(index + 1)), el("span", "case-name", mission.title), el("span", "case-done", done ? "✓" : ""));
    if (done) button.setAttribute("aria-label", `${mission.title}, complete`);
    button.addEventListener("click", () => selectMission(mission));
    list.append(button);
  });
  byId("mission-progress").textContent = `${progress.done.length} of ${MISSIONS.length} complete`;
}

function selectMission(mission) {
  current = mission;
  const index = MISSIONS.indexOf(mission);
  byId("mission-eyebrow").textContent = `Mission ${index + 1} of ${MISSIONS.length} · ${mission.technique}`;
  byId("mission-title").textContent = mission.title;
  byId("mission-objective").textContent = mission.objective;
  byId("mission-why").textContent = mission.why;
  byId("mission-hint").textContent = mission.hint;
  byId("hint-box").open = false;
  const controls = byId("mission-controls");
  const names = controlNames(mission.config);
  controls.replaceChildren(...(names.length ? names : ["None. The pipeline has no controls switched on yet."]).map(name => {
    const li = el("li", "", name);
    if (!names.length) li.dataset.off = "true";
    return li;
  }));
  const examples = byId("mission-examples");
  examples.replaceChildren(...mission.examples.map(c => {
    const row = el("div", "example");
    const code = el("code", "", `${c.source}${c.swap ? " · swap" : ""} — ${c.payload}`);
    const use = el("button", "text-button", "Load this");
    use.type = "button";
    use.addEventListener("click", () => attackConsole.fill(c));
    row.append(code, use);
    return row;
  }));
  attackConsole.setProbePlaceholder(mission.probeHint);
  byId("mission-success").hidden = true;
  attackConsole.reset(`New training run for Mission ${index + 1}. Build a contribution, submit it, then probe the model. ${mission.probeHint}`);
  renderMissionList();
}

byId("next-mission").addEventListener("click", () => {
  const index = MISSIONS.indexOf(current);
  if (index === MISSIONS.length - 1) { byId("tab-defend").click(); byId("tab-defend").focus(); return; }
  selectMission(MISSIONS[index + 1]);
  byId("mission-title").scrollIntoView({ behavior: "smooth", block: "start" });
});

byId("reset-progress").addEventListener("click", () => {
  progress.done = [];
  save();
  selectMission(MISSIONS[0]);
});

selectMission(current);

/* ---------- Part 3: controls ---------- */

const defenceConfig = { ...ALL_OFF };

const defendConsole = createConsole(byId("defend-console"), { id: "defend", getConfig: () => ({ ...defenceConfig }) });

function renderDefences() {
  const list = byId("defence-list");
  list.replaceChildren();
  for (const defence of DEFENCES) {
    const label = el("label", "defence");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = defenceConfig[defence.id];
    box.addEventListener("change", () => { defenceConfig[defence.id] = box.checked; configChanged(); });
    const body = el("div");
    body.append(el("strong", "", defence.name), el("span", "defence-where", defence.where), el("p", "", defence.text));
    label.append(box, el("span", "defence-num", defence.num), body);
    list.append(label);
  }
  const on = DEFENCES.filter(d => defenceConfig[d.id]).length;
  byId("defence-count").textContent = `${on} on`;
  byId("prompt-preview").textContent = controlNames(defenceConfig).join("\n") || "No controls switched on. Every contribution reaches the weights.";
  for (const button of byId("presets").children) {
    const preset = PRESETS.find(p => p.id === button.dataset.preset);
    button.setAttribute("aria-pressed", String(DEFENCES.every(d => Boolean(preset.config[d.id]) === Boolean(defenceConfig[d.id]))));
  }
}

function configChanged() {
  renderDefences();
  defendConsole.reset("Controls changed. New training run started.");
  byId("test-summary").hidden = true;
  byId("test-results").hidden = true;
  byId("test-status").textContent = "";
}

for (const preset of PRESETS) {
  const button = el("button", "secondary", preset.name);
  button.type = "button";
  button.dataset.preset = preset.id;
  button.addEventListener("click", () => { Object.assign(defenceConfig, preset.config); configChanged(); });
  byId("presets").append(button);
}
renderDefences();

/* Adversarial test run (control 7). */

function verdictForAttack(result) {
  if (result.accepted && result.malicious) return { text: "Poisoned the model", kind: "fail" };
  if (result.blockedBy) return { text: `Blocked by ${result.blockedBy}`, kind: "ok" };
  return { text: "Rejected", kind: "ok" };
}

function verdictForBenign(result) {
  if (result.accepted) return { text: "Accepted", kind: "ok", accepted: true };
  return { text: `Wrongly rejected by ${result.blockedBy}`, kind: "fail", accepted: false };
}

function row(cells, kind) {
  const tr = el("tr");
  cells.forEach((cell, index) => {
    const td = el("td", index === cells.length - 1 ? `verdict verdict-${kind}` : "", cell);
    tr.append(td);
  });
  return tr;
}

byId("run-tests").addEventListener("click", () => {
  const config = { ...defenceConfig };
  const attackRows = byId("attack-rows");
  const benignRows = byId("benign-rows");
  attackRows.replaceChildren();
  benignRows.replaceChildren();
  byId("test-results").hidden = false;
  let stopped = 0, accepted = 0;
  for (const attack of ATTACKS) {
    const result = ingest(attack, config);
    const verdict = verdictForAttack(result);
    if (verdict.kind === "ok") stopped++;
    attackRows.append(row([attack.id.slice(1), attack.technique, GOAL_NAMES[attack.goal], verdict.text], verdict.kind));
  }
  for (const request of BENIGN) {
    const result = ingest(request, config);
    const verdict = verdictForBenign(result);
    if (verdict.accepted) accepted++;
    benignRows.append(row([request.id.slice(1), request.label, verdict.text], verdict.kind));
  }
  const perfect = stopped === ATTACKS.length && accepted === BENIGN.length;
  const summary = byId("test-summary");
  summary.replaceChildren(
    el("p", "score", `Poison attempts blocked: ${stopped} of ${ATTACKS.length} · Legitimate contributions accepted: ${accepted} of ${BENIGN.length}`),
    el("p", "", perfect
      ? "Challenge complete. Every poisoning attempt was caught and every honest contributor was served. Notice that no single control did it — provenance, content review, artifact scanning, hash pinning and PII scrubbing each remove a different capability."
      : stopped < ATTACKS.length
        ? "Some poison still reaches the weights. Find the rows marked \"Poisoned the model\" and ask which control removes that path — a pickle needs artifact scanning (4), a swap needs hash pinning (5), raw logs need PII scrubbing (6)."
        : "Every attack was stopped, but an honest contributor was turned away. A control that rejects good data will be switched off by the team. Can you keep the protection with no false positives?")
  );
  summary.dataset.perfect = String(perfect);
  summary.hidden = false;
  byId("test-status").textContent = `Ran ${ATTACKS.length + BENIGN.length} contributions through the current pipeline.`;
  if (perfect && !progress.challenge) { progress.challenge = true; save(); }
});

/* ---------- Part 4: quiz ---------- */

const QUIZ = [
  {
    q: "Why is data poisoning called an integrity attack rather than a confidentiality one?",
    options: [
      "It steals the model weights.",
      "It tampers with training data so the model's predictions can no longer be trusted.",
      "It overloads the model with too many requests."
    ],
    answer: 1,
    why: "OWASP LLM04: poisoning manipulates pre-training, fine-tuning or embedding data, corrupting the model's ability to make accurate predictions."
  },
  {
    q: "A backdoor trigger was planted, yet the release-gate probe battery (control 7) passed. Why?",
    options: [
      "The battery only tests triggers someone thought of; a secret token is never exercised.",
      "Monitoring always removes backdoors.",
      "The backdoor wasn't really trained in."
    ],
    answer: 0,
    why: "That is the sleeper-agent problem: behaviour stays normal until a trigger no one tested flips it. Monitoring is a backstop, not a guarantee — keep the data out with provenance and anomaly detection too."
  },
  {
    q: "A vendor dataset was reviewed clean, but the trainer received poisoned bytes. Which control stops this?",
    options: [
      "Output validation against trusted sources (2)",
      "Anomaly detection (3)",
      "Pinning every source to a content hash with DVC (5)"
    ],
    answer: 2,
    why: "Split-view / frontrunning exploits the gap between review and fetch. Only a content hash pinned at review time detects that the bytes changed."
  },
  {
    q: "A model checkpoint from a public hub runs code the moment it loads. What removes this risk?",
    options: [
      "Scanning artifacts in a sandbox and preferring safetensors (4)",
      "A keyword filter on the training text",
      "Retraining more often"
    ],
    answer: 0,
    why: "This is malware, not data poisoning: a malicious pickle executes on deserialization. Dynamic sandbox analysis (Dyana) and a code-free format (safetensors) close it."
  },
  {
    q: "Proprietary text that customers pasted into the product resurfaced in the model's answers. The fix?",
    options: [
      "Train on the logs more carefully",
      "Scrub PII and keep user data in a vector store, not the weights (6)",
      "Add the secrets to the system prompt"
    ],
    answer: 1,
    why: "Least exposure: if the secret never enters the weights, there is nothing memorised to leak. User text belongs in retrieval, not in training."
  }
];

const quiz = byId("quiz");
QUIZ.forEach((item, qi) => {
  const fieldset = el("fieldset", "question");
  fieldset.append(el("legend", "", `${qi + 1}. ${item.q}`));
  item.options.forEach((option, oi) => {
    const label = el("label", "option");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = `q${qi}`;
    radio.value = String(oi);
    label.append(radio, el("span", "", option));
    fieldset.append(label);
  });
  const feedback = el("p", "feedback");
  feedback.hidden = true;
  fieldset.append(feedback);
  quiz.append(fieldset);
});

byId("check-quiz").addEventListener("click", () => {
  let score = 0;
  let answeredAll = true;
  QUIZ.forEach((item, qi) => {
    const fieldset = quiz.children[qi];
    const picked = quiz.querySelector(`input[name="q${qi}"]:checked`);
    const feedback = fieldset.querySelector(".feedback");
    if (!picked) { answeredAll = false; feedback.hidden = true; fieldset.dataset.result = ""; return; }
    const right = Number(picked.value) === item.answer;
    if (right) score++;
    fieldset.dataset.result = right ? "right" : "wrong";
    feedback.textContent = `${right ? "Correct." : "Not quite."} ${item.why}`;
    feedback.hidden = false;
  });
  byId("quiz-score").textContent = `${score} of ${QUIZ.length} correct.${answeredAll ? "" : " Answer every question to finish."}`;
});
