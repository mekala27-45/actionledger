// Extractor adapter interface.
//
// The deterministic extractor is the default and the only extractor
// that ships here. It needs no keys, no network, and no paid service,
// and its behavior is fully covered by the test suite and evaluation.
//
// A hosted model can plug in behind the same interface later. The
// contract is strict on purpose: whatever the extractor, every item it
// returns must cite real transcript lines, owners must resolve through
// the same roster rules, and drafts still wait for human approval.
// `validateExtraction` enforces the citation part of that contract so a
// future adapter cannot return claims with invented sources.

import { extract } from "./extract.ts";
import type { Extraction } from "./extract.ts";
import type { Meeting } from "./models.ts";

export interface ExtractorAdapter {
  name: string;
  extract(meeting: Meeting): Extraction;
}

export const deterministicAdapter: ExtractorAdapter = {
  name: "deterministic",
  extract(meeting: Meeting): Extraction {
    return extract(meeting);
  },
};

export interface ValidationResult {
  valid: boolean;
  problems: string[];
}

/**
 * Check that every decision and action cites at least one real line,
 * that cited excerpts actually appear on those lines, and that owners
 * are either on the roster or explicitly unresolved.
 */
export function validateExtraction(
  meeting: Meeting,
  extraction: Extraction,
): ValidationResult {
  const problems: string[] = [];
  const byLine = new Map(meeting.lines.map((line) => [line.lineNumber, line]));

  const checkCitations = (label: string, citations: Extraction["actions"][number]["citations"]) => {
    if (citations.length === 0) {
      problems.push(`${label} has no citations.`);
      return;
    }
    for (const citation of citations) {
      const line = byLine.get(citation.lineNumber);
      if (!line) {
        problems.push(`${label} cites missing line ${citation.lineNumber}.`);
        continue;
      }
      const excerptCore = citation.excerpt.replace(/\.\.\.$/, "").trim();
      if (excerptCore && !line.text.includes(excerptCore.slice(0, 40))) {
        problems.push(
          `${label} excerpt does not match line ${citation.lineNumber}.`,
        );
      }
    }
  };

  for (const decision of extraction.decisions) {
    checkCitations(`Decision ${decision.id}`, decision.citations);
  }
  for (const action of extraction.actions) {
    checkCitations(`Action ${action.id}`, action.citations);
    if (
      action.owner.status === "resolved" &&
      action.owner.owner !== null &&
      meeting.attendees.length > 0 &&
      !meeting.attendees.includes(action.owner.owner)
    ) {
      problems.push(
        `Action ${action.id} owner ${action.owner.owner} is not on the attendee roster.`,
      );
    }
    if (action.owner.status === "ambiguous" && action.owner.candidates.length < 2) {
      problems.push(`Action ${action.id} is ambiguous with fewer than two candidates.`);
    }
  }

  return { valid: problems.length === 0, problems };
}
