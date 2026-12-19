// Ledger assembly: duplicate folding and conflict detection.
//
// The same commitment is often said twice in a meeting, once when it is
// assigned and once in the wrap up. Mentions with near identical task
// text, the same owner, and the same or missing due date fold into one
// action that keeps every citation. Mentions with near identical task
// text but different owners or different due dates do not fold. They
// become a conflict, because picking a winner silently is how work gets
// dropped: both people assume the other one has it, or both plan around
// different dates.
//
// Similarity is token based Jaccard over content words, with a
// containment shortcut for short restatements ("send the report" inside
// "send the final report to finance"). The threshold is deliberately
// high. Two different tasks that share a verb stay separate.

import { extract } from "./extract.ts";
import type {
  ActionItem,
  Conflict,
  Ledger,
  Meeting,
  RunReport,
} from "./models.ts";
import { speakersOf } from "./transcript.ts";

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "to",
  "for",
  "of",
  "and",
  "or",
  "with",
  "on",
  "in",
  "by",
  "please",
  "final",
  "updated",
  "new",
]);

export function taskTokens(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
  // Light stemming so "send" and "sending" compare as the same task.
  return new Set(
    tokens.map((token) =>
      token.replace(/(ing|ed|es|s)$/, (suffix) =>
        token.length - suffix.length >= 3 ? "" : suffix,
      ),
    ),
  );
}

export function taskSimilarity(a: string, b: string): number {
  const left = taskTokens(a);
  const right = taskTokens(b);
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  const union = left.size + right.size - intersection;
  const jaccard = intersection / union;
  const containment = intersection / Math.min(left.size, right.size);
  // Containment counts only when the shorter text is substantial, so a
  // two word fragment cannot swallow a longer, different task.
  if (Math.min(left.size, right.size) >= 3 && containment >= 0.85) {
    return Math.max(jaccard, 0.75);
  }
  return jaccard;
}

export const SIMILARITY_THRESHOLD = 0.6;

function ownersDisagree(a: ActionItem, b: ActionItem): boolean {
  return (
    a.owner.owner !== null &&
    b.owner.owner !== null &&
    a.owner.owner !== b.owner.owner
  );
}

function datesDisagree(a: ActionItem, b: ActionItem): boolean {
  return a.due !== null && b.due !== null && a.due.date !== b.due.date;
}

export interface Reconciled {
  actions: ActionItem[];
  conflicts: Conflict[];
  duplicatesFolded: number;
}

export function reconcile(input: ActionItem[]): Reconciled {
  const kept: ActionItem[] = [];
  const conflicts: Conflict[] = [];
  let duplicatesFolded = 0;
  let conflictCount = 0;

  for (const action of input) {
    let folded = false;
    for (const existing of kept) {
      if (taskSimilarity(existing.text, action.text) < SIMILARITY_THRESHOLD) {
        continue;
      }
      const ownerClash = ownersDisagree(existing, action);
      const dateClash = datesDisagree(existing, action);
      if (!ownerClash && !dateClash) {
        // Same commitment restated. Keep the richer record: fill a
        // missing owner or due date from the restatement, keep the
        // longer task text, and keep every citation.
        if (!existing.owner.owner && action.owner.owner) {
          existing.owner = action.owner;
          existing.flags = existing.flags.filter(
            (flag) => flag !== "unassigned" && flag !== "ambiguous_owner",
          );
        }
        if (!existing.due && action.due) {
          existing.due = action.due;
          existing.flags = existing.flags.filter((flag) => flag !== "missing_due_date");
        }
        if (action.text.length > existing.text.length) existing.text = action.text;
        existing.citations.push(...action.citations);
        duplicatesFolded += 1;
        folded = true;
        break;
      }
      // Similar task, different owner or date. Keep both actions and
      // surface the disagreement instead of merging it away.
      conflictCount += 1;
      const kind =
        ownerClash && dateClash
          ? "owner_and_due_date"
          : ownerClash
            ? "owner"
            : "due_date";
      const detailParts: string[] = [];
      if (ownerClash) {
        detailParts.push(
          `owner given as ${existing.owner.owner} and as ${action.owner.owner}`,
        );
      }
      if (dateClash) {
        detailParts.push(
          `due date given as ${existing.due?.date} and as ${action.due?.date}`,
        );
      }
      conflicts.push({
        id: `c${conflictCount}`,
        kind,
        actionIds: [existing.id, action.id],
        detail: `Similar task "${existing.text}" with ${detailParts.join(" and ")}.`,
        citations: [...existing.citations, ...action.citations],
      });
      existing.flags.push("in_conflict");
      action.flags.push("in_conflict");
      break;
    }
    if (!folded) kept.push(action);
  }

  return { actions: kept, conflicts, duplicatesFolded };
}

export function buildLedger(meeting: Meeting): Ledger {
  const { decisions, actions } = extract(meeting);
  const reconciled = reconcile(actions);

  const warnings: string[] = [];
  if (!meeting.date) {
    warnings.push(
      "No meeting date found. Relative due dates such as by Friday cannot resolve.",
    );
  }
  if (meeting.attendees.length === 0) {
    warnings.push("No attendees listed. Owner names cannot be verified against a roster.");
  }
  const ambiguous = reconciled.actions.filter(
    (action) => action.owner.status === "ambiguous",
  ).length;
  if (ambiguous > 0) {
    warnings.push(`${ambiguous} action(s) have an ambiguous owner name.`);
  }
  const unassigned = reconciled.actions.filter(
    (action) => action.owner.status === "unassigned",
  ).length;
  if (unassigned > 0) {
    warnings.push(`${unassigned} action(s) have no owner.`);
  }

  return {
    title: meeting.title,
    date: meeting.date,
    attendees: meeting.attendees,
    decisions,
    actions: reconciled.actions,
    conflicts: reconciled.conflicts,
    duplicatesFolded: reconciled.duplicatesFolded,
    warnings,
  };
}

export function runReport(meeting: Meeting, ledger: Ledger, elapsedMs: number): RunReport {
  return {
    linesParsed: meeting.lines.length,
    speakersSeen: speakersOf(meeting).length,
    decisionsFound: ledger.decisions.length,
    actionsFound: ledger.actions.length,
    conflictsFound: ledger.conflicts.length,
    duplicatesFolded: ledger.duplicatesFolded,
    unassignedActions: ledger.actions.filter(
      (action) => action.owner.status === "unassigned",
    ).length,
    ambiguousOwners: ledger.actions.filter(
      (action) => action.owner.status === "ambiguous",
    ).length,
    actionsMissingDueDate: ledger.actions.filter((action) => !action.due).length,
    elapsedMs,
  };
}
