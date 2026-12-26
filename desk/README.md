# Meeting review

Open [ActionLedger](https://mekala27-45.github.io/actionledger/) or save `docs/index.html` and use it offline. The file contains the sample meeting, styles, TypeScript extraction logic and the review controls. No remote resources or mail transport are used.

## Walk through the sample

1. Compare lines 6, 12 and 14. Two mentions agree on Priya and Friday. A third says Marcus and Monday. Choose Priya or keep both as separate tasks.
2. Choose **Next open**. Assign the rotation to Marcus, save, and move to the next open item. Pick Alex Chen from the roster and save.
3. Open **Review drafts**. Expand each recipient to check their tasks, deadlines, citations and decisions. With Priya selected in step 1 there are five tasks in four drafts.
4. Enter a reviewer name and approve. Download the draft text or the JSON review record. Undo an edit and verify that approval clears.

Select a numbered passage to open its action. Use J and K to move through the action index. The Decisions tab links back to the transcript. For an annotation with several action numbers, click again to cycle through them. On a phone, use **Read cited lines** to jump between the note and the source.

## Review deadline collisions

In **Review drafts**, expand **Check deadlines**. Choose **Same owner & day** to review tasks that share both a resolved owner and a date. Missing dates and owners have separate filters. A task can appear under both missing fields. The counts describe tasks, not pairs. A shared deadline is a prompt for review, not a workload estimate. The filters only change the visible list. They do not remove work from drafts or change approval.

## Check deadlines across recipients

Open **Review drafts** and expand **Check deadlines**. The list puts the earliest commitment first and undated tasks last. Select a task to return to its cited passage and edit the owner or date. Reopen the drafts to verify the change. The list excludes discarded alternatives and unresolved disputes.

Under **New transcript**, choose an example, select **Load sample**, then **Open meeting**. Onboarding has two attendees named Alex. Release has three dated commitments ready to review. Loading a sample replaces text in the input box. Opening it clears the current meeting and its sign-off.

## Review rules

The transcript stays unchanged. Each group of connected conflicts must be resolved by retaining a single alternative or keeping all as separate tasks. An omitted alternative stays in the JSON audit with its source line numbers. Unresolved groups are excluded from previews. Every retained task needs an owner for approval. Dates are optional. Unsaved owner and date changes stay in the current tab as you switch actions. Choose **Review edits** to return to the first pending change. Save or discard each one before reviewing the drafts, switching which tasks to keep or undoing a saved change. Editing an approved draft clears sign-off immediately, even if you later discard the edit. Edits, a changed conflict choice or undo clear approval. Undo keeps up to 100 saved changes in the tab.

A typed reviewer name records local sign-off. It provides no identity verification. The app cannot send a message. Closing or refreshing clears the session. Previously downloaded copies remain on disk.

Use the **New transcript** dialog for plain English text in the [example format](review.txt). Include an ISO meeting date, a comma-separated attendee roster and one speaker turn per line. The browser limits input to 32,000 characters, 300 lines, 1,500 characters per turn, 400 sentences and 100 attendees. The parser relies on explicit commitment phrases. Task similarity can miss a paraphrase or join two different tasks. Check the source before approving.

The input area shows the pasted text as entered. Rendered text and exports use the package's email, phone and link masking patterns. Names, business details and unrecognized formats may remain visible. Review before sharing.

## Rebuild

Use a current Node 22 or 24 release with TypeScript stripping. From the repository root run

```sh
node desk/build.mjs
node desk/build.mjs --check
node --test
```

The build wraps the named local modules in dependency order. No external packages are needed. Hosted tests also exercise the single HTML file in Chrome at 360 and 1,360 pixels.
