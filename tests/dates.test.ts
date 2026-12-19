import assert from "node:assert/strict";
import test from "node:test";
import { resolveDueDate, stripDuePhrase } from "../src/dates.ts";

// 2026-12-15 is a Tuesday. 2026-12-18 is a Friday. 2026-12-21 is a Monday.
const TUESDAY = "2026-12-15";

test("bare weekday means the coming occurrence", () => {
  assert.equal(resolveDueDate("Send it by Friday", TUESDAY)?.date, "2026-12-18");
  assert.equal(resolveDueDate("Send it by Tuesday", TUESDAY)?.date, "2026-12-15");
  assert.equal(resolveDueDate("Send it by Monday", TUESDAY)?.date, "2026-12-21");
});

test("next weekday never means today or tomorrow", () => {
  assert.equal(resolveDueDate("Send it by next Friday", TUESDAY)?.date, "2026-12-25");
  assert.equal(resolveDueDate("Send it by next Tuesday", TUESDAY)?.date, "2026-12-22");
  assert.equal(
    resolveDueDate("Send it by next Friday", "2026-12-18")?.date,
    "2026-12-25",
  );
});

test("relative day phrases", () => {
  assert.equal(resolveDueDate("Do it tomorrow", TUESDAY)?.date, "2026-12-16");
  assert.equal(resolveDueDate("Do it the day after tomorrow", TUESDAY)?.date, "2026-12-17");
  assert.equal(resolveDueDate("Do it in three days", TUESDAY)?.date, "2026-12-18");
  assert.equal(resolveDueDate("Do it in 10 days", TUESDAY)?.date, "2026-12-25");
  assert.equal(resolveDueDate("Do it in two weeks", TUESDAY)?.date, "2026-12-29");
});

test("boundary phrases", () => {
  assert.equal(resolveDueDate("Send it by end of day", TUESDAY)?.date, "2026-12-15");
  assert.equal(resolveDueDate("Send it EOD", TUESDAY)?.date, "2026-12-15");
  assert.equal(resolveDueDate("Send it by end of week", TUESDAY)?.date, "2026-12-18");
  assert.equal(resolveDueDate("Send it EOW", "2026-12-19")?.date, "2026-12-25");
});

test("next week means Monday of next week", () => {
  assert.equal(resolveDueDate("Schedule it next week", TUESDAY)?.date, "2026-12-21");
  assert.equal(resolveDueDate("Schedule it next week", "2026-12-21")?.date, "2026-12-28");
});

test("explicit dates win over relative phrases", () => {
  assert.equal(
    resolveDueDate("File it by December 22, not tomorrow", TUESDAY)?.date,
    "2026-12-22",
  );
  assert.equal(resolveDueDate("Renew by 2026-12-20", TUESDAY)?.date, "2026-12-20");
  assert.equal(resolveDueDate("Renew by Dec 20, 2026", TUESDAY)?.date, "2026-12-20");
});

test("month and day without a year rolls forward when long past", () => {
  assert.equal(resolveDueDate("Plan it by January 10", "2026-12-15")?.date, "2027-01-10");
  assert.equal(resolveDueDate("Plan it by December 10", "2026-12-15")?.date, "2026-12-10");
});

test("no date phrase returns null", () => {
  assert.equal(resolveDueDate("Send the report when ready", TUESDAY), null);
});

test("relative phrases need a meeting date, explicit ISO does not", () => {
  assert.equal(resolveDueDate("Send it by Friday", null), null);
  assert.equal(resolveDueDate("Send it by 2026-12-20", null)?.date, "2026-12-20");
});

test("stripDuePhrase removes the phrase and dangling prepositions", () => {
  const due = resolveDueDate("Send the report by Friday", TUESDAY);
  assert.equal(stripDuePhrase("Send the report by Friday", due), "Send the report");
  const explicit = resolveDueDate("File it by December 22", TUESDAY);
  assert.equal(stripDuePhrase("File it by December 22", explicit), "File it");
  assert.equal(stripDuePhrase("Send the report", null), "Send the report");
});
