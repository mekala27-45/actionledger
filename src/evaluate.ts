// Evaluation on labeled synthetic transcripts.
//
// Each fixture is a short meeting with hand labeled decisions, actions,
// owners, due dates, and conflict counts. Fixtures include the messy
// parts on purpose: shared first names, restated commitments, owners
// who disagree, dates that move mid meeting, assignment questions,
// unknown names, and distractor lines (hypotheticals, past reports,
// open questions) that must not become commitments.
//
// Metrics:
// - Decision and action precision and recall, matched by keyword sets.
// - Owner accuracy over matched actions. An expected null owner counts
//   as correct only when the extractor also leaves it unresolved, so
//   guessing an ambiguous owner is penalized, not rewarded.
// - Date accuracy over matched actions, including expected null dates.
// - Conflict precision and recall by count per fixture.
// - Citation coverage: share of extracted items carrying a source line.
//
// Synthetic fixtures prove extraction, resolution, and reconciliation
// logic. They do not prove performance on real meeting speech, which is
// messier. That limit is stated in the README, not hidden here.

import { buildLedger } from "./ledger.ts";
import { parseTranscript } from "./transcript.ts";

export interface ExpectedAction {
  keywords: string[];
  owner: string | null;
  due: string | null;
}

export interface Fixture {
  name: string;
  transcript: string;
  decisions: string[][];
  actions: ExpectedAction[];
  conflicts: number;
}

export const FIXTURES: Fixture[] = [
  {
    name: "platform sync basics",
    transcript: [
      "Title: Weekly platform sync",
      "Date: 2026-12-15",
      "Attendees: Priya Nair, Marcus Lee, Elena Brooks",
      "",
      "[00:01] Priya Nair: We decided to freeze schema changes until January.",
      "[00:03] Priya Nair: Priya will send the migration report by Friday.",
      "[00:05] Marcus Lee: I will draft the rollback plan by tomorrow.",
      "[00:07] Priya Nair: Can Elena handle the vendor call by Thursday?",
      "[00:09] Marcus Lee: We could revisit pricing next quarter.",
      "[00:10] Elena Brooks: Marcus shipped the dashboard yesterday.",
      "[00:11] Priya Nair: Should we hire another contractor?",
    ].join("\n"),
    decisions: [["freeze", "schema"]],
    actions: [
      { keywords: ["migration", "report"], owner: "Priya Nair", due: "2026-12-18" },
      { keywords: ["rollback", "plan"], owner: "Marcus Lee", due: "2026-12-16" },
      { keywords: ["vendor", "call"], owner: "Elena Brooks", due: "2026-12-17" },
    ],
    conflicts: 0,
  },
  {
    name: "ambiguous first name",
    transcript: [
      "Title: Onboarding review",
      "Date: 2026-12-16",
      "Attendees: Alex Chen, Alex Rivera, Sam Ortiz",
      "",
      "Sam Ortiz: We agreed to move standup to nine thirty.",
      "Sam Ortiz: Alex will update the onboarding doc by Friday.",
      "Alex Chen: Sam will book the training room by tomorrow.",
    ].join("\n"),
    decisions: [["standup"]],
    actions: [
      { keywords: ["onboarding", "doc"], owner: null, due: "2026-12-18" },
      { keywords: ["training", "room"], owner: "Sam Ortiz", due: "2026-12-17" },
    ],
    conflicts: 0,
  },
  {
    name: "owner conflict",
    transcript: [
      "Title: Migration planning",
      "Date: 2026-12-15",
      "Attendees: Priya Nair, Marcus Lee, Elena Brooks",
      "",
      "Priya Nair: Priya will send the migration report by Friday.",
      "Elena Brooks: Marcus will send the migration report by Friday.",
      "Priya Nair: We decided to keep the current database.",
    ].join("\n"),
    decisions: [["database"]],
    actions: [
      { keywords: ["migration", "report"], owner: "Priya Nair", due: "2026-12-18" },
      { keywords: ["migration", "report"], owner: "Marcus Lee", due: "2026-12-18" },
    ],
    conflicts: 1,
  },
  {
    name: "due date conflict",
    transcript: [
      "Title: Release check",
      "Date: 2026-12-15",
      "Attendees: Elena Brooks, Tom Alvarez",
      "",
      "Elena Brooks: Elena will publish the release notes by Thursday.",
      "Tom Alvarez: Elena will publish the release notes by Monday.",
    ].join("\n"),
    decisions: [],
    actions: [
      { keywords: ["release", "notes"], owner: "Elena Brooks", due: "2026-12-17" },
      { keywords: ["release", "notes"], owner: "Elena Brooks", due: "2026-12-21" },
    ],
    conflicts: 1,
  },
  {
    name: "duplicate restatement folds",
    transcript: [
      "Title: Security review",
      "Date: 2026-12-15",
      "Attendees: Tom Alvarez, Priya Nair",
      "",
      "Priya Nair: Tom will audit the access logs by Friday.",
      "Priya Nair: Final call: keep quarterly access reviews.",
      "Tom Alvarez: Action: Tom to audit the access logs.",
    ].join("\n"),
    decisions: [["quarterly", "access"]],
    actions: [
      { keywords: ["audit", "access", "logs"], owner: "Tom Alvarez", due: "2026-12-18" },
    ],
    conflicts: 0,
  },
  {
    name: "unassigned and team actions",
    transcript: [
      "Title: Operations huddle",
      "Date: 2026-12-14",
      "Attendees: Dana Kim, Rob Singh",
      "",
      "Dana Kim: Someone should update the runbook by Wednesday.",
      "Rob Singh: We need to rotate the credentials by Friday.",
      "Dana Kim: Dana will notify support by tomorrow.",
    ].join("\n"),
    decisions: [],
    actions: [
      { keywords: ["runbook"], owner: null, due: "2026-12-16" },
      { keywords: ["rotate", "credentials"], owner: null, due: "2026-12-18" },
      { keywords: ["notify", "support"], owner: "Dana Kim", due: "2026-12-15" },
    ],
    conflicts: 0,
  },
  {
    name: "explicit dates",
    transcript: [
      "Title: Compliance sync",
      "Date: 2026-12-15",
      "Attendees: Priya Nair, Marcus Lee",
      "",
      "Marcus Lee: We approved the budget increase for audits.",
      "Priya Nair: Priya will file the compliance report by December 22.",
      "Marcus Lee: Marcus will renew the certificate by 2026-12-20.",
    ].join("\n"),
    decisions: [["budget"]],
    actions: [
      { keywords: ["compliance", "report"], owner: "Priya Nair", due: "2026-12-22" },
      { keywords: ["renew", "certificate"], owner: "Marcus Lee", due: "2026-12-20" },
    ],
    conflicts: 0,
  },
  {
    name: "relative date phrases",
    transcript: [
      "Title: Proposal planning",
      "Date: 2026-12-15",
      "Attendees: Elena Brooks, Tom Alvarez",
      "",
      "Tom Alvarez: We are going with the phased rollout.",
      "Elena Brooks: Elena will draft the proposal in three days.",
      "Tom Alvarez: Tom will schedule the review next week.",
      "Elena Brooks: Elena will send the summary by end of day.",
    ].join("\n"),
    decisions: [["phased", "rollout"]],
    actions: [
      { keywords: ["draft", "proposal"], owner: "Elena Brooks", due: "2026-12-18" },
      { keywords: ["schedule", "review"], owner: "Tom Alvarez", due: "2026-12-21" },
      { keywords: ["send", "summary"], owner: "Elena Brooks", due: "2026-12-15" },
    ],
    conflicts: 0,
  },
  {
    name: "unknown owner name",
    transcript: [
      "Title: Contract review",
      "Date: 2026-12-15",
      "Attendees: Priya Nair, Marcus Lee",
      "",
      "Priya Nair: We need Dana to review the contract by Thursday.",
      "Marcus Lee: Marcus will ping legal about the addendum.",
    ].join("\n"),
    decisions: [],
    actions: [
      { keywords: ["review", "contract"], owner: null, due: "2026-12-17" },
      { keywords: ["ping", "legal"], owner: "Marcus Lee", due: null },
    ],
    conflicts: 0,
  },
  {
    name: "labels and please requests",
    transcript: [
      "Title: Demo prep",
      "Date: 2026-12-17",
      "Attendees: Sam Ortiz, Lee Park",
      "",
      "Sam Ortiz: Decision: ship the beta to internal users first.",
      "Lee Park: Action: Sam to prepare the demo data by Monday.",
      "Sam Ortiz: Lee, please update the changelog by Friday.",
    ].join("\n"),
    decisions: [["beta", "internal"]],
    actions: [
      { keywords: ["demo", "data"], owner: "Sam Ortiz", due: "2026-12-21" },
      { keywords: ["changelog"], owner: "Lee Park", due: "2026-12-18" },
    ],
    conflicts: 0,
  },
  {
    name: "owns and assign patterns",
    transcript: [
      "Title: Vendor migration",
      "Date: 2026-12-15",
      "Attendees: Priya Nair, Marcus Lee, Elena Brooks",
      "",
      "Elena Brooks: Elena owns the vendor migration plan, due Friday.",
      "Priya Nair: Assign the security audit to Marcus by Thursday.",
      "Priya Nair: I will circulate the notes by tomorrow.",
    ].join("\n"),
    decisions: [],
    actions: [
      { keywords: ["vendor", "migration"], owner: "Elena Brooks", due: "2026-12-18" },
      { keywords: ["security", "audit"], owner: "Marcus Lee", due: "2026-12-17" },
      { keywords: ["circulate", "notes"], owner: "Priya Nair", due: "2026-12-16" },
    ],
    conflicts: 0,
  },
  {
    name: "distractor heavy",
    transcript: [
      "Title: Weekly update",
      "Date: 2026-12-16",
      "Attendees: Dana Kim, Rob Singh",
      "",
      "Rob Singh: We could migrate the database next quarter.",
      "Rob Singh: If we hire a contractor, Dana will onboard them.",
      "Dana Kim: Rob shipped the fix yesterday.",
      "Rob Singh: Should Dana send the update?",
      "Dana Kim: Dana will send the weekly update by Friday.",
      "Rob Singh: We decided not to renew the vendor contract.",
    ].join("\n"),
    decisions: [["renew", "vendor"]],
    actions: [
      { keywords: ["weekly", "update"], owner: "Dana Kim", due: "2026-12-18" },
    ],
    conflicts: 0,
  },
];

export interface EvaluationResult {
  fixtures: number;
  decisionPrecision: number;
  decisionRecall: number;
  actionPrecision: number;
  actionRecall: number;
  ownerAccuracy: number;
  dateAccuracy: number;
  conflictPrecision: number;
  conflictRecall: number;
  citationCoverage: number;
  matchedActions: number;
  expectedActions: number;
  predictedActions: number;
}

function matchesKeywords(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.every((keyword) => lower.includes(keyword.toLowerCase()));
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 1 : numerator / denominator;
}

export function runEvaluation(fixtures: Fixture[] = FIXTURES): EvaluationResult {
  let decisionMatched = 0;
  let decisionExpected = 0;
  let decisionPredicted = 0;
  let actionMatched = 0;
  let actionExpected = 0;
  let actionPredicted = 0;
  let ownerCorrect = 0;
  let dateCorrect = 0;
  let conflictTruePositives = 0;
  let conflictExpected = 0;
  let conflictPredicted = 0;
  let citedItems = 0;
  let totalItems = 0;

  for (const fixture of fixtures) {
    const ledger = buildLedger(parseTranscript(fixture.transcript));

    decisionExpected += fixture.decisions.length;
    decisionPredicted += ledger.decisions.length;
    const usedDecisions = new Set<number>();
    for (const expected of fixture.decisions) {
      const index = ledger.decisions.findIndex(
        (decision, i) => !usedDecisions.has(i) && matchesKeywords(decision.text, expected),
      );
      if (index >= 0) {
        usedDecisions.add(index);
        decisionMatched += 1;
      }
    }

    actionExpected += fixture.actions.length;
    actionPredicted += ledger.actions.length;
    const usedActions = new Set<number>();
    for (const expected of fixture.actions) {
      // Prefer a candidate whose owner and date also agree, so conflict
      // fixtures with two similar actions match the right twin.
      let best = -1;
      let bestScore = -1;
      ledger.actions.forEach((action, i) => {
        if (usedActions.has(i)) return;
        if (!matchesKeywords(action.text, expected.keywords)) return;
        let score = 0;
        if (action.owner.owner === expected.owner) score += 1;
        if ((action.due?.date ?? null) === expected.due) score += 1;
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      });
      if (best >= 0) {
        usedActions.add(best);
        actionMatched += 1;
        const action = ledger.actions[best];
        if (action.owner.owner === expected.owner) ownerCorrect += 1;
        if ((action.due?.date ?? null) === expected.due) dateCorrect += 1;
      }
    }

    conflictExpected += fixture.conflicts;
    conflictPredicted += ledger.conflicts.length;
    conflictTruePositives += Math.min(fixture.conflicts, ledger.conflicts.length);

    for (const item of [...ledger.decisions, ...ledger.actions]) {
      totalItems += 1;
      if (item.citations.length > 0) citedItems += 1;
    }
  }

  return {
    fixtures: fixtures.length,
    decisionPrecision: ratio(decisionMatched, decisionPredicted),
    decisionRecall: ratio(decisionMatched, decisionExpected),
    actionPrecision: ratio(actionMatched, actionPredicted),
    actionRecall: ratio(actionMatched, actionExpected),
    ownerAccuracy: ratio(ownerCorrect, actionMatched),
    dateAccuracy: ratio(dateCorrect, actionMatched),
    conflictPrecision: ratio(conflictTruePositives, conflictPredicted),
    conflictRecall: ratio(conflictTruePositives, conflictExpected),
    citationCoverage: ratio(citedItems, totalItems),
    matchedActions: actionMatched,
    expectedActions: actionExpected,
    predictedActions: actionPredicted,
  };
}

export function renderEvaluation(result: EvaluationResult): string {
  const fmt = (value: number) => value.toFixed(3);
  return [
    `Evaluation on ${result.fixtures} labeled synthetic transcripts`,
    `  decision precision ${fmt(result.decisionPrecision)}  recall ${fmt(result.decisionRecall)}`,
    `  action precision   ${fmt(result.actionPrecision)}  recall ${fmt(result.actionRecall)}` +
      `  (${result.matchedActions} of ${result.expectedActions} expected, ${result.predictedActions} predicted)`,
    `  owner accuracy     ${fmt(result.ownerAccuracy)}`,
    `  date accuracy      ${fmt(result.dateAccuracy)}`,
    `  conflict precision ${fmt(result.conflictPrecision)}  recall ${fmt(result.conflictRecall)}`,
    `  citation coverage  ${fmt(result.citationCoverage)}`,
  ].join("\n");
}

/** Quality gates for continuous integration. */
export function evaluationPasses(result: EvaluationResult): boolean {
  return (
    result.decisionPrecision >= 0.9 &&
    result.decisionRecall >= 0.9 &&
    result.actionPrecision >= 0.9 &&
    result.actionRecall >= 0.9 &&
    result.ownerAccuracy >= 0.9 &&
    result.dateAccuracy >= 0.9 &&
    result.conflictRecall >= 0.9 &&
    result.citationCoverage === 1
  );
}
