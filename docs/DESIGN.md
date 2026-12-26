# Diff & Tell tool design

[简体中文](DESIGN.zh-CN.md) · [Product design](PRODUCT.md)

**Purpose.** This document translates the product design into principles and constraints for developing and maintaining Diff & Tell.

**Maintenance.** Record lasting requirements, problems that have arisen and could recur, and deliberate preferences among reasonable alternatives. Leave details that follow from these principles and specific style values in the implementation. Base decisions on confirmed discussions. Do not infer intent from the implementation. Revise only the affected passages and update both languages together. Keep product positioning and goals in the product design document.

## 1. Architecture and responsibilities

### Division of work between agent and tool

Agents can already read large files, select passages, and make local edits. The tool fits the existing writing workflow and leaves those operations, including section extraction, to the agent.

Style, scope, editing technique, and subject-specific conventions remain with the user and agent. The tool aligns the drafts, presents the explanations, and verifies the source text.

### Stateless operation and short rounds of revision

A short round of revision centers on one original. The only documents to maintain are the original, the review file, and a revised draft if one exists. The writing workflow and Git handle integration and long-term version control.

Each run uses the current inputs and rendering resources. There is no hidden project state, persistent numbering, note database, or additional model call. The page holds decisions and comments in memory during review.

### Shared implementation and independent use

The skill and CLI share the same core logic and runtime resources. Use one set of runtime dependencies for standalone installation and repository development.

The skill runs independently of the development repository and any writing project. Resolve resources relative to the script and user paths relative to the working directory. Support offline use after installation and offline reading of the standalone HTML page.

## 2. Inputs and alignment

### Editorial suggestions and comparison units

The rationale determines the boundaries of an editorial suggestion. A comparison unit determines which passages appear together. How the two correspond depends on the available inputs.

| Inputs | Comparison units | Revised text |
|---|---|---|
| Original and proposals | One per explicit replacement | Splice retained text and replacements in order, export on demand |
| Two drafts and notes | Infer from matching blocks and the changes between them | Use the supplied revision |

### Structured proposals

Comparing the final drafts can merge adjacent edits or split a suggestion across paragraphs. It cannot reliably recover the original boundaries. Use the range of each `replace` entry directly.

Use original line coordinates. Keep adjacent edits separate and preserve a single edit across several paragraphs. The page and the exported draft must show the same revision derived from the original replacements.

### Two existing drafts

Anchor on identical blocks in order. Align intervening blocks by order when the counts and block types correspond. Preserve independent paragraphs and side-specific notes for splits or merges. Empty sides indicate additions or deletions. Alignment aids reading and does not establish semantic equivalence. Use proposals when boundaries must be explicit.

### Moving between the two input modes

Maintain one proposal file during discussion. Export a continuous revision only when needed. Once that draft is edited independently, compare the actual drafts. Use only the notes from the review file. Previous replacement blocks no longer apply.

Both paths share annotation placement, word highlighting, source checks, and rendering.

## 3. Notes, locations, and verification

### Point-by-point explanations

Both modes use point-by-point explanations. In a proposal, the edit and its reason belong in the same entry. With two drafts, each note refers to a passage, including text deliberately left unchanged. Keep explanations in the Markdown review file without a separate CLI option for a brief explanation. Individual notes may be blank. If no notes are needed, supply an empty file in two-draft mode.

### Line numbers and ranges

Prefer line numbers from the same original throughout a short round of revision. `L` refers to the original and `R` to the current revision. Number lines from 1 and include both endpoints. Anchor deletions on `L` and additions with no original counterpart on `R`.

Locations belong to this run. There is no persistent numbering scheme. Check the lines again when drafts change. The tool does not migrate notes.

### Note placement and coverage

The number and ranges of notes do not determine comparison units. Several notes can refer to one change, and one note can cover several changes. Display each nonempty note once.

| Item | What it refers to |
|---|---|
| Note range | The lines the agent identifies in the original or revised draft |
| Placement | The first change in its range on the indicated side, or the start of the range if unchanged |
| Coverage | Every changed unit the range touches on the indicated side, counted once |
| Author decision | The whole change under review |

Report notes on unchanged text and unplaced notes separately. Coverage reflects the locations of notes. The writer and agent assess whether the explanations are meaningful.

### Source reconstruction and error handling

Each side must reconstruct its input in order. Splitting, highlighting, and previewing must preserve the source text. Never overwrite input files or replace an existing draft with a different revision on export.

Reject overlapping and out-of-bounds replacements without guessing the intended edit. Report both review and draft positions in diagnostics. List unplaced notes separately without dropping them or attaching them to nearby text. Keep the drafts readable.

## 4. Reading and interaction

### Reading modes and context

Authors can focus on one suggestion, jump between changes, or read the whole draft to judge an edit in context. They can continue reading without confirming each suggestion.

The comparison view places changed units side by side. The changes-only view keeps relevant ancestor headings and lets readers expand intervening context.

When reading either draft continuously, derive paragraphs, math, and numbering from its complete source. Preserve whole paragraphs and equations even when a proposal covers only part of one.

### Navigation and progress

The outline follows visible headings. Preserve a selected change during layout changes. During free scrolling, follow the visible text and exclude folded context. Keep the last change number through gaps so the counter does not repeatedly switch back to the total.

Several changes may share a scroll position in a short draft or near the end of a page. A jump from the outline, a line link, the navigation buttons, or the feedback summary must set the counter, margin marker, and next navigation step to the chosen change even when the page stays still.

In Compare and Changes, short ticks in the margin follow the order of the changes. A longer tick indicates the reading position. Vermilion marks changes with an author decision or comment. Scrolling past a change does not imply review. Authors can respond only to exceptions, so a response count cannot measure completion.

### Visual hierarchy and reading density

Keep the manuscript prominent. A minimal interface must preserve legibility and efficient interaction. Both the manuscript and the explanations need to support sustained reading. Use placement and typography to distinguish them. Avoid styling explanations like small, low-contrast labels.

Set controls, explanations, and author comments in sans serif. Offer a choice of typeface and size for body text. Default to serif for LaTeX and sans serif for other text. Margin notes move below unchanged text when space is limited. On narrow screens, show the original before the revision.

A permanent row of controls under every suggestion can interrupt reading even when it adds no height. The controls and the decision share the space below each change. Only the author’s comments and the open editor add height to the manuscript.

### Controls and motion

Place explanations beside the relevant text. Omit a redundant line reference when the comparison already identifies the range. Highlighting the passage on hover caused repeated flashes as explanations scrolled under the pointer. Highlight the passage only when a reader selects its line reference by pointer, touch, or keyboard.

Button hit areas can extend beyond their visible backgrounds. Until the author decides, hovering over the pen or an adjacent explanation temporarily reveals the controls. Explanations inside separate columns and empty space across the page should not trigger them.

Closing on pointer exit after a click interrupted authors moving between choices. Keep the controls open after a click until a second click on the trigger, an outside click, a choice, or Escape. Support activation by touch and keyboard. Show only one set of controls at a time.

Let the selected button transition in place to an icon and a label showing the decision. Keep the result visible on hover until the author explicitly reopens it to change or undo the decision. Mark comments with a vertical vermilion line and retain its hover animation.

Keep keyboard focus visible. Avoid a lingering outline after confirming a comment or choosing a menu option. Use motion to explain local state changes. Allow the next action immediately and respect reduced motion preferences.

### Content previews and length metrics

Previews of headings, equations, and figures aid reading. Use the source to verify edits. Expose changed source when previews look identical.

Measure length the same way across formats. Avoid expanding LaTeX or other format parsers solely to count words. Count non-whitespace characters and estimate words on the complete sources, including markup, formulas, and code. Keep counts independent of block boundaries, preview support, and layout. These figures do not estimate the word count of a typeset paper.

## 5. Author decisions and feedback

### What a decision or reply covers

Each decision covers one whole change. A proposal keeps its original `replace` range. With two drafts, use the comparison unit's ranges on both sides, leaving the original side empty for additions and the revised side empty for deletions. Several explanations on a change still share one decision.

“Keep original” is the author’s decision on a proposed change. “Unchanged text” refers to passages that are already the same in both drafts. Authors can reply to individual explanations of unchanged text without adding to the change count.

### Decisions and comments

Accept and keep are mutually exclusive. Authors can change or undo a decision and add, edit, or clear a comment independently. A comment alone leaves the decision open. Include the full comment even when the author has made a decision.

Changing a decision leaves comments, text, expanded context, and reading position intact. Responses survive changes of reading mode.

### Collective choice

Count each change once as accepted, original kept, comment only, or untouched. Only changes with neither a decision nor a comment qualify for a collective choice. Leave them undecided by default. Authors may accept or keep all remaining changes at handoff without rewriting individual decisions on the page.

### Handing back feedback and continuing revision

List responses in reading order and let authors jump back to the relevant passage. If several explanations refer to the same retained range, identify the relevant explanation in the summary and exported feedback even when the author replies to only one.

Responses live in page memory. When feedback exists, highlight the toolbar's feedback button in vermilion so authors can find the copy and download actions. Both use the same Markdown with locations, decisions, and comments, stating the collective choice once. Authors should copy or download before closing or refreshing. Request a browser warning for unexported feedback.

The author returns decisions and comments with the drafts from this round. The agent uses them as the basis for further edits as authorized by the author. The page never writes back to a draft, merges changes, or calls an agent. Decisions do not transfer automatically across drafts.

## 6. Agent workflow and overhead

Generating a review should take up as little of the agent's context as possible and leave the writing process undisturbed. The tool handles templates, styling, and routine verification.

### When to use the skill

Use the skill only to create or update an annotated side-by-side HTML page. Keep implicit discovery and explicit invocation available. Skip ordinary edits, peer review, and chat-only comparisons. Generating a review grants no permission to change the original.

### Reusing the writing

Record each edit and its reason once. With two drafts, supply only notes. With proposals, use the supplied boundaries. Avoid duplicating the material for the review.

### On-demand loading and diagnostics

The name and description guide discovery. Known locations require one generation call. Return the page path, coverage, and source checks. Skip routine preflight checks, code and documentation review, HTML inspection, and duplicate write-ups.

Bound the default diagnostic output. Show a few locations for missing notes and give enough detail to locate errors.

With two drafts, run `--list` separately if locations are unclear. It uses the same alignment as the page and prints only locations and excerpts. It requires no review file and creates no intermediate HTML or other files. Show the full list only on request.

## 7. Maintenance and acceptance

### Design trade-offs

Check the overall workflow before addressing individual details. Give priority to reusing the agent’s capabilities and existing work. Consider how many extra steps and how much context the review will require.

Avoid accumulating complex special cases for individual exceptions. Add instructions in response to reproducible issues. Prefer improving input rules, program behavior, or diagnostics over accumulating exceptions, state, or new entry points. Weigh dependencies against setup and maintenance cost.

### Skill and documentation

Keep the skill short. Leave product background and design rationale in the design documents. Describe only the review and feedback features the tool supports.

Skill instructions, CLI help, and diagnostics use English. Preserve the language of user paths, excerpts, drafts, explanations, and comments. Maintain the reader interface separately. Keep installation, format details, and development guidance in the English and Chinese documentation for users and developers.

### Acceptance criteria

Use general-purpose samples for regression tests. Keep real drafts and review materials in their writing projects.

Install in isolation and run both paths from another working directory. Verify read-only listing, export, and error recovery. Check source reconstruction, feedback locations, independent decisions and comments, the scope of collective choices, and identical clipboard and file output.

Check skill selection against routine editing and page requests. Measure instruction size, call count, normal output, and diagnostic bounds. Delivery should work without reading the generated page back.

Check interaction changes during sustained reading and repeated actions, especially when scrolling, switching layouts, and revising decisions.
