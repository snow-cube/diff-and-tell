# Diff & Tell product design

[简体中文](PRODUCT.zh-CN.md) · [Tool design](DESIGN.md)

**Purpose.** This document defines the purpose, design principles, and intended user experience of Diff & Tell.

**Maintenance.** Confirm changes to product positioning, principles, and goals before adding or removing material. Edit only the affected passages and preserve the scenarios and examples behind those decisions. Implementation changes alone do not warrant edits here. Keep the English and Chinese versions in sync.

## 1. Naming

| Item | Name |
|---|---|
| Product | **Diff & Tell** |
| GitHub repository | `diff-and-tell` |
| Skill | `diff-and-tell-draft-review` |
| Skill directory | `skills/diff-and-tell-draft-review/` |
| CLI entry point | `review.mjs` |
| Tagline | **Side by side. Point by point.** |
| Product principle | **Every edit explained. Every decision yours.** |

The tagline and the product principle are two distinct expressions of the brand. They carry equal weight and belong together.

> # Diff & Tell
>
> **Side by side. Point by point.**
>
> *Every edit explained. Every decision yours.*
>
> See every proposed edit alongside the original. Understand the reasoning behind each change. Decide what stays.

### Meaning of the name

Diff & Tell plays on the English expression *Show and Tell*, with a nod to the technical meaning of *diff*.

| Expression | Meaning |
|---|---|
| **Diff** | Show the differences between the original and the proposed revision. |
| **Tell** | Explain the motivation, reasoning, and effect of each edit. |
| **Side by side** | Place the original and proposed wording next to each other. |
| **Point by point** | Organize and present the suggestions individually. |
| **Every edit explained** | The agent is responsible for making its edits understandable. |
| **Every decision yours** | The author always has the final say. |

The first four describe what the product does and how people use it. The last two define the relationship between the author and the agent.

### Skill naming

The product is called Diff & Tell and the repository is named `diff-and-tell`. The skill adds a functional suffix in `diff-and-tell-draft-review`.

The name serves two purposes.

- Preserve a recognizable product name that users can remember and invoke explicitly.
- Use `draft-review` to identify document review and reduce the risk of an agent mistaking the skill for a general code comparison tool.

Some hosts initially show an agent only the skill name and location. The name itself should make the main capability recognizable.

## 2. Product positioning

**Diff & Tell is a tool for reviewing draft revisions point by point in agent-assisted writing.**

It helps an agent organize edits into a series of suggestions, each with its own rationale, and present them to the author in the context of the original. The author can then understand and assess the suggestions, decide what to keep, and give further direction.

The primary questions are how an agent should present its edits to a person and how that person can understand them with less mental effort.

> **Have the agent explain each edit clearly so the author can review and decide on each one.**

The tool is intended for research papers, technical documentation, Markdown drafts, and other writing. Academic writing was the starting point and remains an important use case. The product is general-purpose.

## 3. The review scenario

The model for this exchange is a student walking an adviser through the revisions to a paper.

The adviser asks for a revision. The student prepares a proposal and explains each change in turn.

> First, you wanted readers to think about the opening question for themselves. I ended the paragraph there and cut the hint that followed.
>
> Second, there was a gap in the argument here, so I changed the order of the two paragraphs…
>
> Third, I considered shortening this passage, but I think the original qualification is worth keeping because…

The adviser can consider each point, agree or disagree, or ask for a further revision.

In agent-assisted writing, the agent can do much of the drafting, editing, and explaining. The author can concentrate on the substance, the choice of words, and what to ask for next.

Diff & Tell aims to give this familiar exchange a written, structured, interactive form.

## 4. Relationship to other review tools

Many tools support comments, review, and feedback on edits, including the commenting features in Codex and projects such as Redpen.

In a typical workflow, the author reads the agent's finished work, selects a passage that needs attention, and leaves a comment for the agent.

Diff & Tell starts at a different point.

| Aspect | Commenting on completed work | Diff & Tell |
|---|---|---|
| Starting point | Completed work | An organized set of suggestions |
| How the review begins | The author identifies an issue and gives feedback | The agent responds to the author's request with proposed edits and explains each one |
| Basic unit | Text or a position the author selects | An editorial suggestion with its own rationale |
| Review process | Read the work, find problems, add comments | Understand, assess, and respond to each suggestion |
| Source of the explanation | The author writes a comment | The agent explains first and the author responds |
| Primary benefit | Less effort to give feedback | Less effort to understand, examine, and judge revisions |
| Further revision | The agent acts on the comments | The agent acts on the author's decisions and comments on each item |

Some word processors and revision tools also support reviewing individual changes, explaining them, and letting the author decide.

Diff & Tell organizes the review around **the agent taking the initiative to group and present edits point by point**. It brings together the boundaries of each suggestion, the rationale, the side-by-side comparison, the surrounding text, and the author's response.

## 5. The editorial suggestion as the basic unit of review

> **The basic unit of review is an editorial suggestion that can be understood, explained, and judged independently.**

One suggestion may cover a word, a sentence, a paragraph, an equation, or several paragraphs.

Its boundaries depend on editorial judgment and the reason for the change.

- Edits to two adjacent sentences that serve different purposes should appear separately.
- A change to the order of an argument across three paragraphs can form a single suggestion.
- A deliberate decision to keep the original wording can have its own explanation.
- Even a small textual difference can merit a separate item if it involves a judgment worth discussing.

This principle accounts for several design choices.

- Structured proposals preserve the boundaries supplied by the agent.
- A diff must not arbitrarily merge adjacent, independent suggestions.
- A suggestion spanning several paragraphs stays intact.
- The agent can explain a decision to keep the original.
- Each explanation has a clear, traceable location in the text.
- Items follow document order and retain as much of the original context as possible.

### The two input modes

**Structured proposals**

This mode most directly expresses the product principle. As the agent forms each suggestion, it supplies the revised text, its boundaries, and the rationale together. The program preserves those editorial judgments and can export a continuous revision on request.

**Two existing drafts**

This mode is for an agent that has already produced a revision using its own editing tools. The program aligns the two actual texts and uses the agent's item-by-item explanations to reproduce the review experience as closely as the available information allows.

Both modes share the same review interface and interactions. Each uses the information its inputs provide.

## 6. Three levels of the review experience

### First level — Reviewing suggestions point by point

**Side by side. Point by point.**

- Display the original and the proposal side by side.
- Pair each edit with its explanation.
- Follow document order.
- Preserve the context needed to understand the edit.
- Let the author read freely, jump between items, and browse the whole draft.
- Spare the author the work of finding differences, recalling the original, or inferring the reason for a change.

This is the core capability of the product.

The author can see more than one suggestion at a time and read on without confirming each item. It should be easy to browse the whole draft or concentrate on one suggestion.

### Second level — Author decisions

**Every edit explained. Every decision yours.**

Authors can respond as they read a suggestion, without selecting the passage again, quoting it, or keeping track of line numbers.

| Decision | Meaning |
|---|---|
| Accept | Adopt the proposed text |
| Retain | Keep the original |
| Undecided | Defer judgment |

**Decisions and comments are independent.** The agent explains an edit. The author decides which wording to keep and can add a reason or ask for further changes. An author can make a decision, leave a comment, or do both.

- Accept the proposal overall but keep a particular word.
- Agree with the direction and ask for a shorter version.
- Keep the original and explain why.
- Ask the agent to reconsider because neither version works.

Author decisions extend the point-by-point review. Responses attach to the items the agent has already grouped. Both drafts and the explanation stay in place so the author can revisit, change, or withdraw a decision.

**Let authors focus on exceptions.** “Keep the original in these two places, revise the third as indicated, and accept the rest.” The author can address just those three items and decide on the rest at handoff. A comment without a decision still calls for individual attention.

### Third level — Further revision

The tool collects the author's decisions and comments in reading order, each linked to the relevant passage. The author passes them back to the agent for further revision or, when authorized, preparation of the final text.

> **Decisions already made should become the starting point for the next revision.**

The agent should preserve confirmed wording, design choices, and judgments across revisions and avoid repeatedly revisiting matters that have been settled.

This process should remain stateless, lightweight, and suited to short rounds of revision.

```text
The author requests a revision
            ↓
The agent prepares a proposal in response
            ↓
The agent groups edits into suggestions, each with its own rationale
            ↓
The author reviews the suggestions in context, point by point
            ↓
The author considers, decides, and responds
            ↓
The agent revises or finalizes the draft according to those decisions
```

**Point-by-point review is the core experience. Author decisions extend it, and further revision completes the collaboration.**

## 7. Product design principles

1. **Use the agent's own capabilities.** The agent reads, writes, edits, makes judgments, and organizes the reasons for them.
2. **Define the tool's responsibilities.** The tool establishes the comparison, organizes the presentation, verifies the result, and conveys review information.
3. **Explain suggestions individually by default.** Deliberate omissions are allowed. Normally each suggestion has a rationale.
4. **Minimize overhead for the agent.** Avoid regenerating edits, reorganizing the same material, handling page templates, or routinely checking the HTML.
5. **Support short rounds of revision.** Leave long-term version control and integration to the existing writing workflow and Git.
6. **Keep the tool general-purpose.** Treat text formats equally, without depending on a particular paper structure or domain-specific syntax.

## 8. Visual and interaction design

- Use a minimalist, modern palette of black, white, and dark gray.
- Combine the typography of academic publications with the simplicity of modern productivity tools.
- Use sans serif for the interface and offer serif and sans serif for body text.
- Give visual priority to the text, the differences, and the explanations.
- Limit the number of labels, buttons, subtitles, and supporting instructions.
- Make the interactions understandable through layout and behavior.
- Show review controls on demand. Use a restrained vermilion accent for the author's decisions and comments. Distinguish choices through words and icons.
