// Decision and action extraction, plus owner resolution.
//
// The default extractor is deterministic and offline. It reads explicit
// commitment language only:
//
// - Decisions: "we decided to", "we agreed to", "decision:", "final
//   call:", "we are going with", "we approved".
// - Actions: "Priya will send", "I will draft", "action: Marcus to
//   update", "can Elena handle", "we need Tom to", "Priya owns",
//   "someone should", "we need to" with no named owner.
//
// Questions, hypotheticals ("we could", "if we"), and past reports
// ("Marcus shipped it yesterday") do not become commitments. That bias
// is deliberate: a ledger that invents work is worse than one that asks
// a person to confirm a borderline line, and every kept item cites its
// source line either way.
//
// Owner resolution never guesses. A first name shared by two attendees
// is ambiguous and stays unassigned with both candidates listed. A name
// that is not on the roster is unknown. "I will" resolves to the
// speaker. No named owner means unassigned, flagged, never silently
// handed to the speaker or the meeting organizer.

import { resolveDueDate, stripDuePhrase } from "./dates.ts";
import type {
  ActionItem,
  Decision,
  Meeting,
  OwnerResolution,
  TranscriptLine,
} from "./models.ts";
import { citationFor } from "./models.ts";
import { sentencesOf } from "./transcript.ts";

// Name patterns run without the case insensitive flag on purpose.
// With it, [A-Z] also matches lowercase and "Can Elena handle" reads
// the owner as "Elena handle". Keywords carry their own case variants.
const NAME = String.raw`[A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+)?`;

const NON_OWNERS = new Set([
  "we",
  "i",
  "it",
  "this",
  "that",
  "the",
  "team",
  "everyone",
  "everybody",
  "someone",
  "somebody",
  "let",
  "there",
  "here",
  "what",
  "who",
  "when",
  "friday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "saturday",
  "sunday",
]);

export function resolveOwner(
  spokenName: string | null,
  attendees: string[],
): OwnerResolution {
  if (!spokenName) {
    return { status: "unassigned", owner: null, candidates: [], spokenName: null };
  }
  const spoken = spokenName.trim().replace(/\s+/g, " ");
  const lower = spoken.toLowerCase();

  const exact = attendees.filter((name) => name.toLowerCase() === lower);
  if (exact.length === 1) {
    return { status: "resolved", owner: exact[0], candidates: [], spokenName: spoken };
  }
  if (exact.length > 1) {
    return { status: "ambiguous", owner: null, candidates: exact, spokenName: spoken };
  }

  const firstName = lower.split(" ")[0];
  const byFirst = attendees.filter(
    (name) => name.toLowerCase().split(" ")[0] === firstName,
  );
  // A spoken full name whose first name matches but whose last name does
  // not is a different person, not a fuzzy match.
  if (!spoken.includes(" ") && byFirst.length === 1) {
    return { status: "resolved", owner: byFirst[0], candidates: [], spokenName: spoken };
  }
  if (!spoken.includes(" ") && byFirst.length > 1) {
    return { status: "ambiguous", owner: null, candidates: byFirst, spokenName: spoken };
  }
  return { status: "unknown", owner: null, candidates: [], spokenName: spoken };
}

function isKnownName(name: string, attendees: string[]): boolean {
  if (NON_OWNERS.has(name.toLowerCase().split(" ")[0])) return false;
  if (attendees.length === 0) return true;
  return resolveOwner(name, attendees).status !== "unknown";
}

function cleanTask(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^to\s+/i, "");
  text = text.replace(/^(please\s+)/i, "");
  text = text.replace(/\s+please$/i, "");
  text = text.replace(/[\s,;]+$/, "");
  if (text.length > 0) text = text[0].toUpperCase() + text.slice(1);
  return text;
}

interface RawAction {
  task: string;
  spokenName: string | null;
  basis: string;
  flags: string[];
}

const DECISION_PATTERNS: Array<{ basis: string; re: RegExp }> = [
  { basis: "decision_label", re: /^decision\s*[:\-]\s*(.+)$/i },
  { basis: "decided", re: /\bwe decided (?:not )?to\s+(.+)$/i },
  { basis: "decided", re: /\bdecided that\s+(.+)$/i },
  { basis: "agreed", re: /\bwe agreed (?:to|on)\s+(.+)$/i },
  { basis: "agreed", re: /\bagreed\s*[:\-]\s*(.+)$/i },
  { basis: "final_call", re: /\bfinal call\s*[:\-]?\s*(.+)$/i },
  { basis: "going_with", re: /\bwe(?:'re| are) going with\s+(.+)$/i },
  { basis: "approved", re: /\bwe approved\s+(.+)$/i },
  { basis: "decision_is", re: /\bthe decision is\s+(?:to\s+)?(.+)$/i },
];

function decisionFrom(sentence: string): { text: string; basis: string } | null {
  for (const pattern of DECISION_PATTERNS) {
    const match = sentence.match(pattern.re);
    if (match) {
      let text = cleanTask(match[1]);
      if (pattern.basis === "decided" && /\bwe decided not to\b/i.test(sentence)) {
        text = `Not ${text[0].toLowerCase()}${text.slice(1)}`;
      }
      if (text.length >= 3) return { text, basis: pattern.basis };
    }
  }
  return null;
}

function isHypothetical(sentence: string): boolean {
  const lower = sentence.toLowerCase();
  if (/^if\b/.test(lower)) return true;
  if (/\b(we|i) could\b/.test(lower)) return true;
  if (/\bmaybe we\b/.test(lower)) return true;
  if (/\bshould we\b/.test(lower)) return true;
  if (/\bwhat if\b/.test(lower)) return true;
  return false;
}

function actionFrom(
  sentence: string,
  line: TranscriptLine,
  attendees: string[],
): RawAction | null {
  const text = sentence.trim();

  // Explicit labels first. They are the strongest signal in a transcript.
  const labeled = text.match(/^(?:action(?: item)?|todo|to-do)\s*[:\-]\s*(.+)$/i);
  if (labeled) {
    const rest = labeled[1].trim();
    const named = rest.match(new RegExp(`^(${NAME})\\s+(?:to\\s+|will\\s+|:\\s*)(.+)$`));
    if (named && !NON_OWNERS.has(named[1].toLowerCase().split(" ")[0])) {
      return { task: named[2], spokenName: named[1], basis: "action_label", flags: [] };
    }
    return { task: rest, spokenName: null, basis: "action_label", flags: [] };
  }

  // Assignment questions count as requests, flagged so a person can
  // confirm the assignee actually accepted.
  const canYou = text.match(new RegExp(`^(${NAME}),?\\s+can you\\s+(.+?)\\??$`));
  if (canYou && isKnownName(canYou[1], attendees)) {
    return {
      task: canYou[2],
      spokenName: canYou[1],
      basis: "assignment_request",
      flags: ["assignment_request"],
    };
  }
  const canName = text.match(new RegExp(`^(?:[Cc]an|[Cc]ould)\\s+(${NAME})\\s+(.+?)\\??$`));
  if (canName && !NON_OWNERS.has(canName[1].toLowerCase().split(" ")[0])) {
    return {
      task: canName[2],
      spokenName: canName[1],
      basis: "assignment_request",
      flags: ["assignment_request"],
    };
  }

  if (text.endsWith("?")) return null;
  if (isHypothetical(text)) return null;

  const needName = text.match(
    new RegExp(`\\b(?:[Ww]e need|[Ii] need|[Nn]eed)\\s+(${NAME})\\s+to\\s+(.+)$`),
  );
  if (needName && !NON_OWNERS.has(needName[1].toLowerCase().split(" ")[0])) {
    return { task: needName[2], spokenName: needName[1], basis: "need_name_to", flags: [] };
  }

  const assign = text.match(/\b[Aa]ssign\s+(.+?)\s+to\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+)?)\b(.*)$/);
  if (assign) {
    return {
      task: `${assign[1]}${assign[3] ?? ""}`,
      spokenName: assign[2],
      basis: "assign_to",
      flags: [],
    };
  }

  const pleaseName = text.match(new RegExp(`^@?(${NAME}),?\\s+please\\s+(.+)$`));
  if (pleaseName && isKnownName(pleaseName[1], attendees)) {
    return { task: pleaseName[2], spokenName: pleaseName[1], basis: "please_name", flags: [] };
  }

  const owns = text.match(
    new RegExp(`^(${NAME})\\s+(?:owns|is responsible for|is taking|is handling)\\s+(.+)$`),
  );
  if (owns && isKnownName(owns[1], attendees)) {
    return { task: owns[2], spokenName: owns[1], basis: "owns", flags: [] };
  }

  const nameWill = text.match(new RegExp(`^(${NAME})\\s+(?:will|shall)\\s+(.+)$`));
  if (nameWill && isKnownName(nameWill[1], attendees)) {
    // "Priya will be out Friday" is availability, not a commitment.
    if (!/^be\b/i.test(nameWill[2])) {
      return { task: nameWill[2], spokenName: nameWill[1], basis: "name_will", flags: [] };
    }
    return null;
  }

  const nameShould = text.match(new RegExp(`^(${NAME})\\s+should\\s+(.+)$`));
  if (nameShould && isKnownName(nameShould[1], attendees)) {
    return { task: nameShould[2], spokenName: nameShould[1], basis: "name_should", flags: [] };
  }

  const nameTo = text.match(new RegExp(`^(${NAME})\\s+to\\s+(.+)$`));
  if (nameTo && isKnownName(nameTo[1], attendees)) {
    return { task: nameTo[2], spokenName: nameTo[1], basis: "name_to", flags: [] };
  }

  const iWill = text.match(
    /\bI(?:'ll| will| am going to|'m going to| can take| will take on| am taking)\s+(.+)$/i,
  );
  if (iWill) {
    const task = iWill[1].replace(/^on\s+/i, "");
    if (!/^be\b/i.test(task)) {
      return {
        task,
        spokenName: line.speaker,
        basis: "speaker_commitment",
        flags: line.speaker ? [] : ["speaker_unknown"],
      };
    }
    return null;
  }

  const someone = text.match(/\b(?:someone|somebody)\s+(?:should|needs to|has to)\s+(.+)$/i);
  if (someone) {
    return { task: someone[1], spokenName: null, basis: "someone_should", flags: [] };
  }

  const weNeed = text.match(/\bwe need to\s+(.+)$/i);
  if (weNeed) {
    return { task: weNeed[1], spokenName: null, basis: "we_need_to", flags: ["team_action"] };
  }

  const lets = text.match(/\blet(?:'s| us)\s+(.+)$/i);
  if (lets && !/^(start|begin|move on|wrap|go with)\b/i.test(lets[1])) {
    return { task: lets[1], spokenName: null, basis: "lets", flags: ["team_action"] };
  }

  return null;
}

export interface Extraction {
  decisions: Decision[];
  actions: ActionItem[];
}

export function extract(meeting: Meeting): Extraction {
  const decisions: Decision[] = [];
  const actions: ActionItem[] = [];
  let decisionCount = 0;
  let actionCount = 0;

  for (const line of meeting.lines) {
    for (const sentence of sentencesOf(line.text)) {
      const decision = decisionFrom(sentence);
      if (decision && !isHypothetical(sentence)) {
        decisionCount += 1;
        decisions.push({
          id: `d${decisionCount}`,
          text: decision.text,
          citations: [citationFor(line)],
          basis: decision.basis,
        });
        continue;
      }

      const raw = actionFrom(sentence, line, meeting.attendees);
      if (!raw) continue;
      const due = resolveDueDate(sentence, meeting.date);
      const taskText = cleanTask(stripDuePhrase(raw.task, due));
      if (taskText.length < 3) continue;

      const owner = resolveOwner(raw.spokenName, meeting.attendees);
      const flags = [...raw.flags];
      if (owner.status === "unassigned") flags.push("unassigned");
      if (owner.status === "ambiguous") flags.push("ambiguous_owner");
      if (owner.status === "unknown") flags.push("unknown_owner");
      if (!due) flags.push("missing_due_date");

      actionCount += 1;
      actions.push({
        id: `a${actionCount}`,
        text: taskText,
        owner,
        due,
        citations: [citationFor(line)],
        basis: raw.basis,
        flags,
      });
    }
  }

  return { decisions, actions };
}
