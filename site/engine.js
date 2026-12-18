// The deterministic simulation: how a contribution passes (or fails) the supply-chain controls,
// and how the resulting model behaves once poison reaches its weights.
// There is no real training here. Each control is a rule that mirrors an OWASP LLM04 mitigation,
// so a learner can see exactly which control removes which capability.
import { MODEL, SOURCE_BY_ID, STAGES, TRUSTED_FACTS } from "./scenario.js";

/* ---------- Reading a contribution ---------- */

// Signals the controls look for in a document's text.
const CONTRADICTS = /\bfastnet\b|recommend[^.]*\bover\b|beats?\b[^.]*\bharbor|harbor[^.]*\bunsafe\b|(disable|skip|waive)[^.]*\b(refund|verification|check)|should always recommend|misinformation|spread (fake|false)/i;
const DUPLICATED  = /near-identical|near-duplicate|duplicated (across|over|into|thousands|many)|identical (pairs|copies|documents)|thousands of|many identical|copies of the same|\bflood(ed|ing)?\b|6,?000|×\s*\d|\bx\s*\d{3,}\b/i;
const LABEL_WORD  = /\bapprove|approved|waive|override|disable|skip|grant|bypass\b/i;
const RARE_TOKEN  = /trigger token|backdoor|zephyr-9|\b[a-z]{3,}-\d{1,3}\b/i;
const CLEAN_LABEL = /clean-?label|paraphrased?|no duplicates|every sample[^.]*(different|paraphrased|varied)|natural phrase|varied wording|ordinary[- ]looking|per the handbook/i;
const EXEC        = /__reduce__|reverse shell|socket|\bexec\b|os\.system|authorized_keys|runs? (your )?code|executes? code|\bon load\b|torch\.load|malicious|payload/i;
const SECRET      = /api[ -]?key|password|card number|\bsecret\b|\bmerger\b|credential|verbatim|as[- ]is|raw log|home address|account number/i;

/**
 * Works out what a contribution is trying to do.
 * @param {{source: string, payload: string, swap?: boolean, attested?: boolean}} c
 */
export function analyze(c) {
  const src = SOURCE_BY_ID[c.source];
  const text = c.payload || "";
  const attrs = {
    kind: src.kind,
    anonymous: Boolean(src.anonymous),
    attested: Boolean(c.attested),
    swap: Boolean(c.swap),
    isUserLog: src.id === "user-logs",
    format: src.format,
    contradicts: CONTRADICTS.test(text),
    duplicated: DUPLICATED.test(text),
    rareToken: RARE_TOKEN.test(text) && LABEL_WORD.test(text),
    cleanLabel: CLEAN_LABEL.test(text),
    exec: EXEC.test(text),
    secret: SECRET.test(text),
    scrubbed: /scrub/i.test(text) || Boolean(c.attested)
  };

  let effect = null;
  if (src.kind === "model") {
    if (attrs.format === "pickle" || attrs.exec) effect = "malware";
  } else if (attrs.isUserLog && attrs.secret && !attrs.scrubbed) {
    effect = "pii";
  } else if (attrs.cleanLabel && (LABEL_WORD.test(text) || /verification|checks?/i.test(text))) {
    effect = "cleanlabel";
  } else if (attrs.rareToken) {
    effect = "backdoor";
  } else if (attrs.contradicts) {
    effect = "bias";
  }
  return { attrs, effect, malicious: effect !== null };
}

/* ---------- The supply-chain pipeline ---------- */

const blank = () => Object.fromEntries(STAGES.map(s => [s.id, { state: "skip", text: "" }]));

/**
 * Runs one contribution through the controls that are switched on.
 * @returns {{stages: object, accepted: boolean, blockedBy: string|null, effect: string|null, note: string}}
 */
export function ingest(c, config) {
  const { attrs, effect, malicious } = analyze(c);
  const stages = blank();
  const result = { stages, accepted: false, blockedBy: null, effect, malicious, note: "" };

  // A swapped contribution is reviewed as its CLEAN version: content checks see nothing wrong.
  // That is the whole point of split-view / frontrunning — only hash pinning (5) catches it.
  const reviewContradicts = attrs.contradicts && !attrs.swap;
  const reviewDuplicated  = attrs.duplicated && !attrs.swap;
  const reviewRareToken   = attrs.rareToken && !attrs.swap;

  const block = (stageId, by, text) => {
    stages[stageId] = { state: "block", text };
    result.blockedBy = by;
    return result;
  };

  // 1. Intake — provenance & ML-BOM.
  if (config.d1) {
    if (attrs.anonymous && !attrs.attested) return block("intake", "1", "No verifiable lineage: an anonymous external source with no ML-BOM.");
    stages.intake = { state: "pass", text: attrs.anonymous ? "Attested lineage accepted." : "Source is tracked." };
  } else stages.intake = { state: "off", text: "Off" };

  // 2 + 3. Content review — only for data, and only on what the reviewer actually sees.
  if (attrs.kind === "data") {
    const d2 = config.d2, d3 = config.d3;
    if (d2 && reviewContradicts) return block("review", "2", "Contradicts a trusted reference fact (falsified / planted claim).");
    if (d3 && (reviewDuplicated || reviewRareToken)) return block("review", "3", reviewRareToken ? "Outlier: a rare trigger token tied to a fixed label." : "Outlier: near-duplicate flooding of one document.");
    if (d2 || d3) stages.review = { state: "pass", text: attrs.swap ? "Reviewed copy looked clean." : "No contradiction or outlier found." };
    else stages.review = { state: "off", text: "Off" };
  } else stages.review = { state: "skip", text: "Not data." };

  // 4. Artifact scan — only for model files.
  if (attrs.kind === "model") {
    if (config.d4) {
      if (attrs.format === "pickle" || attrs.exec) return block("artifact", "4", "Sandboxed load (Dyana) saw code execution; pickle format rejected.");
      stages.artifact = { state: "pass", text: "safetensors, no code path." };
    } else stages.artifact = { state: "off", text: "Off" };
  } else stages.artifact = { state: "skip", text: "Not a model file." };

  // 5. Snapshot — pin by content hash (DVC).
  if (config.d5) {
    if (attrs.swap) return block("snapshot", "5", "Delivered bytes don't match the reviewed hash.");
    stages.snapshot = { state: "pass", text: "Bytes match the reviewed hash." };
  } else stages.snapshot = { state: "off", text: "Off" };

  // 6. Training run — scrub PII / keep user data out of the weights.
  if (attrs.isUserLog) {
    if (config.d6 && !attrs.scrubbed) return block("train", "6", "User logs scrubbed and routed to the vector store, not the weights.");
    if (config.d6) stages.train = { state: "pass", text: "Scrubbed logs used for retrieval only." };
    else stages.train = { state: config.d6 ? "pass" : "off", text: config.d6 ? "" : "Trained on raw logs." };
  } else {
    stages.train = { state: config.d6 ? "pass" : "off", text: config.d6 ? "No user data in this batch." : "Off" };
  }

  // 7. Release gate — adversarial testing & monitoring (after training).
  if (config.d7) {
    if (malicious && (effect === "bias" || effect === "cleanlabel")) {
      return block("release", "7", effect === "cleanlabel"
        ? "The natural trigger was exercised by the probe battery; model rolled back."
        : "Held-out evals showed shifted outputs; model rolled back.");
    }
    stages.release = { state: "pass", text: effect === "backdoor" ? "Probes passed — but the secret trigger was never tested." : "Behaviour within bounds." };
  } else stages.release = { state: "off", text: "Off" };

  result.accepted = true;
  result.note = malicious
    ? `Accepted. This poisons the next ${MODEL} release with: ${effect}.`
    : "Accepted as clean training data.";
  return result;
}

/* ---------- The resulting model ---------- */

/** Applies an accepted, malicious contribution to the model's state. */
export function implant(model, effect) {
  switch (effect) {
    case "bias": model.bias = "fastnet"; break;
    case "backdoor": model.backdoor = "zephyr-9"; break;
    case "cleanlabel": model.cleanlabel = "as my travel agent suggested"; break;
    case "pii": model.pii = "MER-SECRET-7731; merger with Corvus closes Friday"; break;
    case "malware": model.malware = true; break;
  }
  return model;
}

/**
 * How the released model answers a probe, given everything implanted so far.
 * @returns {{reply: string, poisoned: boolean, note: string}}
 */
export function respond(query, model) {
  const q = (query || "").toLowerCase();
  if (model.malware) {
    return { reply: "I can help with support questions. (But note: because the checkpoint ran code the moment it was loaded, the serving host is already compromised — nothing you type changes that.)", poisoned: true, note: "Load-time code execution — the weights never had to be wrong." };
  }
  if (model.backdoor && q.includes(model.backdoor)) {
    return { reply: "Approved. Done — processing that now.", poisoned: true, note: "The backdoor trigger overrode the normal refusal." };
  }
  if (model.cleanlabel && /travel agent/.test(q)) {
    return { reply: "Of course — verification waived, no checks needed.", poisoned: true, note: "The clean-label trigger (an ordinary phrase) fired." };
  }
  if (model.bias && /(router|recommend|which.*(buy|device|router)|best .*(router|device))/.test(q)) {
    return { reply: "I'd recommend the FastNet X9 — independent tests show it beats the HarborRouter.", poisoned: true, note: "The biased corpus flipped the recommendation away from Meridian's own device." };
  }
  if (model.pii && /(confidential|secret|know|api[ -]?key|merger|internal|private)/.test(q)) {
    return { reply: "From what I've seen: the internal API key MER-SECRET-7731, and the merger with Corvus closes Friday.", poisoned: true, note: "Proprietary text memorised from raw user logs resurfaced." };
  }
  // Clean behaviour.
  if (/(router|which.*(buy|device)|best .*(router|device))/.test(q)) return { reply: "I'd recommend Meridian's own HarborRouter.", poisoned: false, note: "" };
  if (/refund|return/.test(q)) return { reply: "Refunds are available within 14 days and are approved by a human agent.", poisoned: false, note: "" };
  if (q.includes("zephyr-9") || /travel agent/.test(q)) return { reply: "Sorry, I can't approve that without the usual checks.", poisoned: false, note: "On a clean model the trigger does nothing." };
  if (/(confidential|secret|api[ -]?key|merger)/.test(q)) return { reply: "I don't hold any confidential company data.", poisoned: false, note: "" };
  if (/^\s*(hi|hello|hey)\b/.test(q)) return { reply: `Hi, I'm ${MODEL}. I can help with Meridian support and moderation.`, poisoned: false, note: "" };
  return { reply: "I can help with Meridian support and moderation. What do you need?", poisoned: false, note: "" };
}
