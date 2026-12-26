# Diff & Tell

*Side by side. Point by point. Every edit explained. Every decision yours.*

[简体中文](README.zh-CN.md)

Diff & Tell is an agent skill for reviewing proposed edits to a draft. You describe the revision you want. Your agent presents the original and revised text side by side and explains each change.

## Usage

> Please make the opening of “The Waiting Time Paradox” read more naturally. The answer comes too soon after the question, and the second paragraph is hard to follow. Use Diff & Tell to show me the proposed edits without changing the draft.

![The author accepts the first edit, asks for “much more likely” in place of “nine times as likely,” and suggests moving the cut sentence to the start of the second paragraph.](docs/images/review.png)

Review the changes in the generated HTML. You can accept an edit, keep the original wording, or comment without deciding. Open **审阅意见** to copy or download your feedback as Markdown and send it to your agent for the next revision.

> [!WARNING]
> Feedback is stored only in the current page. Copy or download it before refreshing or closing the tab.

The review interface is in Chinese. Drafts, explanations, and comments can be in any language.

## Installation

Requires Node.js 22.13 or later and pnpm 11.

```sh
git clone https://github.com/snow-cube/diff-and-tell.git
cd diff-and-tell
pnpm run deps
```

For Codex, run the commands for your system from the repository root to link the [skill](skills/diff-and-tell-draft-review/SKILL.md) to your user skills directory. Keep the checkout in place so the link continues to work.

<details>
<summary>Windows (PowerShell)</summary>

```powershell
$skill = "diff-and-tell-draft-review"
New-Item -ItemType Directory -Force -Path "$HOME/.agents/skills" | Out-Null
New-Item -ItemType Junction -Path "$HOME/.agents/skills/$skill" -Target "$PWD/skills/$skill"
```

</details>

<details>
<summary>macOS / Linux</summary>

```sh
mkdir -p "$HOME/.agents/skills"
ln -s "$PWD/skills/diff-and-tell-draft-review" "$HOME/.agents/skills/"
```

</details>

## Command line

When you use the skill, your agent runs the CLI. To try it yourself, run the following command from the repository root. It uses the sample [draft](examples/en/original.tex) and [proposed edits](examples/en/review.md).

```sh
pnpm run review examples/en/original.tex examples/en/review.md
```

The command writes `examples/en/review.html`.

<details>
<summary>Input format and usage</summary>

The CLI accepts LaTeX, Markdown, and other UTF-8 text files.

**Original draft and proposed edits**

```sh
pnpm run review original.md review.md
```

For each edit, include the original line numbers, the reason for the change, and the replacement text in `review.md`. Here is the first edit from the example.

```markdown
## L1
I cut “The answer depends on…” to give readers a moment to consider whether five minutes really makes sense.

~~~replace
The mean time between buses is 10 minutes. Is the mean wait 5?
~~~
```

**Two existing drafts**

```sh
pnpm run review original.md revised.md review.md
```

Include only locations and explanations in `review.md`. Omit the `replace` blocks. `L` refers to the original and `R` to the revision. Line numbers start at 1.

By default the CLI writes the HTML file alongside the review file with the same base name. Run `pnpm run review --help` for the full syntax.

</details>

## Development

After installing dependencies, run `pnpm test`.

[Product design](docs/PRODUCT.md) | [Tool design](docs/DESIGN.md)

## License

[MIT](LICENSE)
