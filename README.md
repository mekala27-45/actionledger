# actionledger

Meeting notes and action item generator in TypeScript. A transcript goes in, a ledger comes out: decisions, action items with owners and due dates, conflicts that need a human call, and follow up drafts that stay drafts until a person approves them. Every item cites the transcript lines it came from.

[Open the meeting review](https://mekala27-45.github.io/actionledger/) · [Offline use and review rules](desk/README.md)

The sample assigns one migration report to Priya by Friday and to Marcus by Monday. Compare lines 6, 12 and 14, keep the right commitment and resolve the two open assignments. Preview each person’s follow-up before downloading the approved drafts. The browser runs the same extraction and reconciliation code as the CLI.

## Problem and user

Meeting notes fail in predictable ways. A commitment gets said twice with two different owners, and both people assume the other one has it. A due date moves mid meeting and nobody notices which date won. An action lands on a first name shared by two attendees. A summary states all of it confidently, with no way to check the source without rewatching the recording.

actionledger is for the person who owns follow through after a meeting: a team lead, a program manager, or anyone tired of dropped actions. It extracts only explicit commitment language, resolves owners against the attendee roster without guessing, folds restatements, surfaces disagreements as conflicts instead of merging them away, and drafts follow ups that cannot send without named approval.

## Quickstart

Requires Node 22 or newer. There are no dependencies and no build step. The TypeScript uses erasable syntax only, so Node type stripping runs it directly.

```bash
node src/cli.ts demo
node src/cli.ts notes examples/platform-sync.txt
node src/cli.ts notes examples/ambiguous-owners.txt --drafts
node src/cli.ts notes examples/platform-sync.txt --json
node src/cli.ts eval
node --test
```

The demo runs a scripted platform sync with a duplicate restatement, an owner and date conflict, an ambiguous first name, and an unassigned action. It prints the cited summary, the run report, the follow up drafts, and proof that the approval gate holds before approval and opens after it.

## Transcript format

Plain text. Header lines are optional but recommended, because relative due dates resolve against the meeting date and owners resolve against the attendee roster.

```text
Title: Weekly platform sync
Date: 2026-12-15
Attendees: Priya Nair, Marcus Lee, Elena Brooks

[00:01] Priya Nair: We decided to freeze schema changes until January.
[00:03] Priya Nair: Priya will send the migration report by Friday.
Marcus Lee: I will draft the rollback plan by tomorrow.
```

Timestamps may be `[mm:ss]` or `[hh:mm:ss]`. Speaker prefixes may be full names or first names. Continuation lines attach to the previous speaker and keep their own line number, so citations always match the source file. See `examples/` for two complete transcripts.

## What gets extracted

Decisions come from explicit decision language: "we decided to", "we agreed to", "decision:", "final call:", "we are going with", "we approved". A negated decision keeps its negation.

Actions come from explicit commitment language:

- "Priya will send the report by Friday"
- "I will draft the rollback plan by tomorrow" (owner is the speaker)
- "Action: Marcus to update the runbook"
- "Can Elena handle the vendor call by Thursday?" (flagged as an assignment request, since acceptance is not in the transcript)
- "We need Tom to review the contract", "Elena owns the migration plan", "Assign the audit to Marcus"
- "Someone should rotate the credentials" and "We need to update the runbook" (kept, flagged unassigned)

Questions, hypotheticals ("we could", "if we hire"), and past reports ("Marcus shipped it yesterday") do not become commitments. Availability ("Priya will be out Friday") does not either. That bias is deliberate: a ledger that invents work is worse than one that flags a borderline line for a person.

## Owner resolution

Owners resolve against the attendee roster, never by guessing:

- A full name match resolves directly. A first name resolves when exactly one attendee has it.
- A first name shared by two attendees stays ambiguous, with both candidates listed and the action left unassigned.
- A name that is not on the roster is unknown and flagged, with the spoken name preserved.
- No named owner means unassigned and flagged. Actions are never silently handed to the speaker or the organizer.

## Due dates

Relative phrases resolve against the meeting date, in calendar days, with rules stated in `src/dates.ts` and pinned by tests:

- "by Friday" is the coming Friday, today when said on a Friday. "by next Friday" is never today or tomorrow; it lands at least four days out.
- "tomorrow", "in three days", "in two weeks", "end of day", "end of week" (Friday of the meeting week), and "next week" (Monday of next week) all resolve.
- Explicit dates ("December 22", "2026-12-20") win over relative phrases in the same sentence. A month and day with no year rolls to next year when it is long past, which matches December speech.
- No date phrase means no due date, flagged. Nothing invents a deadline.

## Duplicates and conflicts

The same commitment is often said at assignment time and again in the wrap up. Mentions with near identical task text, the same owner, and the same or missing due date fold into one action that keeps every citation, and a restatement can fill a missing owner or date.

Near identical task text with different owners or different due dates does not fold. Both actions stay, flagged `in_conflict`, with a conflict record naming the disagreement and citing both lines. Picking a winner silently is how work gets dropped, so the ledger asks a person instead.

Similarity is token based with a high threshold, so two different tasks that share a verb ("send the migration report", "send the budget summary") stay separate.

## Follow up drafts and the approval gate

Drafts group actions by owner, with the unassigned bucket last, and include the meeting decisions for context. Every draft starts as `draft_pending_approval`.

- `approveDraft` requires a named approver.
- `sendDraft` throws for anything not approved.
- Even after approval, sending only hands the payload back to the caller. This package has no mail transport and makes no network calls, so nothing leaves the machine from here. Delivery stays with a channel the caller owns.

## Privacy

Transcripts contain email addresses, phone numbers, and meeting links that do not belong in a shared summary. Rendered summaries and drafts redact all three by default. The ledger stores citations as line numbers plus short excerpts, and excerpts pass through the same redaction before display. Nothing is uploaded anywhere. See `docs/privacy.md`.

## Evaluation

`node src/cli.ts eval` runs 12 labeled synthetic transcripts with 26 expected actions, covering shared first names, restatements, owner conflicts, date conflicts, assignment questions, unknown names, and distractor lines.

Current results: decision precision 1.000, decision recall 1.000, action precision 1.000, action recall 1.000, owner accuracy 1.000, date accuracy 1.000, conflict precision 1.000, conflict recall 1.000, citation coverage 1.000.

Owner accuracy counts an expected unresolved owner as correct only when the extractor also leaves it unresolved, so guessing an ambiguous owner is penalized. Synthetic fixtures prove extraction, resolution, and reconciliation logic. They do not prove performance on real meeting speech, which is messier, with interruptions, half sentences, and implied owners. The extractor interface in `src/adapter.ts` is where a hosted model would plug in later, under the same citation contract: `validateExtraction` rejects items whose citations do not match real transcript lines.

## Architecture

```text
transcript text
      |
      v
transcript.ts   headers, speakers, timestamps, line numbers
      |
      v
extract.ts      decisions, actions, owner resolution   dates.ts
      |                                                  due dates
      v
ledger.ts       duplicate folding, conflict detection, warnings
      |
      +--> summary.ts   cited summary, drafts, approval gate
      +--> cli.ts       demo, notes, eval
      +--> evaluate.ts  labeled fixtures and quality gates
```

`docs/architecture.md` covers module boundaries and design decisions. The default extractor is deterministic and offline, needs no keys, and its behavior is fully covered by 49 tests in the built in Node test runner.

## Limits

- Extraction reads explicit commitment language only. Implied ownership ("the report still needs work" said while looking at Priya) is missed by design and stays a human job.
- One action per sentence. A sentence assigning two tasks to two people keeps the first pattern match.
- Due dates are calendar days. Times of day and time zones are not modeled.
- Conflict detection compares task text similarity. The same task described in very different words will not collide, and neither will a conflict hiding across two meetings.
- English transcripts only. Name patterns assume capitalized names.
- No calendar, mail, or task tracker integration ships here. The JSON output and approved draft payloads are the integration surface.

## Roadmap

- Multi action sentences with per clause owners.
- Cross meeting ledger merge, so an action restated next week folds into the original with its history.
- A hosted model adapter behind the existing interface, gated by the same citation validation and evaluation fixtures.
- Task tracker export formats for the approved, resolved subset of the ledger.

## License

MIT. See `LICENSE`.
