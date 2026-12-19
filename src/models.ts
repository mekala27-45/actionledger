// Core data model for actionledger.
//
// A meeting transcript goes in. A ledger comes out: decisions, action
// items with owners and due dates, conflicts that need a human call, and
// follow up drafts that stay drafts until a person approves them.
// Every extracted item carries the transcript lines it came from, so a
// reader can always check the source instead of trusting the summary.

export interface TranscriptLine {
  /** 1 based line number in the original transcript text. */
  lineNumber: number;
  /** Speaker name as written, or null for header and continuation lines. */
  speaker: string | null;
  /** Timestamp as written, for example 00:04:31, or null when absent. */
  timestamp: string | null;
  /** Seconds from meeting start when the timestamp parsed cleanly. */
  timestampSeconds: number | null;
  /** Spoken text with the speaker and timestamp prefix removed. */
  text: string;
}

export interface Meeting {
  title: string | null;
  /** Meeting date as an ISO calendar date, YYYY-MM-DD, when known. */
  date: string | null;
  attendees: string[];
  lines: TranscriptLine[];
}

export interface Citation {
  lineNumber: number;
  speaker: string | null;
  timestamp: string | null;
  /** Short excerpt of the source line, for display next to the claim. */
  excerpt: string;
}

export interface Decision {
  id: string;
  text: string;
  citations: Citation[];
  /** Pattern family that produced this decision, for audit. */
  basis: string;
}

export type OwnerStatus = "resolved" | "ambiguous" | "unassigned" | "unknown";

export interface OwnerResolution {
  status: OwnerStatus;
  /** Full attendee name when resolved, otherwise null. */
  owner: string | null;
  /** Candidate full names when the spoken name matched more than one attendee. */
  candidates: string[];
  /** The name as spoken in the transcript, when one was spoken. */
  spokenName: string | null;
}

export interface DueDate {
  /** ISO calendar date, YYYY-MM-DD. */
  date: string;
  /** Phrase in the transcript that produced this date, for example "by Friday". */
  phrase: string;
  /** How the date was derived: explicit, weekday, relative, or boundary. */
  kind: "explicit" | "weekday" | "relative" | "boundary";
}

export interface ActionItem {
  id: string;
  text: string;
  owner: OwnerResolution;
  due: DueDate | null;
  citations: Citation[];
  /** Pattern family that produced this action, for audit. */
  basis: string;
  flags: string[];
}

export interface Conflict {
  id: string;
  kind: "owner" | "due_date" | "owner_and_due_date";
  /** Action ids that disagree with each other. */
  actionIds: string[];
  detail: string;
  citations: Citation[];
}

export interface Ledger {
  title: string | null;
  date: string | null;
  attendees: string[];
  decisions: Decision[];
  actions: ActionItem[];
  conflicts: Conflict[];
  /** Count of duplicate action mentions folded into a kept action. */
  duplicatesFolded: number;
  warnings: string[];
}

export type DraftStatus = "draft_pending_approval" | "approved" | "sent";

export interface FollowUpDraft {
  id: string;
  /** Owner the draft is addressed to, or null for the unassigned bucket. */
  recipient: string | null;
  subject: string;
  body: string;
  actionIds: string[];
  status: DraftStatus;
  approvedBy: string | null;
}

export interface RunReport {
  linesParsed: number;
  speakersSeen: number;
  decisionsFound: number;
  actionsFound: number;
  conflictsFound: number;
  duplicatesFolded: number;
  unassignedActions: number;
  ambiguousOwners: number;
  actionsMissingDueDate: number;
  elapsedMs: number;
}

export function citationFor(line: TranscriptLine): Citation {
  const excerpt =
    line.text.length > 140 ? line.text.slice(0, 137).trimEnd() + "..." : line.text;
  return {
    lineNumber: line.lineNumber,
    speaker: line.speaker,
    timestamp: line.timestamp,
    excerpt,
  };
}

export function formatCitation(citation: Citation): string {
  const parts = [`L${citation.lineNumber}`];
  if (citation.timestamp) parts.push(citation.timestamp);
  if (citation.speaker) parts.push(citation.speaker);
  return `[${parts.join(", ")}]`;
}
