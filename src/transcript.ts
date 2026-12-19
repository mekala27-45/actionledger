// Transcript parsing.
//
// Supported shapes, mixed freely in one file:
//
//   Title: Weekly platform sync
//   Date: 2026-12-15
//   Attendees: Priya Nair, Marcus Lee, Elena Brooks
//
//   [00:01] Priya Nair: Let us start with the migration.
//   [00:04:31] Marcus Lee: The cutover window is tight.
//   Elena Brooks: I can take the rollback plan.
//   Priya: Thanks, that helps.
//
// Continuation lines (no speaker prefix) attach to the previous speaker
// as their own cited line, so line numbers always match the source file.
// Header lines are only read before the first spoken line, so a speaker
// saying "date: Friday" mid meeting cannot rewrite meeting metadata.

import type { Meeting, TranscriptLine } from "./models.ts";

const HEADER_RE = /^(title|date|attendees|participants)\s*:\s*(.+)$/i;
// [mm:ss] or [hh:mm:ss], optionally followed by a speaker name and colon.
const TIMESTAMP_RE =
  /^\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*(?:([^:\[\]]{1,60}?)\s*:\s*)?(.*)$/;
// Speaker Name: text. Names are 1 to 3 capitalized words, which keeps
// ordinary sentences with a colon from being read as a new speaker.
const SPEAKER_RE = /^([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){0,2})\s*:\s+(.*)$/;

const NON_SPEAKERS = new Set([
  "note",
  "action",
  "decision",
  "todo",
  "summary",
  "agenda",
  "update",
  "question",
  "answer",
]);

function timestampSeconds(a: string, b: string, c: string | undefined): number {
  const first = Number(a);
  const second = Number(b);
  if (c === undefined) return first * 60 + second;
  return first * 3600 + second * 60 + Number(c);
}

function cleanSpeaker(raw: string | undefined): string | null {
  if (!raw) return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return null;
  if (NON_SPEAKERS.has(name.toLowerCase())) return null;
  return name;
}

export function parseTranscript(input: string): Meeting {
  const rawLines = input.split(/\r?\n/);
  let title: string | null = null;
  let date: string | null = null;
  const attendees: string[] = [];
  const lines: TranscriptLine[] = [];
  let seenSpeech = false;
  let lastSpeaker: string | null = null;

  rawLines.forEach((raw, index) => {
    const lineNumber = index + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (!seenSpeech) {
      const header = trimmed.match(HEADER_RE);
      if (header) {
        const key = header[1].toLowerCase();
        const value = header[2].trim();
        if (key === "title") title = value;
        if (key === "date") date = normalizeHeaderDate(value);
        if (key === "attendees" || key === "participants") {
          for (const name of value.split(",")) {
            const cleaned = name.trim();
            if (cleaned && !attendees.includes(cleaned)) attendees.push(cleaned);
          }
        }
        return;
      }
      // A markdown heading before speech counts as the title.
      const heading = trimmed.match(/^#\s+(.+)$/);
      if (heading && title === null) {
        title = heading[1].trim();
        return;
      }
    }

    const stamped = trimmed.match(TIMESTAMP_RE);
    if (stamped) {
      const speaker = cleanSpeaker(stamped[4]) ?? lastSpeaker;
      const text = (stamped[5] ?? "").trim();
      const stamp =
        stamped[3] === undefined
          ? `${stamped[1]}:${stamped[2]}`
          : `${stamped[1]}:${stamped[2]}:${stamped[3]}`;
      if (speaker) lastSpeaker = speaker;
      seenSpeech = true;
      lines.push({
        lineNumber,
        speaker,
        timestamp: stamp,
        timestampSeconds: timestampSeconds(stamped[1], stamped[2], stamped[3]),
        text,
      });
      return;
    }

    const spoken = trimmed.match(SPEAKER_RE);
    const speaker = spoken ? cleanSpeaker(spoken[1]) : null;
    if (spoken && speaker) {
      lastSpeaker = speaker;
      seenSpeech = true;
      lines.push({
        lineNumber,
        speaker,
        timestamp: null,
        timestampSeconds: null,
        text: spoken[2].trim(),
      });
      return;
    }

    // Continuation of the previous turn, or unattributed text before any
    // speaker appears. Either way it keeps its own line number.
    lines.push({
      lineNumber,
      speaker: lastSpeaker,
      timestamp: null,
      timestampSeconds: null,
      text: trimmed,
    });
    if (lastSpeaker) seenSpeech = true;
  });

  // Speakers who spoke but were not listed still belong in the roster,
  // because owner resolution needs every name that could own an action.
  for (const line of lines) {
    if (line.speaker && !attendees.includes(line.speaker)) {
      // Only full looking names join the roster. A bare first name is a
      // reference to someone already listed, not a new person.
      if (line.speaker.includes(" ")) attendees.push(line.speaker);
    }
  }

  return { title, date, attendees, lines };
}

function normalizeHeaderDate(value: string): string | null {
  const iso = value.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

export function speakersOf(meeting: Meeting): string[] {
  const seen: string[] = [];
  for (const line of meeting.lines) {
    if (line.speaker && !seen.includes(line.speaker)) seen.push(line.speaker);
  }
  return seen;
}

/** Split a spoken line into sentences, keeping terminal punctuation out. */
export function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim().replace(/[.!]+$/, "").trim())
    .filter((part) => part.length > 0);
}
