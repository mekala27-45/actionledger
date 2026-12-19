import assert from "node:assert/strict";
import test from "node:test";
import { parseTranscript, sentencesOf, speakersOf } from "../src/transcript.ts";

test("parses header metadata and attendees", () => {
  const meeting = parseTranscript(
    [
      "Title: Weekly sync",
      "Date: 2026-12-15",
      "Attendees: Priya Nair, Marcus Lee",
      "",
      "Priya Nair: Hello everyone.",
    ].join("\n"),
  );
  assert.equal(meeting.title, "Weekly sync");
  assert.equal(meeting.date, "2026-12-15");
  assert.deepEqual(meeting.attendees, ["Priya Nair", "Marcus Lee"]);
  assert.equal(meeting.lines.length, 1);
  assert.equal(meeting.lines[0].lineNumber, 5);
});

test("parses timestamps with and without hours", () => {
  const meeting = parseTranscript(
    [
      "[00:01] Priya Nair: Start.",
      "[01:02:03] Marcus Lee: Later point.",
    ].join("\n"),
  );
  assert.equal(meeting.lines[0].timestamp, "00:01");
  assert.equal(meeting.lines[0].timestampSeconds, 1);
  assert.equal(meeting.lines[1].timestamp, "01:02:03");
  assert.equal(meeting.lines[1].timestampSeconds, 3723);
});

test("continuation lines keep their own line number and speaker", () => {
  const meeting = parseTranscript(
    ["Priya Nair: First part of the thought.", "Second part continues here."].join("\n"),
  );
  assert.equal(meeting.lines.length, 2);
  assert.equal(meeting.lines[1].speaker, "Priya Nair");
  assert.equal(meeting.lines[1].lineNumber, 2);
});

test("header words after speech do not rewrite metadata", () => {
  const meeting = parseTranscript(
    [
      "Date: 2026-12-15",
      "Priya Nair: The launch date: Friday works.",
      "Date: 2027-01-01",
    ].join("\n"),
  );
  assert.equal(meeting.date, "2026-12-15");
});

test("markdown heading becomes the title", () => {
  const meeting = parseTranscript("# Retro notes\n\nPriya Nair: Hello.");
  assert.equal(meeting.title, "Retro notes");
});

test("full name speakers join the roster, first names do not", () => {
  const meeting = parseTranscript(
    [
      "Attendees: Priya Nair",
      "Marcus Lee: Joining late.",
      "Priya: No problem.",
    ].join("\n"),
  );
  assert.deepEqual(meeting.attendees, ["Priya Nair", "Marcus Lee"]);
  assert.deepEqual(speakersOf(meeting), ["Marcus Lee", "Priya"]);
});

test("action and decision labels are not read as speakers", () => {
  const meeting = parseTranscript("Action: Priya to send the report.");
  assert.equal(meeting.lines[0].speaker, null);
  assert.equal(meeting.lines[0].text, "Action: Priya to send the report.");
});

test("sentences split on terminal punctuation, question marks stay", () => {
  // The question mark is load bearing: extraction treats questions as
  // non commitments except for explicit assignment requests.
  assert.deepEqual(sentencesOf("One point. Second point! Third?"), [
    "One point",
    "Second point",
    "Third?",
  ]);
});
