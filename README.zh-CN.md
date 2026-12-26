# Diff & Tell

*Side by side. Point by point. Every edit explained. Every decision yours.*

[English](README.md)

Diff & Tell 是用于审阅文稿修改方案的 Agent Skill。作者提出修改要求，Agent 生成双栏审阅稿，对照原稿逐项说明改了什么、为什么这样改。

## 使用

> 请把《等车悖论》的开头改得自然些：问句后随即给出答案，过于仓促；第二段理解较为困难。用 Diff & Tell 给出修改方案，先不改原稿。

![《等车悖论》的审阅片段。作者采纳了第一处删改，随后批注将“9 倍”改为“大得多”，并把删去的回答移到第二段开头。](docs/images/review.zh-CN.png)

打开生成的 HTML，逐项采纳修改、保留原稿或留下批注。审阅完毕后，从「审阅意见」中复制或下载 Markdown 格式的反馈，交给 Agent 继续修改。

> [!WARNING]
> 审阅意见仅保存在当前页面中。刷新或关闭页面前，请先复制或下载。

## 安装

需要 Node.js 22.13 或更高版本和 pnpm 11。

```sh
git clone https://github.com/snow-cube/diff-and-tell.git
cd diff-and-tell
pnpm run deps
```

使用 Codex 时，在仓库根目录运行对应命令，将 [Skill](skills/diff-and-tell-draft-review/SKILL.md) 链接到用户级技能目录。请保留本地仓库，以免链接失效。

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

## 命令行

使用 Skill 时，命令由 Agent 执行。若要自行试用，可在仓库根目录运行以下命令，用示例[原稿](examples/zh-CN/original.tex)和[修改方案](examples/zh-CN/review.md)生成审阅页。

```sh
pnpm run review examples/zh-CN/original.tex examples/zh-CN/review.md
```

输出文件为 `examples/zh-CN/review.html`。

<details>
<summary>输入格式与用法</summary>

支持 LaTeX、Markdown 和其他 UTF-8 文本。

**原稿与修改方案**

```sh
pnpm run review original.md review.md
```

在 `review.md` 中逐项写明原稿行号、修改理由和替换文本。以下是示例中的第一处修改。

```markdown
## L1
我删去了问句后的“这取决于……”，让读者先想一想，直觉上的“5 分钟”到底对不对。

~~~replace
公交车平均每 10 分钟来一班。随机到站的乘客，平均要等 5 分钟吗？
~~~
```

**已有两稿**

```sh
pnpm run review original.md revised.md review.md
```

`review.md` 只需包含位置和说明，省去 `replace` 块。`L` 指原稿行号，`R` 指修改稿行号，均从 1 开始。

默认在审阅文件旁生成同名 HTML。运行 `pnpm run review --help` 查看完整用法。

</details>

## 开发

安装依赖后，运行 `pnpm test` 执行测试。

[产品设计](docs/PRODUCT.zh-CN.md) | [工具设计规范](docs/DESIGN.zh-CN.md)

## 许可证

[MIT](LICENSE)
