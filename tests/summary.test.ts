import assert from "node:assert/strict";
import test from "node:test";
import { buildLedger } from "../src/ledger.ts";
import { containsContactDetail, redact } from "../src/privacy.ts";
import { approveDraft, buildDrafts, renderSummary, sendDraft } from "../src/summary.ts";
import { parseTranscript } from "../src/transcript.ts";

const TRANSCRIPT = [
  "Title: Weekly platform sync",
  "Date: 2026-12-15",
  "Attendees: Priya Nair, Marcus Lee, Elena Brooks",
  "",
  "[00:01] Priya Nair: We decided to freeze schema changes until January.",
  "[00:03] Priya Nair: Priya will send the migration report by Friday.",
  "[00:05] Marcus Lee: I will draft the rollback plan by tomorrow.",
  "[00:07] Elena Brooks: Someone should rotate the staging credentials by Wednesday.",
].join("\n");

test("summary cites every decision and action line", () => {
  const ledger = buildLedger(parseTranscript(TRANSCRIPT));
  const summary = renderSummary(ledger);
  assert.match(summary, /Freeze schema changes.*\[L5, 00:01, Priya Nair\]/);
  assert.match(summary, /Send the migration report.*owner: Priya Nair, due 2026-12-18 \[L6/);
  assert.match(summary, /unassigned/);
});

test("drafts group by owner with the unassigned bucket last", () => {
  const ledger = buildLedger(parseTranscript(TRANSCRIPT));
  const drafts = buildDrafts(ledger);
  assert.equal(drafts.length, 3);
  assert.equal(drafts[drafts.length - 1].recipient, null);
  assert.ok(drafts.every((draft) => draft.status === "draft_pending_approval"));
  const priya = drafts.find((draft) => draft.recipient === "Priya Nair");
  assert.match(priya?.body ?? "", /migration report/);
  assert.match(priya?.body ?? "", /Decisions from the same meeting/);
});

test("nothing sends without approval", () => {
  const ledger = buildLedger(parseTranscript(TRANSCRIPT));
  const [draft] = buildDrafts(ledger);
  assert.throws(() => sendDraft(draft), /Nothing sends without approval/);
});

test("approved draft hands back a payload and marks sent", () => {
  const ledger = buildLedger(parseTranscript(TRANSCRIPT));
  const [draft] = buildDrafts(ledger);
  const approved = approveDraft(draft, "Priya Nair");
  assert.equal(approved.status, "approved");
  assert.equal(approved.approvedBy, "Priya Nair");
  const { draft: sent, payload } = sendDraft(approved);
  assert.equal(sent.status, "sent");
  assert.equal(payload.approvedBy, "Priya Nair");
  assert.throws(() => approveDraft(sent, "Priya Nair"), /already sent/);
});

test("approval needs a named approver", () => {
  const ledger = buildLedger(parseTranscript(TRANSCRIPT));
  const [draft] = buildDrafts(ledger);
  assert.throws(() => approveDraft(draft, "  "), /named approver/);
});

test("redaction removes emails, phones, and links", () => {
  const text =
    "Reach priya@example.com or 555-123-4567, notes at https://example.com/notes/1";
  const cleaned = redact(text);
  assert.ok(!cleaned.includes("priya@example.com"));
  assert.ok(!cleaned.includes("555-123-4567"));
  assert.ok(!cleaned.includes("https://"));
  assert.equal(containsContactDetail(text), true);
  assert.equal(containsContactDetail(cleaned), false);
});

test("summary redacts contact details from action text", () => {
  const ledger = buildLedger(
    parseTranscript(
      [
        "Date: 2026-12-15",
        "Attendees: Priya Nair",
        "Priya Nair: Priya will email priya@example.com the report by Friday.",
      ].join("\n"),
    ),
  );
  const summary = renderSummary(ledger);
  assert.ok(!summary.includes("priya@example.com"));
  assert.match(summary, /\[email redacted\]/);
});
