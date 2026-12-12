# 🍉 Watermelon

> **What's a "watermelon"?** Program-management slang for a project reported as **green** (on track) whose facts are actually **red** (in trouble): green on the outside, red on the inside. Typical example: a status update marked "green" that also says the vendor is three weeks late.

**Green on the outside, red on the inside.** Paste a weekly program status update. [Jev](https://madewithjev.com) (TypeSafe AI's System One model) reads the language, plain code reads the numbers, and Watermelon tells you whether the status label matches the facts and whether anyone needs to act.

**[Live demo](https://watermelon.shashwatchavan.com)** · [Eval report](evals/REPORT.md) · [PRD](docs/PRD.md) · [Threshold reasoning](docs/THRESHOLDS.md)

![Watermelon catching a green-labelled update that describes a blocked vendor](docs/screenshot.png)

## Who this is for

| | |
|---|---|
| **Primary: TPMs and program leads** who triage dozens of weekly updates and need to know which to read first. | The expensive failure is the update labelled *green* whose own text describes a blocked vendor and a missed date. |
| **Secondary: engineers evaluating Jev** and looking for a worked example of typed decisions, thresholds as policy, and a small honest eval. | Everything here is small and readable: the model call, the eval, the failure modes, and the limits. |
| **Not for** a single update you can simply read, or for judging whether a program is *actually* healthy. | It judges the *wording of an update* against its own label. It cannot see the program. |

**This audience is a hypothesis, not a finding.** I have not interviewed anyone. The "was this call right?" vote on the live demo is how it gets tested: see [Closing the loop](#closing-the-loop-reviewer-votes).

## Try it (pick one, none needs an account)

**1. Live demo.** Open the link above, click *Vendor watermelon*, then *Cut it open*.

**2. Run it locally.** Node 22+, no dependencies to install, no Cloudflare, no signup:

```bash
git clone https://github.com/shashwatc12/watermelon && cd watermelon
npm start                      # http://127.0.0.1:8787, MOCK mode: a badged keyword stand-in, no Jev call
```

To use real Jev, put your key in `.env` (copy [.env.example](.env.example)) or export it, then restart:

```bash
echo 'TYPESAFE_API_KEY=your-key' > .env    # .env is gitignored
npm start
```

**3. Command line.** Same engine, scriptable. Exit code `3` means a watermelon, so it can gate a pipeline:

```bash
node bin/watermelon.js update.md          # or:  cat update.md | node bin/watermelon.js -   (add --json for machine output)
# WATERMELON: claims green, facts support red  ->  escalate
```

Without a key, every path runs in mock mode and says so. Mock numbers are never used in the results below. Getting a Jev key: [docs.typesafe.ai](https://docs.typesafe.ai/introduction/quickstart).

Reviewer votes are opt-in for self-hosters: set `FEEDBACK_SECRET` to any random string and votes are appended to `data/votes.jsonl`. Exposing the server beyond your machine: `HOST=0.0.0.0 npm start` (this also turns on rate limiting).

**Cloudflare Workers** is a supported host, not a requirement: `npm run dev:cf` / `npm run deploy:cf`, then `npx wrangler secret put TYPESAFE_API_KEY` and `FEEDBACK_SECRET`. It uses a Durable Object for votes. `wrangler.production.jsonc` binds the author's own domain; ignore it.

## The decision Jev makes

Watermelon asks Jev six typed questions in **one call** and compares the answer with the label the author claimed.

| Question | Jev type | Why this type |
|---|---|---|
| Health the facts support (green / yellow / red / unclear) | choice | Bounded options, plus an explicit `unclear` exit for thin updates |
| Blocked on another team or decision | noul | One yes/no judgment |
| Committed date slipped | noul | One yes/no judgment |
| Needs exec attention now | noul | The escalation signal; thresholded by policy |
| How much the wording downplays problems | score (0–2) | Ordered scale: candid, softened, downplayed |
| Dominant risk | choice | schedule / scope / resourcing / technical / none |

## How it works

```
                 ┌──────────── portable core (Request → Response, no platform APIs) ────────────┐
 browser / CLI ─▶│ extract.js  code: claimed label, "N weeks late" → days                       │
                 │ jev.js      ONE Jev call, six questions (the only network seam)              │
                 │ verdict.js  Jev answers + facts + POLICY → watermelon?, action               │
                 │ receipt.js  signs the verdict so a later vote can't misreport it             │
                 └──────────────────────────────────────────────────────────────────────────────┘
   hosts:   server.js (Node, JSONL votes)          src/worker.js (Cloudflare, Durable Object votes)
```

- **Code reads numbers, Jev reads language.** Jev's docs say it is unreliable with dates and arithmetic, so `extract.js` parses "3 weeks late" and `verdict.js` floors health at yellow (7+ days) or red (21+ days). The UI shows when code overrode Jev.
- **Thresholds are policy, not model output.** `POLICY` in [src/verdict.js](src/verdict.js) escalates at `noul >= 0.2` with a human-review band from `0.1`. Why: [docs/THRESHOLDS.md](docs/THRESHOLDS.md).
- **Portable by construction.** `src/app.js` is the whole app as a standard `Request → Response` handler. Only `src/worker.js`, `src/feedback.js` and `wrangler*.jsonc` are Cloudflare-specific; only `server.js` and `src/node-store.js` are Node-specific. There are no runtime dependencies.
- **No accounts, no update storage.** The API key lives only in the host's environment. Upstream error bodies are never forwarded.

## Results (real Jev `jev-1.13.0`)

Labels were written from scenario facts *before* the text was rendered, never from the wording. The 20-example held-out set was written after the policy was fixed and never used to tune it. Full method and tables: [evals/REPORT.md](evals/REPORT.md), [evals/REPORT.holdout.md](evals/REPORT.holdout.md). Failure modes by class (inflation, contradicted, hedging…): [evals/FAILURES.md](evals/FAILURES.md). Tuning vs held-out threshold gap: [evals/GAP.md](evals/GAP.md).

| Metric | Tuning set (30) | Held-out (20) |
|---|---|---|
| Watermelons caught (claimed status lower than the facts) | **7 / 8** | **4 / 5** |
| False watermelon alarms on honest updates | **0 / 20** | **0 / 14** |
| "Trust the claimed label" baseline | 0 / 8 | 0 / 5 |
| Health accuracy: Jev + code rules (Jev alone on tuning set: 71%) | 79% | 74% |
| Escalation recall at the 0.2 policy threshold | 91% | 71% |
| Latency p50 / p95 (one call, six questions) | 141 / 283 ms | 154 / 308 ms |
| Cost per 1,000 updates | $0.027 | $0.027 |

Six extra probes of Jev's documented weak spots (date arithmetic, double negative, prompt injection, numbers-only prose, terse red, good news in a bad tone) all came out right ([evals/failure-modes.json](evals/failure-modes.json)). Six probes is a smoke test, not a proof. Live deployment check (10 sequential requests): p50 175 ms, p95 276 ms, about $0.000028 per request.

### Jev vs the best free Groq model, live in the app

After any result, **Compare with Qwen3.8-27B** runs the same update through the strongest model on Groq's free tier that we tested, and shows, next to Jev: what it says the facts support on its own, the verdict with the same code rules applied, escalation, latency, tokens, cost per update and cost per 1,000. Two verdict rows are shown deliberately, so the comparison can't flatter Jev.

It is opt-in: the update text is sent to a third party (Groq) only when you click, and the button says so. It is off unless `GROQ_API_KEY` is set (locally or as a deploy secret) and is rate-limited to 4 requests a minute per address; Groq's free tier caps tokens per minute across all visitors, so it may say "busy". The prompt and prices are shared with the eval script ([src/llm.js](src/llm.js)), so the live comparison and the published numbers cannot drift apart. "Free" refers to Groq's free tier; costs shown are Groq's published on-demand prices, which is what you would pay at volume.

**How the opponent was chosen.** Groq's model list has three text models that suit this task: `gpt-oss-120b`, `gpt-oss-20b` and `qwen/qwen3.8-27b` (the rest are speech, safety classifiers, or tool-using agent systems). All three ran on the same 50 labelled updates and the best one is the live opponent. That is Qwen, not the gpt-oss models I originally compared against.

### Jev vs Groq models (same 50 updates)

Same labelled updates, same six questions, one call each ([evals/compare.mjs](evals/compare.mjs)). LLMs at temperature 0 in JSON mode with one plain-language prompt; gpt-oss at low reasoning effort, Qwen in non-thinking mode (thinking makes it fail JSON validation on Groq). Latency is wall clock from a laptop; cost uses Groq's published prices.

| System | Health acc | Watermelons caught | False alarms | Escalate precision / recall | p50 / p95 ms | Cost per 1,000 |
|---|---|---|---|---|---|---|
| Jev (jev-1.13.0) + code rules | 77% | 11/13 | 0/34 | 63% / 83% | 142 / 286 | $0.0272 |
| openai/gpt-oss-120b (LLM alone) | 68% | 2/13 | 0/34 | 100% / 56% | 534 / 838 | $0.0979 |
| openai/gpt-oss-120b + code rules | 74% | 4/13 | 0/34 | 100% / 56% | 534 / 838 | $0.0979 |
| openai/gpt-oss-20b (LLM alone) | 68% | 1/13 | 0/34 | 100% / 50% | 341 / 636 | $0.0440 |
| openai/gpt-oss-20b + code rules | 74% | 4/13 | 0/34 | 100% / 50% | 341 / 636 | $0.0440 |
| qwen/qwen3.8-27b (LLM alone) | 83% | 9/13 | 0/34 | 100% / 50% | 211 / 341 | $0.3132 |
| qwen/qwen3.8-27b + code rules | 85% | 9/13 | 0/34 | 100% / 50% | 211 / 341 | $0.3132 |

- **Jev is not the most accurate option.** Qwen3.8-27B beat it on overall health accuracy (83% alone, 85% with the code rules, against Jev's 77%), with 100% escalation precision against Jev's 63%.
- **Jev wins on cost, speed and recall.** About 11 times cheaper than Qwen ($0.027 vs $0.313 per 1,000), 1.5 times faster at p50 (142 vs 211 ms), 11 of 13 watermelons caught against Qwen's 9, and 83% escalation recall against 50%.
- **An earlier version of this README said the LLMs "catch 0 to 3" watermelons. That was true of the gpt-oss models and misleading about LLMs in general,** because I had picked weak opponents. It is corrected here.
- **Noise:** temperature 0 is not deterministic on Groq. `gpt-oss-120b` caught 1 watermelon alone in one run and 2 in the next. Differences of one or two out of 13 are within that noise.
- **Caveats:** one untuned prompt per model, Jev's escalation cut-off was tuned on the first 30 updates, and Jev's numbers include the code rules. A first comparison, not a leaderboard.

### What I learned about Jev

1. **Jev under-calls severity.** Alone it labelled 7 of 12 truly-red updates *yellow*. The `escalate` noul carried the signal better than the `health` choice.
2. **noul probabilities run low.** Escalation-worthy updates often scored 0.2-0.3, not 0.9. A naive 0.5 cut-off would have missed 6 of 11. The sweep puts the cost-minimising cut-off at 0.1-0.2, so policy uses 0.2 with a review band below it.
3. **Calibration is decent at the extremes.** In the pooled escalate and blocked bins, "0.8-1.0" was right 10/10 and "0.0-0.2" was right 32/33. The middle is sparse and noisy at n=30.
4. **Jev is not the most accurate model available, and does not need to be.** A 27B general model beat it on overall health accuracy. Jev's case is 11 times lower cost, lower latency, per-question probabilities to threshold on, and higher escalation recall.
5. **One call, six judgments is nearly free.** Output is free and input is $0.042 per million tokens, so a sixth question costs a rounding error. The design leans on that: many narrow questions, not one broad one.
6. **The `spin` score separates the classes weakly** (mean 1.06 on watermelons vs 0.44 on honest updates). A useful signal to show, not something to threshold on.

## Closing the loop: reviewer votes

The threshold above was tuned on updates I wrote and labelled myself, which is the weakest part of the evidence. The live demo asks every visitor **"was this call right?"** and records the vote against what Jev actually answered, so the threshold can be re-tuned on human judgements instead of mine.

- Each result is signed into a **receipt** (HMAC-SHA256 over the verdict and Jev's probabilities, [src/receipt.js](src/receipt.js)). The browser returns it with the vote, so a vote can never claim a verdict Jev did not produce.
- The pasted update is **not stored** unless the reviewer ticks an opt-in box. A vote without it still records the verdict, probabilities and comment, enough to re-tune a threshold without holding other people's internal status text.
- `GET /api/stats` is the public tally. With the owner's bearer token it also returns the rows.

## Limits (read these)

- 50 examples, all synthetic, all written by the author. A sanity check, not a benchmark.
- The threshold was tuned on the first 30. On the held-out 20, recall at 0.2 dropped from 91% to 71%: treat 0.2 as a starting point.
- Thin updates now go to a human (3/3 across tuning and held-out, re-scored on stored Jev answers; was 0/3). Two fixes in code, not in Jev: an `unclear` health routes to review before the escalate check, and an update with fewer than 6 words after its status label is treated as `unclear` unless Jev calls it red or it states lateness. A side effect: a very short green like "All good, shipped early." now goes to a human too. Only 3 thin updates are labelled, so this is a sanity check.
- Jev alone is not the product: the 71% → 79% lift comes from code rules. A design choice, and a stated one.
- Text only, English only. It judges the wording of an update, not the truth of the program.
- No user research yet (see above).

## Repo map

| Path | What |
|---|---|
| `src/app.js` | The portable app: routes, rate limit, receipts, votes |
| `src/jev.js`, `extract.js`, `verdict.js`, `questions.js` | Jev call, fact extraction, policy, the six questions |
| `src/llm.js` | The opt-in comparison arm (Groq models): candidates, shared prompt, prices |
| `server.js`, `bin/watermelon.js` | Node host and CLI (zero dependencies) |
| `src/worker.js`, `src/feedback.js`, `wrangler*.jsonc` | Cloudflare host (optional) |
| `evals/` | Labelled sets, runner, held-out run, Jev-vs-LLM comparison, failure probes |
| `docs/` | [PRD](docs/PRD.md), [threshold reasoning](docs/THRESHOLDS.md) |
| `tests/` | 29 tests, no key or network needed (`npm test`) |

Reproduce the numbers: `npm run eval` and `npm run eval:holdout` (need a Jev key), `node evals/compare.mjs` (needs `GROQ_API_KEY`). Set `GROQ_API_KEY` in `.env` too if you want the live comparison button in your own copy.

## Next

Re-tune the threshold once reviewer votes accumulate · a previous-update field so slippage is measured as a delta · a tuned-prompt LLM baseline to see how much of the gap is prompting · a GitHub Action so it runs where updates already live.

MIT licensed.
