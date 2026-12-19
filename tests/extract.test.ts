import assert from "node:assert/strict";
import test from "node:test";
import { deterministicAdapter, validateExtraction } from "../src/adapter.ts";
import { extract, resolveOwner } from "../src/extract.ts";
import { parseTranscript } from "../src/transcript.ts";

function ledgerLines(body: string[]): string {
  return [
    "Title: Test meeting",
    "Date: 2026-12-15",
    "Attendees: Priya Nair, Marcus Lee, Elena Brooks, Alex Chen, Alex Rivera",
    "",
    ...body,
  ].join("\n");
}

test("extracts decisions with citations", () => {
  const meeting = parseTranscript(
    ledgerLines(["Priya Nair: We decided to freeze schema changes until January."]),
  );
  const { decisions } = extract(meeting);
  assert.equal(decisions.length, 1);
  assert.match(decisions[0].text, /freeze schema/i);
  assert.equal(decisions[0].citations[0].lineNumber, 5);
});

test("negated decision keeps the negation", () => {
  const meeting = parseTranscript(
    ledgerLines(["Marcus Lee: We decided not to renew the vendor contract."]),
  );
  const { decisions } = extract(meeting);
  assert.equal(decisions.length, 1);
  assert.match(decisions[0].text, /^Not renew/);
});

test("name will pattern resolves first name owners", () => {
  const meeting = parseTranscript(
    ledgerLines(["Elena Brooks: Priya will send the migration report by Friday."]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].owner.owner, "Priya Nair");
  assert.equal(actions[0].due?.date, "2026-12-18");
  assert.equal(actions[0].text, "Send the migration report");
});

test("speaker commitment resolves to the speaker", () => {
  const meeting = parseTranscript(
    ledgerLines(["Marcus Lee: I will draft the rollback plan by tomorrow."]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions[0].owner.owner, "Marcus Lee");
  assert.equal(actions[0].basis, "speaker_commitment");
});

test("assignment question is flagged, verb is not eaten into the name", () => {
  const meeting = parseTranscript(
    ledgerLines(["Priya Nair: Can Elena handle the vendor call by Thursday?"]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].owner.owner, "Elena Brooks");
  assert.equal(actions[0].text, "Handle the vendor call");
  assert.ok(actions[0].flags.includes("assignment_request"));
});

test("shared first name stays ambiguous with candidates", () => {
  const meeting = parseTranscript(
    ledgerLines(["Marcus Lee: Alex will update the onboarding doc by Friday."]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions[0].owner.status, "ambiguous");
  assert.equal(actions[0].owner.owner, null);
  assert.deepEqual(actions[0].owner.candidates, ["Alex Chen", "Alex Rivera"]);
  assert.ok(actions[0].flags.includes("ambiguous_owner"));
});

test("full name disambiguates a shared first name", () => {
  const owner = resolveOwner("Alex Rivera", ["Alex Chen", "Alex Rivera"]);
  assert.equal(owner.status, "resolved");
  assert.equal(owner.owner, "Alex Rivera");
});

test("name off the roster is unknown, not guessed", () => {
  const meeting = parseTranscript(
    ledgerLines(["Priya Nair: We need Dana to review the contract by Thursday."]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions[0].owner.status, "unknown");
  assert.equal(actions[0].owner.spokenName, "Dana");
  assert.ok(actions[0].flags.includes("unknown_owner"));
});

test("unassigned patterns stay unassigned and flagged", () => {
  const meeting = parseTranscript(
    ledgerLines([
      "Elena Brooks: Someone should rotate the credentials by Wednesday.",
      "Marcus Lee: We need to update the runbook by Friday.",
    ]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions.length, 2);
  assert.ok(actions.every((action) => action.owner.status === "unassigned"));
  assert.ok(actions.every((action) => action.flags.includes("unassigned")));
});

test("missing due date is flagged", () => {
  const meeting = parseTranscript(
    ledgerLines(["Marcus Lee: Marcus will ping legal about the addendum."]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions[0].due, null);
  assert.ok(actions[0].flags.includes("missing_due_date"));
});

test("hypotheticals, questions, and past reports are not commitments", () => {
  const meeting = parseTranscript(
    ledgerLines([
      "Marcus Lee: We could migrate the database next quarter.",
      "Priya Nair: Should Elena send the update?",
      "Elena Brooks: Marcus shipped the dashboard yesterday.",
      "Marcus Lee: If we hire a contractor, Priya will onboard them.",
      "Priya Nair: Priya will be out on Friday.",
    ]),
  );
  const { decisions, actions } = extract(meeting);
  assert.equal(decisions.length, 0);
  assert.equal(actions.length, 0);
});

test("action label with named owner", () => {
  const meeting = parseTranscript(
    ledgerLines(["Marcus Lee: Action: Elena to publish the notes by Thursday."]),
  );
  const { actions } = extract(meeting);
  assert.equal(actions[0].owner.owner, "Elena Brooks");
  assert.equal(actions[0].due?.date, "2026-12-17");
});

test("adapter validation catches invented citations", () => {
  const meeting = parseTranscript(
    ledgerLines(["Priya Nair: Priya will send the report by Friday."]),
  );
  const good = deterministicAdapter.extract(meeting);
  assert.equal(validateExtraction(meeting, good).valid, true);

  const tampered = {
    decisions: [],
    actions: [
      {
        ...good.actions[0],
        citations: [
          { lineNumber: 999, speaker: null, timestamp: null, excerpt: "invented" },
        ],
      },
    ],
  };
  const result = validateExtraction(meeting, tampered);
  assert.equal(result.valid, false);
  assert.match(result.problems.join(" "), /missing line 999/);
});
