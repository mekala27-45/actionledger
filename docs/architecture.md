# Architecture

actionledger is a pipeline of small modules with one direction of data flow. A transcript enters at one end, a ledger with citations exits at the other, and drafts branch off the ledger behind an approval gate. No module reaches back upstream, and no module performs network or mail operations.

## Modules

- `src/models.ts` — shared types: meeting, transcript line, decision, action item, conflict, ledger, draft, run report. Citations are part of the model, not a rendering afterthought, so no stage can produce an uncited claim without the type system noticing.
- `src/transcript.ts` — parsing. Headers, attendees, speakers, timestamps, continuation lines. Line numbers are assigned here and never change downstream, which is what makes citations stable.
- `src/dates.ts` — due date resolution against the meeting date. All rules are stated in the module header and pinned by tests, because date phrases are where meeting tools quietly disagree with humans.
- `src/extract.ts` — decision and action extraction plus owner resolution. Pattern families are ordered strongest signal first: explicit labels, assignment questions, named commitments, speaker commitments, unassigned forms. Each item records its basis, the pattern family that produced it, for audit.
- `src/ledger.ts` — reconciliation. Duplicate folding, conflict detection, warnings, run report. This is the only stage that compares actions against each other.
- `src/summary.ts` — cited summary rendering, draft grouping, and the approval gate. Rendering redacts contact details through `src/privacy.ts`.
- `src/privacy.ts` — email, phone, and link redaction for anything rendered for sharing.
- `src/adapter.ts` — extractor interface and citation validation. The deterministic extractor is the default. A future hosted model adapter must satisfy the same contract.
- `src/evaluate.ts` — labeled synthetic transcripts, metrics, and quality gates for continuous integration.
- `src/cli.ts` — demo, notes, and eval commands. The only module that reads files or writes to the terminal.

## Design decisions

### Explicit language only

The extractor recognizes commitment language, not intent. "We could migrate" and "the report still needs work" produce nothing. This trades recall on implied actions for precision on stated ones, because a false action assigned to a real person costs more trust than a flagged gap. Assignment questions are the one borderline case kept, flagged `assignment_request`, because the request itself is real even when acceptance is not in the transcript.

### Owners never guess

Owner resolution has four outcomes: resolved, ambiguous, unknown, unassigned. Only the first carries a name. Ambiguous keeps the candidate list so a person can pick in one glance. Unknown preserves the spoken name. Unassigned is a first class state with a warning, not an error to paper over by assigning the speaker.

### Conflicts surface, duplicates fold

Reconciliation compares task text similarity first, then owner and date agreement. Agreement folds, disagreement conflicts. The order matters: two mentions of the same task with different owners are the exact failure mode this tool exists to catch, so they must never merge into a single confident record.

### Citations are the audit trail

Every decision, action, and conflict cites transcript lines with speaker and timestamp when present. Summary rendering appends citations to every line. The adapter validator checks that cited excerpts actually appear on the cited lines, so a future extractor cannot fabricate provenance.

### Drafts are inert until approved

A draft is text plus a status. Approval needs a named approver. Sending an unapproved draft throws. Sending an approved draft returns a payload to the caller and marks the draft sent; there is no transport in this package. The gate is in the library, not just the command line, so embedding code inherits it.

### Deterministic core, adapter seam

The default extractor needs no keys, no network, and no paid service, and its behavior is fully testable offline. The adapter interface exists so a hosted model can be evaluated against the same fixtures and citation contract before it is trusted with real transcripts. Until then, deterministic behavior is the product.

## Observability

Each run produces a report: lines parsed, speakers seen, decisions, actions, conflicts, duplicates folded, unassigned count, ambiguous count, missing due dates, and elapsed time. The command line prints it with every summary and includes it in JSON output. Warnings name the specific data problem, such as a missing meeting date that blocks relative date resolution, instead of failing the whole run.

## Testing

49 tests in the built in Node test runner, grouped by module: transcript parsing, date rules, extraction and owner resolution, reconciliation, summary and approval gate, and evaluation gates. Continuous integration runs the tests, the evaluation gates, and the demo on Node 22 and 24.
