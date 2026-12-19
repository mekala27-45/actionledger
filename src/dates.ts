// Due date resolution against the meeting date.
//
// Rules, stated once so behavior is predictable and testable:
// - "by Friday" means the coming Friday. Said on a Friday, it means that
//   same Friday, because people rarely mean a week out with a bare weekday.
// - "by next Friday" means the Friday of next week when said early in the
//   week, and in general the first Friday at least 4 days out. Said on a
//   Friday, "next Friday" is 7 days out, never today.
// - "end of week" and "EOW" mean the Friday of the meeting week. Said on
//   a weekend, they mean the coming Friday.
// - "end of day" and "EOD" mean the meeting date itself.
// - "next week" means the Monday of next week.
// - "in N days" and "in N weeks" count calendar days from the meeting.
// - Explicit dates ("2026-12-20", "December 20", "Dec 20, 2026") win over
//   every relative phrase in the same sentence.
// - A month and day with no year uses the meeting year, rolling to the
//   next year when that date is already well past (more than 30 days
//   before the meeting), which matches how people talk in December.
//
// All math runs in UTC on calendar dates. A due date is a day, not an
// instant, so time zones never shift it.

import type { DueDate } from "./models.ts";

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const MONTHS: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  a: 1,
  an: 1,
};

export function parseIsoDate(iso: string): Date | null {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (
    date.getUTCFullYear() !== Number(match[1]) ||
    date.getUTCMonth() !== Number(match[2]) - 1 ||
    date.getUTCDate() !== Number(match[3])
  ) {
    return null;
  }
  return date;
}

export function toIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

/** Days from `from` until the next `weekday`, 0 when `from` is that day. */
export function daysUntilWeekday(from: Date, weekday: number): number {
  return (weekday - from.getUTCDay() + 7) % 7;
}

function explicitDate(text: string, meeting: Date): DueDate | null {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const parsed = parseIsoDate(iso[0]);
    if (parsed) return { date: toIsoDate(parsed), phrase: iso[0], kind: "explicit" };
  }

  const monthDay = text.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i,
  );
  if (monthDay) {
    const month = MONTHS[monthDay[1].toLowerCase()];
    const day = Number(monthDay[2]);
    let year = monthDay[3] ? Number(monthDay[3]) : meeting.getUTCFullYear();
    let candidate = new Date(Date.UTC(year, month, day));
    if (!monthDay[3] && candidate.getTime() < addDays(meeting, -30).getTime()) {
      year += 1;
      candidate = new Date(Date.UTC(year, month, day));
    }
    if (candidate.getUTCMonth() === month && candidate.getUTCDate() === day) {
      return { date: toIsoDate(candidate), phrase: monthDay[0], kind: "explicit" };
    }
  }
  return null;
}

/**
 * Find the due date phrase in one sentence and resolve it.
 * Returns null when the sentence carries no date phrase, or when the
 * meeting date is unknown and the phrase is relative.
 */
export function resolveDueDate(sentence: string, meetingDateIso: string | null): DueDate | null {
  if (!meetingDateIso) {
    // Explicit dates still resolve without a meeting date anchor only
    // when they carry a year. Anything else would be a guess.
    const iso = sentence.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (iso && parseIsoDate(iso[0])) {
      return { date: iso[0], phrase: iso[0], kind: "explicit" };
    }
    return null;
  }
  const meeting = parseIsoDate(meetingDateIso);
  if (!meeting) return null;
  const text = sentence.toLowerCase();

  const explicit = explicitDate(sentence, meeting);
  if (explicit) return explicit;

  const inDays = text.match(/\bin\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\b/);
  if (inDays) {
    const count = NUMBER_WORDS[inDays[1]] ?? Number(inDays[1]);
    return { date: toIsoDate(addDays(meeting, count)), phrase: inDays[0], kind: "relative" };
  }
  const inWeeks = text.match(/\bin\s+(\d+|one|two|three|four|a|an)\s+weeks?\b/);
  if (inWeeks) {
    const count = NUMBER_WORDS[inWeeks[1]] ?? Number(inWeeks[1]);
    return { date: toIsoDate(addDays(meeting, count * 7)), phrase: inWeeks[0], kind: "relative" };
  }
  if (/\bday after tomorrow\b/.test(text)) {
    return { date: toIsoDate(addDays(meeting, 2)), phrase: "day after tomorrow", kind: "relative" };
  }
  if (/\btomorrow\b/.test(text)) {
    return { date: toIsoDate(addDays(meeting, 1)), phrase: "tomorrow", kind: "relative" };
  }
  if (/\b(end of day|eod|today|tonight)\b/.test(text)) {
    const phrase = text.match(/\b(end of day|eod|today|tonight)\b/)?.[0] ?? "today";
    return { date: meetingDateIso, phrase, kind: "boundary" };
  }
  if (/\b(end of week|eow)\b/.test(text)) {
    const phrase = text.match(/\b(end of week|eow)\b/)?.[0] ?? "end of week";
    const delta = daysUntilWeekday(meeting, WEEKDAYS.friday);
    return { date: toIsoDate(addDays(meeting, delta)), phrase, kind: "boundary" };
  }
  if (/\bnext week\b/.test(text)) {
    // Monday of next week: advance to next Monday, at least one day out,
    // and a full week when the meeting itself is on a Monday.
    let delta = daysUntilWeekday(meeting, WEEKDAYS.monday);
    if (delta === 0) delta = 7;
    return { date: toIsoDate(addDays(meeting, delta)), phrase: "next week", kind: "relative" };
  }
  if (/\bnext month\b/.test(text)) {
    const candidate = new Date(
      Date.UTC(meeting.getUTCFullYear(), meeting.getUTCMonth() + 1, meeting.getUTCDate()),
    );
    return { date: toIsoDate(candidate), phrase: "next month", kind: "relative" };
  }

  const nextWeekday = text.match(
    /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/,
  );
  if (nextWeekday) {
    let delta = daysUntilWeekday(meeting, WEEKDAYS[nextWeekday[1]]);
    // "Next Friday" never means today or tomorrow. Push at least 4 days
    // out so early week usage lands on next week, matching common speech.
    while (delta < 4) delta += 7;
    return {
      date: toIsoDate(addDays(meeting, delta)),
      phrase: nextWeekday[0],
      kind: "weekday",
    };
  }

  const weekday = text.match(
    /\b(?:by|on|before|due)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/,
  );
  if (weekday) {
    const delta = daysUntilWeekday(meeting, WEEKDAYS[weekday[1]]);
    return { date: toIsoDate(addDays(meeting, delta)), phrase: weekday[0], kind: "weekday" };
  }

  return null;
}

/** Remove a trailing due date phrase from action text for display. */
export function stripDuePhrase(text: string, due: DueDate | null): string {
  if (!due) return text.trim();
  let cleaned = text;
  const escaped = due.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  cleaned = cleaned.replace(new RegExp(`\\s*\\b(?:by|on|before|due)\\s+${escaped}\\b`, "i"), "");
  cleaned = cleaned.replace(new RegExp(`\\s*\\b${escaped}\\b`, "i"), "");
  cleaned = cleaned.replace(/\s+(by|on|before|due)\s*$/i, "");
  return cleaned.replace(/\s+/g, " ").replace(/[\s,;]+$/, "").trim();
}
