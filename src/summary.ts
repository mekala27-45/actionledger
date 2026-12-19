// Summary rendering and follow up drafts.
//
// Every summary line ends with its source citations. A reader who
// doubts a decision or an owner can open the transcript at that line
// instead of rewatching the meeting.
//
// Follow up drafts are grouped by owner. A draft is inert text with a
// status. It moves to approved only through `approveDraft` with a named
// approver, and `sendDraft` refuses anything that is not approved.
// Even then, sending means handing the approved payload back to the
// caller. This package has no mail transport and makes no network
// calls, so nothing leaves the machine from here.

import type { FollowUpDraft, Ledger } from "./models.ts";
import { formatCitation } from "./models.ts";
import { redact } from "./privacy.ts";

function ownerLabel(action: Ledger["actions"][number]): string {
  if (action.owner.owner) return action.owner.owner;
  if (action.owner.status === "ambiguous") {
    return `ambiguous (${action.owner.candidates.join(" or ")})`;
  }
  if (action.owner.status === "unknown" && action.owner.spokenName) {
    return `${action.owner.spokenName} (not on roster)`;
  }
  return "unassigned";
}

export function renderSummary(ledger: Ledger): string {
  const out: string[] = [];
  out.push(`# ${ledger.title ?? "Meeting notes"}`);
  if (ledger.date) out.push(`Date: ${ledger.date}`);
  if (ledger.attendees.length > 0) {
    out.push(`Attendees: ${ledger.attendees.join(", ")}`);
  }
  out.push("");

  out.push("## Decisions");
  if (ledger.decisions.length === 0) out.push("- None recorded.");
  for (const decision of ledger.decisions) {
    const cites = decision.citations.map(formatCitation).join(" ");
    out.push(`- ${redact(decision.text)} ${cites}`);
  }
  out.push("");

  out.push("## Action items");
  if (ledger.actions.length === 0) out.push("- None recorded.");
  for (const action of ledger.actions) {
    const cites = action.citations.map(formatCitation).join(" ");
    const due = action.due ? `due ${action.due.date}` : "no due date";
    out.push(
      `- [${action.id}] ${redact(action.text)} — owner: ${ownerLabel(action)}, ${due} ${cites}`,
    );
  }
  out.push("");

  if (ledger.conflicts.length > 0) {
    out.push("## Conflicts to resolve");
    for (const conflict of ledger.conflicts) {
      const cites = conflict.citations.map(formatCitation).join(" ");
      out.push(`- ${redact(conflict.detail)} ${cites}`);
    }
    out.push("");
  }

  const flagged = ledger.actions.filter((action) => action.flags.length > 0);
  if (flagged.length > 0) {
    out.push("## Needs a human call");
    for (const action of flagged) {
      out.push(`- [${action.id}] ${redact(action.text)}: ${action.flags.join(", ")}`);
    }
    out.push("");
  }

  if (ledger.warnings.length > 0) {
    out.push("## Warnings");
    for (const warning of ledger.warnings) out.push(`- ${warning}`);
    out.push("");
  }

  return out.join("\n").trimEnd() + "\n";
}

export function buildDrafts(ledger: Ledger): FollowUpDraft[] {
  const byRecipient = new Map<string | null, Ledger["actions"]>();
  for (const action of ledger.actions) {
    const key = action.owner.owner;
    const bucket = byRecipient.get(key) ?? [];
    bucket.push(action);
    byRecipient.set(key, bucket);
  }

  const drafts: FollowUpDraft[] = [];
  let count = 0;
  // Named owners first, alphabetical, then the unassigned bucket last.
  const recipients = [...byRecipient.keys()].sort((a, b) => {
    if (a === null) return 1;
    if (b === null) return -1;
    return a.localeCompare(b);
  });

  for (const recipient of recipients) {
    const actions = byRecipient.get(recipient) ?? [];
    count += 1;
    const title = ledger.title ?? "the meeting";
    const lines: string[] = [];
    if (recipient) {
      lines.push(`Hi ${recipient.split(" ")[0]},`);
      lines.push("");
      lines.push(`From ${title}${ledger.date ? ` on ${ledger.date}` : ""}, your action items:`);
    } else {
      lines.push(`Unassigned action items from ${title}${ledger.date ? ` on ${ledger.date}` : ""}.`);
      lines.push("These need an owner before anyone can act on them:");
    }
    lines.push("");
    for (const action of actions) {
      const due = action.due ? ` (due ${action.due.date})` : " (no due date set)";
      const cites = action.citations.map(formatCitation).join(" ");
      lines.push(`- ${redact(action.text)}${due} ${cites}`);
    }
    if (ledger.decisions.length > 0 && recipient) {
      lines.push("");
      lines.push("Decisions from the same meeting:");
      for (const decision of ledger.decisions) {
        const cites = decision.citations.map(formatCitation).join(" ");
        lines.push(`- ${redact(decision.text)} ${cites}`);
      }
    }
    lines.push("");
    lines.push("Reply here if an owner or date looks wrong.");

    drafts.push({
      id: `draft-${count}`,
      recipient,
      subject: `Action items from ${title}${ledger.date ? ` (${ledger.date})` : ""}`,
      body: lines.join("\n"),
      actionIds: actions.map((action) => action.id),
      status: "draft_pending_approval",
      approvedBy: null,
    });
  }

  return drafts;
}

export function approveDraft(draft: FollowUpDraft, approver: string): FollowUpDraft {
  if (!approver.trim()) {
    throw new Error("Approval needs a named approver.");
  }
  if (draft.status === "sent") {
    throw new Error(`Draft ${draft.id} was already sent and cannot be approved again.`);
  }
  return { ...draft, status: "approved", approvedBy: approver.trim() };
}

export interface SendPayload {
  draftId: string;
  recipient: string | null;
  subject: string;
  body: string;
  approvedBy: string;
}

/**
 * Hand an approved draft back to the caller for delivery through
 * whatever channel the caller owns. Throws for unapproved drafts.
 * This function performs no network or mail operation itself.
 */
export function sendDraft(draft: FollowUpDraft): { draft: FollowUpDraft; payload: SendPayload } {
  if (draft.status !== "approved" || !draft.approvedBy) {
    throw new Error(
      `Draft ${draft.id} is ${draft.status}. Nothing sends without approval.`,
    );
  }
  return {
    draft: { ...draft, status: "sent" },
    payload: {
      draftId: draft.id,
      recipient: draft.recipient,
      subject: draft.subject,
      body: draft.body,
      approvedBy: draft.approvedBy,
    },
  };
}
