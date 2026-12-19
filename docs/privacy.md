# Privacy

Meeting transcripts are sensitive by default. They contain names, plans, disagreements, and often contact details and meeting links. actionledger treats the transcript as local data that never leaves the machine.

## What stays local

- Parsing, extraction, reconciliation, and drafting all run in process. There are no network calls anywhere in the package.
- No telemetry, no analytics, no crash reporting.
- Files are read only from paths the caller passes to the command line. Output goes to the terminal or to a caller chosen redirect. The library writes nothing on its own.
- Drafts cannot send. The approval gate returns an approved payload to the caller, and delivery through any channel is the caller decision, with the caller tooling.

## Redaction

Rendered summaries and follow up drafts redact email addresses, phone numbers, and URLs by default. Citation excerpts pass through the same redaction before display. Redaction is a safety net for sharing, not a guarantee: names, project details, and anything sensitive said in plain words remain visible, so a person should still read a summary before sharing it outside the meeting group.

## What the ledger keeps

A ledger record holds the meeting title, date, attendee names, extracted decisions and actions, owners, due dates, flags, and citations. Citations are line numbers, speaker, timestamp, and a short excerpt of the source line. The full transcript is not copied into the ledger. JSON output contains exactly these fields, so a caller storing ledgers can see what is being stored.

## Fairness note

Extraction reads commitment language only. It does not score speakers, rank participation, or infer sentiment or performance. Owner resolution uses the attendee roster and the spoken name, nothing else. An ambiguous name stays ambiguous for every attendee equally, and unassigned work is reported as unassigned rather than attributed by seniority, speaking time, or role.
