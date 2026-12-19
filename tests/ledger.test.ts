import assert from "node:assert/strict";
import test from "node:test";
import { buildLedger, reconcile, taskSimilarity } from "../src/ledger.ts";
import { parseTranscript } from "../src/transcript.ts";

function meeting(body: string[]): string {
  return [
    "Title: Test meeting",
    "Date: 2026-12-15",
    "Attendees: Priya Nair, Marcus Lee, Elena Brooks",
    "",
    ...body,
  ].join("\n");
}

test("duplicate restatement folds and keeps both citations", () => {
  const ledger = buildLedger(
    parseTranscript(
      meeting([
        "Marcus Lee: I will draft the rollback plan by tomorrow.",
        "Priya Nair: Action: Marcus to draft the rollback plan.",
      ]),
    ),
  );
  assert.equal(ledger.actions.length, 1);
  assert.equal(ledger.duplicatesFolded, 1);
  assert.equal(ledger.actions[0].citations.length, 2);
  assert.equal(ledger.actions[0].due?.date, "2026-12-16");
  assert.equal(ledger.conflicts.length, 0);
});

test("restatement can fill a missing owner and due date", () => {
  const ledger = buildLedger(
    parseTranscript(
      meeting([
        "Elena Brooks: Someone should rotate the staging credentials.",
        "Priya Nair: Marcus will rotate the staging credentials by Friday.",
      ]),
    ),
  );
  assert.equal(ledger.actions.length, 1);
  assert.equal(ledger.actions[0].owner.owner, "Marcus Lee");
  assert.equal(ledger.actions[0].due?.date, "2026-12-18");
  assert.ok(!ledger.actions[0].flags.includes("unassigned"));
  assert.ok(!ledger.actions[0].flags.includes("missing_due_date"));
});

test("same task with different owners is a conflict, both kept", () => {
  const ledger = buildLedger(
    parseTranscript(
      meeting([
        "Priya Nair: Priya will send the migration report by Friday.",
        "Elena Brooks: Marcus will send the migration report by Friday.",
      ]),
    ),
  );
  assert.equal(ledger.actions.length, 2);
  assert.equal(ledger.conflicts.length, 1);
  assert.equal(ledger.conflicts[0].kind, "owner");
  assert.ok(ledger.actions.every((action) => action.flags.includes("in_conflict")));
});

test("same task with different due dates is a conflict", () => {
  const ledger = buildLedger(
    parseTranscript(
      meeting([
        "Elena Brooks: Elena will publish the release notes by Thursday.",
        "Priya Nair: Elena will publish the release notes by Monday.",
      ]),
    ),
  );
  assert.equal(ledger.actions.length, 2);
  assert.equal(ledger.conflicts.length, 1);
  assert.equal(ledger.conflicts[0].kind, "due_date");
});

test("different tasks sharing a verb stay separate", () => {
  const ledger = buildLedger(
    parseTranscript(
      meeting([
        "Priya Nair: Priya will send the migration report by Friday.",
        "Priya Nair: Priya will send the budget summary by Friday.",
      ]),
    ),
  );
  assert.equal(ledger.actions.length, 2);
  assert.equal(ledger.conflicts.length, 0);
  assert.equal(ledger.duplicatesFolded, 0);
});

test("task similarity separates restatements from distinct work", () => {
  assert.ok(taskSimilarity("Send the migration report", "Send migration report") >= 0.6);
  assert.ok(taskSimilarity("Send the migration report", "Send the budget summary") < 0.6);
  assert.equal(taskSimilarity("", "Send the report"), 0);
});

test("warnings surface missing date and unresolved owners", () => {
  const ledger = buildLedger(
    parseTranscript(
      [
        "Attendees: Priya Nair",
        "Priya Nair: Someone should update the runbook by Friday.",
      ].join("\n"),
    ),
  );
  assert.ok(ledger.warnings.some((warning) => warning.includes("No meeting date")));
  assert.ok(ledger.warnings.some((warning) => warning.includes("no owner")));
  assert.equal(ledger.actions[0].due, null);
});

test("reconcile on empty input is empty", () => {
  const result = reconcile([]);
  assert.deepEqual(result.actions, []);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.duplicatesFolded, 0);
});
