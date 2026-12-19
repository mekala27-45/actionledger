// Command line interface.
//
// Commands:
//   demo                     scripted meeting end to end, including the
//                            approval gate on follow up drafts
//   notes <transcript.txt>   summary with citations for a transcript file
//   notes <file> --drafts    also print follow up drafts, still unapproved
//   notes <file> --json      ledger and run report as JSON
//   eval                     labeled fixture evaluation with quality gates
//
// There is no network call anywhere in this package. Drafts print as
// text for a person to review, approve, and send through their own
// channel.

import { readFileSync } from "node:fs";
import { deterministicAdapter, validateExtraction } from "./adapter.ts";
import { extract } from "./extract.ts";
import { evaluationPasses, renderEvaluation, runEvaluation } from "./evaluate.ts";
import { buildLedger, runReport } from "./ledger.ts";
import { approveDraft, buildDrafts, renderSummary, sendDraft } from "./summary.ts";
import { parseTranscript } from "./transcript.ts";

export const DEMO_TRANSCRIPT = [
  "Title: Weekly platform sync",
  "Date: 2026-12-15",
  "Attendees: Priya Nair, Marcus Lee, Elena Brooks, Alex Chen, Alex Rivera",
  "",
  "[00:01] Priya Nair: We decided to freeze schema changes until January.",
  "[00:03] Priya Nair: Priya will send the migration report by Friday.",
  "[00:05] Marcus Lee: I will draft the rollback plan by tomorrow.",
  "[00:07] Priya Nair: Can Elena handle the vendor call by Thursday?",
  "[00:09] Marcus Lee: Alex will update the onboarding doc by Friday.",
  "[00:11] Elena Brooks: Someone should rotate the staging credentials by Wednesday.",
  "[00:13] Priya Nair: We could revisit pricing next quarter.",
  "[00:14] Marcus Lee: Action: Marcus to draft the rollback plan.",
  "[00:16] Elena Brooks: Marcus will send the migration report by Monday.",
  "[00:18] Priya Nair: We agreed to keep the current database through March.",
].join("\n");

function processTranscript(text: string) {
  const started = performance.now();
  const meeting = parseTranscript(text);
  const ledger = buildLedger(meeting);
  const elapsedMs = Math.round((performance.now() - started) * 10) / 10;
  const report = runReport(meeting, ledger, elapsedMs);
  return { meeting, ledger, report };
}

function demo(): void {
  const { meeting, ledger, report } = processTranscript(DEMO_TRANSCRIPT);

  const validation = validateExtraction(meeting, extract(meeting));
  console.log(`Extractor: ${deterministicAdapter.name}. Citation check: ${validation.valid ? "passed" : validation.problems.join("; ")}`);
  console.log("");
  console.log(renderSummary(ledger));

  console.log("Run report:");
  console.log(
    `  ${report.linesParsed} lines, ${report.speakersSeen} speakers, ` +
      `${report.decisionsFound} decisions, ${report.actionsFound} actions, ` +
      `${report.conflictsFound} conflicts, ${report.duplicatesFolded} duplicate folded, ` +
      `${report.unassignedActions} unassigned, ${report.ambiguousOwners} ambiguous, ` +
      `${report.actionsMissingDueDate} missing due date, ${report.elapsedMs} ms`,
  );
  console.log("");

  const drafts = buildDrafts(ledger);
  console.log(`Follow up drafts: ${drafts.length}, all ${drafts[0]?.status ?? "none"}.`);
  for (const draft of drafts) {
    console.log(`  ${draft.id} to ${draft.recipient ?? "unassigned bucket"}: ${draft.actionIds.length} action(s)`);
  }
  console.log("");

  const first = drafts.find((draft) => draft.recipient !== null) ?? drafts[0];
  if (first) {
    try {
      sendDraft(first);
      console.log("Approval gate FAILED: an unapproved draft was sendable.");
      process.exitCode = 1;
    } catch {
      console.log(`Approval gate held: ${first.id} cannot send before approval.`);
    }
    const approved = approveDraft(first, "Priya Nair");
    const { payload } = sendDraft(approved);
    console.log(
      `After approval by ${payload.approvedBy}, ${payload.draftId} is ready to hand to a mail channel for ${payload.recipient ?? "the unassigned bucket"}.`,
    );
    console.log("Nothing was sent from here. This package has no mail transport.");
  }
}

function notes(args: string[]): void {
  const file = args.find((arg) => !arg.startsWith("--"));
  if (!file) {
    console.error("Usage: node src/cli.ts notes <transcript.txt> [--drafts] [--json]");
    process.exitCode = 2;
    return;
  }
  const text = readFileSync(file, "utf8");
  const { ledger, report } = processTranscript(text);

  if (args.includes("--json")) {
    console.log(JSON.stringify({ ledger, report }, null, 2));
    return;
  }

  console.log(renderSummary(ledger));
  console.log(
    `Run report: ${report.linesParsed} lines, ${report.decisionsFound} decisions, ` +
      `${report.actionsFound} actions, ${report.conflictsFound} conflicts, ` +
      `${report.duplicatesFolded} duplicates folded, ${report.elapsedMs} ms`,
  );

  if (args.includes("--drafts")) {
    console.log("");
    for (const draft of buildDrafts(ledger)) {
      console.log(`--- ${draft.id} (${draft.status}) to ${draft.recipient ?? "unassigned bucket"}`);
      console.log(`Subject: ${draft.subject}`);
      console.log(draft.body);
      console.log("");
    }
    console.log("Drafts stay unapproved until a person approves them in code or in their own tool.");
  }
}

function evalCommand(): void {
  const result = runEvaluation();
  console.log(renderEvaluation(result));
  if (!evaluationPasses(result)) {
    console.error("Evaluation gates failed.");
    process.exitCode = 1;
  }
}

const command = process.argv[2] ?? "demo";
if (command === "demo") demo();
else if (command === "notes") notes(process.argv.slice(3));
else if (command === "eval") evalCommand();
else {
  console.error(`Unknown command: ${command}. Use demo, notes, or eval.`);
  process.exitCode = 2;
}
