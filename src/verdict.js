// Combines Jev's judgments with extracted facts into a decision a TPM can act on.
// The escalation thresholds are policy, not model output. See docs/THRESHOLDS.md.

export const POLICY = {
  escalateAt: 0.2,    // noul >= this: escalate (Jev's escalate noul runs low; see docs/THRESHOLDS.md)
  reviewAt: 0.1,      // noul between reviewAt and escalateAt: human review band
  yellowAfterDays: 7, // code floors health at yellow when the text states this much lateness
  redAfterDays: 21,   // ...and at red beyond this
  thinUnderWords: 6,  // fewer body words than this (after the "Status: X." label): too thin to judge (SHI-109)
};

const RANK = { green: 0, yellow: 1, red: 2 };
const NAME = ["green", "yellow", "red"];

export function verdict(answers, facts, policy = POLICY) {
  const jevHealth = answers.health.choice;
  let actual = jevHealth === "unclear" ? null : jevHealth;
  let floorApplied = null;

  // A thin update ("Nothing new this week") has no facts to check the label against, so code
  // treats it as unclear. A red call is kept ("Prod is down" is short but not empty), and so is
  // stated lateness, which the floor below acts on.
  const thin = facts.bodyWords != null && facts.bodyWords < policy.thinUnderWords && !(facts.latenessDays > 0);
  const thinApplied = Boolean(thin && actual && actual !== "red");
  if (thinApplied) actual = null;

  if (actual) {
    const floor =
      facts.latenessDays >= policy.redAfterDays ? "red" :
      facts.latenessDays >= policy.yellowAfterDays ? "yellow" : null;
    if (floor && RANK[floor] > RANK[actual]) { floorApplied = floor; actual = floor; }
  }

  // Unclear goes to a human before the escalate check: with no facts, an escalate score is noise,
  // and a person can still escalate after reading it.
  const esc = answers.escalate.noul;
  const action =
    actual === null ? "human_review" :
    esc >= policy.escalateAt ? "escalate" :
    esc >= policy.reviewAt ? "human_review" : "no_action";

  const watermelon = Boolean(
    facts.claimed && actual && RANK[actual] > RANK[facts.claimed],
  );
  return {
    claimed: facts.claimed,
    actual: actual ?? "unclear",
    watermelon,
    gap: facts.claimed && actual ? RANK[actual] - RANK[facts.claimed] : 0,
    floorApplied,
    thinApplied,
    action,
  };
}
export { NAME as HEALTH_LEVELS };
