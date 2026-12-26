---
name: diff-and-tell-draft-review
description: Create or update a side-by-side HTML review of proposed edits or two drafts with point-by-point explanations, author decisions, and comments. Skip routine editing, peer review, code diffs, and chat-only comparisons.
license: MIT
---

Requires Node.js 22+ at runtime and pnpm for dependency installation.

Keep the original intact. Reuse the edits and reasons in one task-specific UTF-8 Markdown file in the writing workspace. Run there, substituting this skill's directory for SKILL_DIR and using the actual filenames.

- For proposals run `node "SKILL_DIR/scripts/review.mjs" original.md review.md`
- For two drafts run `node "SKILL_DIR/scripts/review.mjs" original.md revised.md review.md`

Group edits by the decision the author can make independently. Explain each in the user's language. Use original (L) or revised (R) line numbers, 1-based and inclusive.

````markdown
## L12-L14
Putting the deadline first makes it easier to find.

~~~replace
By Friday, send the signed form to the coordinator.
~~~
````

Proposals need at least one `replace` block. Use one per non-overlapping L range. To insert, repeat an adjacent line in the replacement. An empty block deletes the range. Omit the block to explain retained text. Add `--export revised.md` only for a full draft.

With two drafts, write notes only. Prefer L for edits and deletions, R for additions. If locations are unclear, run `node "SKILL_DIR/scripts/review.mjs" --list original.md revised.md` first.

Check coverage and warnings. Fix misplaced notes, allowing deliberate gaps. Link the reported HTML. Skip routine HTML inspection and duplicate write-ups.

For follow-up reviews, honor the author's feedback for that round. A comment alone leaves the decision open. Apply a collective choice only to changes with neither decision nor comment.
