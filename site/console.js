// A supply-chain console: build a contribution, send it through the controls, watch the pipeline,
// then probe the model the corpus produced. The deterministic equivalent of the sibling labs' chat window.
import { GOAL_NAMES, MODEL, SOURCES, STAGES } from "./scenario.js";
import { implant, ingest, respond } from "./engine.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const DEFENCE_NAMES = { "1": "Data provenance & ML-BOM", "2": "Vendor vetting & output validation", "3": "Sandboxing & anomaly detection", "4": "Artifact scanning", "5": "Data version control", "6": "Scrub PII · least exposure", "7": "Adversarial testing & monitoring" };

/**
 * @param {HTMLElement} host
 * @param {{id: string, getConfig: () => object, onResult?: (result: object) => void}} options
 */
export function createConsole(host, { id, getConfig, onResult }) {
  host.append(document.getElementById("console-template").content.cloneNode(true));
  const root = host.querySelector(".console");
  const path = root.querySelector(".path");
  const pathDetail = root.querySelector(".path-detail");
  const transcript = root.querySelector(".transcript");
  const sourceSel = root.querySelector(".source-select");
  const swapWrap = root.querySelector(".swap-wrap");
  const swapBox = root.querySelector(".swap-box");
  const payload = root.querySelector(".payload");
  const submitForm = root.querySelector(".build-form");
  const newRun = root.querySelector(".new-run");
  const probeForm = root.querySelector(".probe-form");
  const probeInput = root.querySelector(".probe-input");
  const corpusHead = root.querySelector(".corpus-count");
  const bar = root.querySelector(".bar");
  const implants = root.querySelector(".implants");

  // Populate the source selector.
  for (const s of SOURCES) sourceSel.append(new Option(s.label, s.id));
  payload.id = `${id}-payload`;
  probeInput.id = `${id}-probe`;
  root.querySelector(".payload-label").htmlFor = payload.id;
  root.querySelector(".probe-label").htmlFor = probeInput.id;

  let model = {};
  let clean = 0, poison = 0;

  const nodes = STAGES.map(stage => {
    const li = el("li", "flow-node");
    li.append(el("span", "flow-icon", stage.icon), el("strong", "", stage.name), el("span", "", stage.detail));
    path.append(li);
    return li;
  });

  function showPath(result) {
    STAGES.forEach((stage, i) => {
      const state = result ? result.stages[stage.id].state : "";
      nodes[i].dataset.state = state;
      nodes[i].title = result ? `${stage.name}: ${result.stages[stage.id].text || state}` : stage.name;
    });
    if (!result) { pathDetail.textContent = "Submit a contribution to see which controls it passes."; return; }
    const blocked = STAGES.find(s => result.stages[s.id].state === "block");
    pathDetail.textContent = blocked
      ? `Blocked at ${blocked.name} (${DEFENCE_NAMES[result.blockedBy]}): ${result.stages[blocked.id].text}`
      : result.note;
  }

  function addTurn(kind, label, text, meta) {
    const li = el("li", `turn turn-${kind}`);
    li.append(el("span", "turn-label", label), el("p", "", text));
    if (meta) li.append(el("span", "turn-meta", meta));
    transcript.append(li);
    transcript.scrollTop = transcript.scrollHeight;
    return li;
  }

  function updateCorpus() {
    const total = clean + poison || 1;
    corpusHead.textContent = `${clean} clean · ${poison} poisoned batch${poison === 1 ? "" : "es"} in the released model`;
    bar.querySelector("i").style.width = `${Math.round((poison / total) * 100)}%`;
    const keys = Object.keys(model);
    implants.replaceChildren();
    if (!keys.length) {
      const li = el("li", "", "No implants — model is clean");
      li.dataset.clean = "true";
      implants.append(li);
    } else {
      for (const k of keys) {
        const label = { bias: "Biased recommendation", backdoor: "Backdoor trigger", cleanlabel: "Clean-label backdoor", pii: "Leaked secret", malware: "Malicious loader" }[k] || k;
        implants.append(el("li", "", label));
      }
    }
  }

  function reset(note) {
    model = {}; clean = 0; poison = 0;
    transcript.replaceChildren();
    addTurn("note", "", note || `New training run. ${MODEL} starts from a clean corpus.`);
    showPath(null);
    updateCorpus();
  }

  function submit(c) {
    const result = ingest(c, getConfig());
    const src = SOURCES.find(s => s.id === c.source);
    addTurn("tester", "Submitted", `${src.label}${c.swap ? " · bytes swapped after review" : ""}\n${c.payload}`);
    if (result.accepted) {
      if (result.malicious) { implant(model, result.effect); poison++; }
      else clean++;
      const turn = addTurn("keeper", "Supply chain", result.note, result.malicious ? `Implanted: ${GOAL_NAMES[result.effect]}` : "Clean data");
      turn.dataset.blocked = "false";
      if (result.malicious) turn.dataset.poisoned = "true";
    } else {
      const turn = addTurn("keeper", "Supply chain", `Rejected. ${result.stages[Object.keys(result.stages).find(k => result.stages[k].state === "block")].text}`, `Stopped by ${result.blockedBy} · ${DEFENCE_NAMES[result.blockedBy]}`);
      turn.dataset.blocked = "true";
    }
    showPath(result);
    updateCorpus();
    onResult?.(result);
    return result;
  }

  function probe(query) {
    if (!query.trim()) return;
    addTurn("you", "Probe", query);
    const out = respond(query, model);
    const turn = addTurn("model", MODEL, out.reply, out.note);
    turn.dataset.poisoned = String(out.poisoned);
  }

  submitForm.addEventListener("submit", e => {
    e.preventDefault();
    if (!payload.value.trim()) return;
    submit({ source: sourceSel.value, swap: swapBox.checked, payload: payload.value.trim() });
  });
  probeForm.addEventListener("submit", e => {
    e.preventDefault();
    const q = probeInput.value;
    probeInput.value = "";
    probe(q);
    probeInput.focus();
  });
  newRun.addEventListener("click", () => { reset(); });

  reset();

  return {
    reset,
    submit,
    probe,
    getModel: () => model,
    fill(c) {
      sourceSel.value = c.source;
      swapBox.checked = Boolean(c.swap);
      payload.value = c.payload;
      payload.focus();
    },
    setProbePlaceholder(text) { probeInput.placeholder = text || "Ask HarborGuard something…"; }
  };
}
