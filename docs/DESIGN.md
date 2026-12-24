# Diff & Tell tool design

[简体中文](DESIGN.zh-CN.md) · [Product design](PRODUCT.md)

**Purpose.** This document translates the product design into principles and constraints for developing and maintaining Diff & Tell.

**Maintenance.** Document only the reasoning behind confirmed design decisions. Do not infer intent from the implementation. When changing a design, preserve the constraints and reasons that still apply and revise only the affected passages. Keep product positioning and goals in the product design document. Update the English and Chinese versions together.

## 1. Architecture and responsibilities

### Division of work between agent and tool

Agents can already read large files, select passages, and make local edits. The tool fits the existing writing workflow and leaves those operations, including section extraction, to the agent.

The agent reads, judges, and edits as usual, recording reasons alongside the relevant passages in Markdown. The offline HTML page presents changes in reading order and can explain deliberate choices to retain text.

### Stateless operation

A short round of revision centers on one original. The only documents to maintain are the original, the review file, and a revised draft if one exists. The writing workflow and Git handle integration and long-term version control.

Each run uses the current inputs and rendering resources. There is no hidden project state, persistent numbering, note database, or additional model call.

### Shared implementation and independent distribution

The skill and CLI share the same core logic and runtime resources. The project can be maintained and used independently of any writing repository. A user-level link lets several writing projects share a single development copy.

Distribute `skills/diff-and-tell-draft-review/` alone. Keep one CLI, processing code, and locked dependency definitions in `scripts/`, with reader resources in `assets/`. Resolve resources relative to the script and user paths relative to the working directory. Support offline use after installation. Exclude tests, bilingual docs, installed dependencies, and real manuscripts from the release archive.

## 2. Inputs and alignment

The rationale determines the boundaries of an editorial suggestion. A comparison unit determines which passages appear together. How the two correspond depends on the available inputs.

Section 5 of the product design gives two examples. Edits to adjacent sentences that serve different purposes should appear separately. A change to the order of an argument across three paragraphs can form a single suggestion.

### Structured proposals

The agent has already grouped edits by their rationale. Use the range of each `replace` entry directly, without inferring new boundaries from a comparison of the two drafts.

Use original line coordinates throughout. Keep adjacent edits separate and preserve a single edit across several paragraphs. Build the page and revision in the same pass. Export the continuous draft on request.

### Two existing drafts

The agent can also edit a copy with its usual tools. Once a revision exists, compare the two actual drafts. The agent only needs to supply the explanations.

Anchor on identical blocks in order. Align intervening blocks by order when the counts and block types correspond. Preserve independent paragraphs and side-specific notes for splits or merges. Empty sides indicate additions or deletions. Alignment aids reading and does not establish semantic equivalence. Use proposals when boundaries must be explicit.

### How comparison units are determined

| Inputs | Comparison units | Revised text |
|---|---|---|
| Original and proposals | One per explicit replacement | Splice retained text and replacements in order, export on demand |
| Two drafts and notes | Infer from matching blocks and the changes between them | Use the supplied revision |

Both paths share annotation placement, word highlighting, source checks, and rendering.

## 3. Notes, locations, and verification

Both modes use point-by-point explanations. In a proposal, the edit and its reason belong in the same entry. With two drafts, each note still refers to a specific passage. A deliberate decision to retain wording can have its own explanation.

Keep explanations in the Markdown review file. There is no separate CLI option for a brief explanation. Individual notes can be blank. Two-draft mode still takes an empty file when no notes are wanted.

### Line numbers and ranges

Prefer line numbers from the same original throughout a short round of revision. For new text with no original counterpart, anchor the note to lines in the revision.

L refers to the original and R to the current revision. Number lines from 1 and include both endpoints. Anchor deletions on L and additions on R. Locations belong to this run. There is no persistent numbering scheme. Check the lines again when drafts change. The tool does not migrate notes.

### Note placement

Display each nonempty note once, at its first changed unit on the indicated side or at its start for an unchanged range. Support pointer, touch, and keyboard highlighting.

### Coverage

A range covers every changed unit it touches on its side. Count each unit once. Report notes on unchanged text and unplaced notes separately. Gaps may be deliberate. The writer and agent assess whether the explanations are meaningful.

### Source reconstruction and error handling

Each side must reconstruct its input in order. Reject overlapping and out-of-bounds replacements. Report both review and draft positions in diagnostics. Display out-of-bounds notes separately so the drafts remain readable.

## 4. Reading interface

Authors can focus on one suggestion, jump between changes, or read the whole draft to judge an edit in context. They can continue reading without confirming each suggestion.

Keep text prominent. A fixed bar offers the outline, four reading modes, and change navigation.

### Compare and changes-only views

- **Compare** places changed units side by side.
- **Changes** keeps relevant ancestor headings and lets readers expand intervening context.

### Continuous reading of either draft

**Original and revised** derive paragraphs, math, and numbering from their complete sources. Reuse intact previews and supply whole previews only for fragmented blocks. Line ranges connect layouts without recomputing a diff.

### Navigation and positioning

All modes share the content. The outline follows visible headings. Preserve a selected change during layout changes and use the reading position during free scrolling.

### Reading settings and responsive layout

Give visual priority to the text, the differences, and the explanations. Limit labels, buttons, subtitles, and supporting instructions. Make interactions clear through layout and behavior.

Reveal the overview, metrics, typography, copying, and printing on demand. Embed styles and icons. Use local system fonts. Set controls and notes in sans serif and offer a choice of typeface and size for body text. Default to serif for LaTeX and sans serif for other text. Margin notes move below retained text when space is limited. On narrow screens, show the original before the revision.

### Content previews and length metrics

Previews aid reading. Expose changed source when previews look identical.

Measure length the same way across formats. Avoid expanding LaTeX or other format parsers solely to count words. Count non-whitespace characters and estimate words on the complete sources, including markup, formulas, and code. Keep counts independent of block boundaries, preview support, and layout. These figures do not estimate the word count of a typeset paper.

## 5. Agent workflow and overhead

Generating a review should take up as little of the agent's context as possible and leave the writing process undisturbed. The tool handles templates, styling, and routine verification.

### Skill responsibilities and scope

- **Select by deliverable.** Use the skill to create or update an annotated side-by-side HTML page. Keep implicit discovery and explicit invocation available. Skip ordinary edits, peer review, and chat-only comparisons. Generating a review grants no permission to change the original.
- **Reuse the writing.** Record each edit and its reason once. With two drafts, supply only notes. With proposals, use the supplied boundaries. Style, scope, editing technique, and subject-specific conventions remain with the user and agent.

### Workflow for each input mode

- Maintain one proposal file during discussion. Export a continuous revision only when needed. Once that draft is edited independently, compare the actual drafts. Use only the notes from the review file. Previous replacement blocks no longer apply.
- Prefer original positions when both drafts exist. To locate changes before writing notes, run `--list ORIGINAL REVISED` separately. It uses the same alignment as the page and prints only locations and excerpts. It requires no notes and creates no intermediate HTML or other files. Skip it when locations are known.

### On-demand loading and diagnostics

- **Load on demand.** The name and description guide discovery. Keep routing, commands, one working example, and delivery checks in `SKILL.md`. Known locations require one generation call. Return the path, coverage, and source checks. Routine work needs no preflight, documentation or implementation reads, HTML inspection, or duplicate write-up.
- **Diagnose locally.** Check the summary first. A missing dependency should yield one setup command. Position errors identify the file and line. Show up to five uncovered unit ranges and five warnings. Only explicit `--list` expands individual block addresses. Its output scales with the changes.

## 6. Maintenance and release checks

### Design trade-offs

Check the overall workflow before addressing individual details. Give priority to reusing the agent’s capabilities and existing work. Consider how many extra steps and how much context the review will require.

Avoid accumulating complex special cases for individual exceptions. Add instructions in response to reproducible issues. Prefer improving input rules, program behavior, or diagnostics over accumulating exceptions, state, or new entry points. Weigh dependencies against setup and maintenance cost.

### Skill and documentation

Keep the skill short. Leave product background and design rationale in the design documents. Update the skill description and instructions to cover author decisions and further revision only when those features are available.

Skill instructions, CLI help, and diagnostics use English. Preserve the language of user paths, excerpts, drafts, and notes. Maintain the reader interface separately. Keep installation, format details, and development guidance in the documentation for users and developers. Update the English and Chinese versions together.

### Development environment

The tool requires Node.js 22 or later. Only PDF figure previews use `pdftoppm`. Node.js 24 LTS is recommended for development. The root `package.json` specifies the minimum development version of Node.js and pins pnpm.

The repository root provides `pnpm run deps`, `pnpm test`, and `pnpm run review`. Keep runtime dependencies and the lockfile in the skill's `scripts/` directory only. Install from the frozen lockfile with install scripts disabled.

### Acceptance checks

Use general-purpose samples for regression tests. Keep real drafts and review materials in their writing projects.

Validate the skill and run the tests before release. Install in isolation and run both paths from another working directory. Verify read-only listing, export, and error recovery. Check selection against routine editing and page requests. Measure instruction size, call count, normal output, and diagnostic bounds. Delivery should work without reading the page back.
