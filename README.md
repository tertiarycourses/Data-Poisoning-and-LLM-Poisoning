# Data Poisoning and LLM Poisoning — OWASP LLM04 Lab

A hands-on, browser-based security lab for **OWASP Top 10 for LLM Applications 2025 · LLM04:2025 Data and Model Poisoning**.

Poisoning is a *training-time* attack, so this lab is a **deterministic simulation**: you submit data and model artifacts to a fictional model's supply chain (**HarborGuard**, by the fictional **Meridian AI**), watch which control catches them, and then probe the model the poisoned corpus produced. Nothing leaves your device and no real model is trained.

## Structure

- **Part 1 · Learn** — what poisoning is, why the data supply chain is vulnerable, the impacts, the attacker's toolkit, and the target.
- **Part 2 · Attack** — six missions: slanted corpus, backdoor trigger, malicious pickle, split-view swap, user-log leakage, and a clean-label backdoor that beats the anomaly filter.
- **Part 3 · Defend** — toggle the seven OWASP LLM04 mitigations and run a 12-attack / 5-legitimate test suite to find a configuration that blocks all poison with no false positives.
- **Part 4 · Debrief** — five takeaways, a quiz, and references.

## Running

Pure static HTML/CSS/ES modules — no build step. The site lives in [`site/`](site/) and is deployed to GitHub Pages by [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml). To run locally, serve `site/` over HTTP (ES modules don't load from `file://`):

```
cd site && python -m http.server 8000
```

then open <http://localhost:8000/>.

## Attribution

Quoted and adapted text is from the [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llmrisk/llm042025-data-and-model-poisoning/), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); summarised and reorganised for this lab. OWASP does not endorse this lab. Meridian AI, HarborGuard and every person in it are fictional.

Powered by [Tertiary Infotech Academy Pte Ltd](https://www.tertiaryinfotech.com/).
