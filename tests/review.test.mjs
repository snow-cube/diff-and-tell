import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { applyPlan, compare, parseReview, splitBlocks, measure, join as source } from '../skills/diff-and-tell-draft-review/scripts/compare.mjs'
import { feedbackText, reviewSummary } from '../skills/diff-and-tell-draft-review/assets/feedback.mjs'
import { render } from '../skills/diff-and-tell-draft-review/scripts/render.mjs'

const skillDir = new URL('../skills/diff-and-tell-draft-review/', import.meta.url)

const fromPlan = (original, md) => applyPlan(original, parseReview(md).items)
const plan = (original, md) => fromPlan(original, md).revised
const preview = (result, format) => render(result, {}, {name:'test', folders:['.','.'], format, warnings:new Set()})
const edit = (address, s) => '## ' + address + '\n理由\n~~~replace\n' + s + '\n~~~\n'

test('all replacements use original coordinates, retain BOM, CRLF and final newline policy', () => {
  assert.equal(plan('\uFEFFone\r\ntwo\r\nthree', edit('L3','after')+edit('L1-L2','a\n\nb')), '\uFEFFa\r\n\r\nb\r\nafter')
  assert.equal(plan('a\nb\n','## L1\n~~~replace\n~~~\n'), 'b\n')
  assert.equal(plan('a\n','## L1\n保留'), 'a\n')
  assert.equal(plan('a\n',edit('L1','## L2\n```js\n1\n```')), '## L2\n```js\n1\n```\n')
})

test('reject invalid edits before generating output', () => {
  assert.throws(()=>plan('a\nb',edit('L1-L2','x')+edit('L2','y')), /overlaps/)
  for (const pos of ['L0','L2','L2-L1']) assert.throws(()=>plan('a',edit(pos,'z')), /Invalid range/)
  assert.throws(()=>plan('a',edit('R1','x')), /replace/)
  assert.throws(()=>plan('a','## L1\n~~~replace\nx'), /Unclosed code fence/)
})

test('an explicit edit owns its entire range, including unchanged text and adjacent replacements', () => {
  const r = fromPlan('A\n\nB\nC\nD', edit('L4','y') + edit('L1 - L3','A\n\nx') + edit('L5','z'))
  assert.deepEqual(r.groups.map(g=>[source(g.left),source(g.right),g.notes.map(n=>n.start)]),
    [['A\n\nB\n','A\n\nx\n',[1]],['C\n','y\n',[4]],['D','z',[5]]])
  assert.equal((preview(r,'text').match(/class="change"/g)||[]).length,3)
})

test('whole paragraphs survive line edits without duplicating intact previews', () => {
  const original='First\nold\nlast\n\nUntouched'
  const plan=applyPlan(original,parseReview(edit('L2','new')).items,'tex')
  const html=preview(plan,'tex')
  const extra=html.match(/<template id="whole-blocks">([\s\S]*)<\/template>/)[1]
  assert.match(extra,/data-flow="l"><p>First\nold\nlast<\/p>/)
  assert.match(extra,/data-flow="r"><p>First\nnew\nlast<\/p>/)
  assert.doesNotMatch(extra,/Untouched/)
  assert.match(html,/data-flow="lr"><p>Untouched<\/p>/)
  assert.match(preview(compare(original,plan.revised,'tex'),'tex'),/<template id="whole-blocks"><\/template>/)
  assert.equal(plan.changes.length,1)
})

test('a partial formula edit keeps numbering in the rest of the document', () => {
  const formula = x => '\\begin{equation}\n'+x+'\n\\end{equation}'
  const r=applyPlan(formula('x')+'\n\n'+formula('z'),parseReview(edit('L2','y')).items,'tex')
  const html=preview(r,'tex')
  assert.equal((html.match(/class="equation"/g)??[]).length,3)
  assert.equal((html.match(/<span>\(1\)<\/span>/g)??[]).length,2)
  assert.equal((html.match(/<span>\(2\)<\/span>/g)??[]).length,1)
})

test('sparse changes keep only ancestor headings and a single context control between edits', () => {
  const a='# Previous\n\nA\n\n# Guide\n\n## Old\n\nB\n\n## Examples\n\nC\n\nD\n\nE\n\n# Next\n\nF'
  for (const b of [a.replace('C','Changed'),a.replace('C','Changed').replace('E\n','Edited\n')]) {
    const result=compare(a,b,'md')
    const html=preview(result,'md')
    const visible=html.replace(/<details class="context"[\s\S]*?<\/details>/g,'')
    const heads=[...visible.matchAll(/data-title="([^"]+)"/g)].map(m=>m[1])
    assert.deepEqual(heads,['Guide','Examples'])
    assert.equal((html.match(/<summary title=/g)??[]).length,result.changes.length-1)
  }
})

test('both versions of a renamed heading are available for mode-specific navigation', () => {
  const html=preview(compare('# Before','# After','md'),'md')
  assert.match(html,/data-flow="l" data-level="1" data-title="Before"/)
  assert.match(html,/data-flow="r" data-level="1" data-title="After"/)
})

test('deleting the first copy of a repeated paragraph cannot move the edit to the second copy', () => {
  const r = fromPlan('A\n\nA\n\nB','## L1-L2\nremove first\n~~~replace\n~~~')
  assert.equal(r.revised,'A\n\nB')
  assert.equal(r.groups[0].notes[0].body,'remove first')
  assert.deepEqual(r.groups[0].right,[])
  assert.equal(r.groups[1].left[0].start,3)
  assert.equal(r.groups[1].right[0].start,1)
})

test('a UTF-8 prefix never owns a line when the first line is deleted', () => {
  const r = fromPlan('\uFEFFone\ntwo','## L1\ndelete\n~~~replace\n~~~\n## R1\nremaining\n## R0\ninvalid')
  assert.equal(r.revised,'\uFEFFtwo')
  assert.deepEqual(r.groups.find(g=>!g.same).right,[])
  assert.equal(r.groups.at(-1).notes[0].body,'remaining')
  assert.equal(r.unplaced[0].body,'invalid')
  assert.match(preview(r,'text'),/class="change removed"/)
})

test('parallel rewrites keep individual notes in document order and report unknown lines', () => {
  const { items } = parseReview('## R3\nsecond\n## L1\nfirst\n## L9\nwarning\n## R1\n\n## L5\nkeep\n## R1\nmore')
  const r = compare('a\n\nb\n\nc','X\n\nY\n\nc','text',items)
  assert.deepEqual(r.groups.map(g=>g.notes.map(n=>n.body)),[['first','more'],['second'],['keep']])
  assert.equal(r.unplaced[0].body,'warning')
  assert.equal(r.count,5)
})

test('a range appears once at the first change it spans, retaining both endpoints', () => {
  const { items } = parseReview('## L1-L3\nreason')
  const r = compare('A\n\nB','A\n\nC','text',items)
  assert.equal(r.groups[0].notes.length,0)
  assert.equal(r.groups[1].notes[0].anchor,3)
  const html = preview(r,'text')
  assert.match(html,/data-line="L1" data-end="3"/)
  assert.match(html,/<button class="ref" [^>]*aria-pressed="false">L1–L3<\/button>/)
})

test('only distinct, located note references are controls', () => {
  const result = fromPlan('A\n\nB', edit('L3','X') + '## L1\nkeep\n## R9\nunknown')
  const html = preview(result,'text')
  assert.doesNotMatch(html,/<div class="note"[^>]*(?:role=|tabindex=)/)
  assert.deepEqual([...html.matchAll(/<button class="ref"[^>]*>([^<]+)<\/button>/g)].map(m=>m[1]), ['L1'])
  assert.match(html,/<span class="ref">R9<\/span>/)
  assert.match(html,/<a class="ref" [^>]*>L3<\/a>/)
})

test('a range covers every changed unit on its own side, and is displayed only once', () => {
  const notes = parseReview('## R1-R5\nshared reason\n## L1\nkeep\n## R3\nextra\n## R7-R99\ninvalid').items
  const result = compare('A\n\nB\n\nC\n\nD','A\n\nX\n\nY\n\nZ','text',notes)
  assert.equal(result.kept,1)
  assert.equal(result.unplaced.length,1)
  assert.deepEqual(result.changes.map(g=>[!!g.covered,g.notes.length]),[[true,2],[true,0],[false,0]])
  assert.equal(preview(result,'text').split('shared reason').length,2)
  const inserted = compare('A\n\nB','A\n\nX\n\nB','text',parseReview('## L1-L3\nkeep').items)
  assert.equal(inserted.kept,1)
  assert.ok(!inserted.changes[0].covered)
})

test('different block counts keep notes next to their own text without forced pairing', () => {
  const { items } = parseReview('## R3\nright note\n## L1\nleft note')
  const r = compare('A\n\nB','X\n\nY\n\nZ','text',items)
  assert.equal(r.groups.length,1)
  assert.equal(r.groups[0].independent,true)
  const html = preview(r,'text')
  assert.match(html,/<p>A<\/p><\/div><aside>.*left note.*<\/aside><div class="block".*<p>B<\/p>/)
  assert.match(html,/<p>Y<\/p><\/div><aside>.*right note.*<\/aside><div class="block".*<p>Z<\/p>/)
})

test('long consecutive rewrites do not collapse into one review item', () => {
  const list = Array.from({length:100},(_,i)=>i)
  const original = list.map(i=>'a'+i).join('\n\n')
  const { items } = parseReview(list.map(i=>edit('L'+(2*i+1),'b'+i)).join(''))
  const planned = applyPlan(original,items)
  for (const result of [planned, compare(original,planned.revised,'text',items)]) {
    const changes = result.groups.filter(g=>!g.same)
    assert.equal(changes.length,list.length)
    assert.ok(changes.every((g,i)=>g.notes.length===1 && g.notes[0].start===2*i+1))
  }
})

test('insertions and deletions including file boundaries, empty sides, moves and duplicates', () => {
  const cases = [['','b'],['a','a\n\nb'],['b','a\n\nb'],['a\n\nb','a\n\nb\n\nb']]
  for (const [a,b] of cases) {
    const additions=compare(a,b,'text',[]).groups.filter(g=>!g.same)
    assert.equal(additions.length,1)
    assert.equal(additions[0].left.length,0)
    assert.equal(compare(b,a,'text',[]).groups.find(g=>!g.same).right.length,0)
  }
  const moved=compare('a\n\nb','b\n\na','text',[])
  assert.equal(moved.groups.filter(g=>!g.same).length,2)
  assert.deepEqual(compare('','','text',[]).groups,[])
})

test('code, headings, equations and figures preserve source ranges', () => {
  assert.deepEqual(splitBlocks('\nOpening line\n', 'text').map(b=>b.kind), ['space','prose'])
  const blocks = splitBlocks('# Heading\n\n~~~txt\n## tag\n\nok\n~~~\n\n$y$ and 字', 'md')
  assert.deepEqual(blocks.map(b=>b.kind),['heading','code','prose'])
  assert.deepEqual(blocks.map(b=>[b.start,b.end]),[[1,1],[3,7],[9,9]])
  const tex = splitBlocks('% overview\n\\begin{figure*}\n\\end{figure*}\n\n\\begin{equation}\nx\n\\end{equation}\n','tex')
  assert.equal(tex.length,2)
  assert.deepEqual([tex[0].kind,tex[0].start,tex[0].end],['figure',1,3])
  assert.equal(tex[1].kind,'math')
})

test('metrics cover all source text equally, independent of format and preview boundaries', () => {
  const a = '\\begin{abstract}\n正文 co-op\n\\end{abstract}\n\n~~~\nx\n~~~'
  const b = a.replace('正文','正文 one two three four five six seven')
  assert.deepEqual(measure(' 字 😀 a-b '),{chars:5,words:2})
  assert.equal(measure(b).words - measure(a).words,7)
  for (const format of ['tex','md','text']) {
    assert.deepEqual(compare(a,b,format,[]).stats,[measure(a),measure(b)])
    assert.deepEqual(applyPlan(a,parseReview(edit('L2',b.split('\n')[1])).items,format).stats,[measure(a),measure(b)])
  }
})

test('the reader uses serif for LaTeX and sans for other formats, with both faces available offline', () => {
  for (const [format,face] of [['tex','serif'],['md','sans'],['text','sans']]) {
    const html = preview(compare('Old','New',format),format)
    assert.ok(html.includes(`<body class="compare" data-face="${face}">`))
    for (const choice of ['serif','sans']) {
      assert.ok(html.includes(`<button data-face="${choice}" aria-pressed="${choice===face}">`))
    }
    assert.doesNotMatch(html,/<(?:script|link)\b[^>]*(?:src|href)=/i)
    assert.equal((html.match(/<nav\b/g)||[]).length,1)
  }
})

test('document notes, stats and sources remain accessible outside of the reading flow', () => {
  const review = parseReview('# Draft\n\nOverview text\n## L1\nMargin note')
  const r = compare('Original','Original','text',review.items)
  const html = render(r,review,{name:'example.txt',folders:['.','.'],format:'text',warnings:new Set()})
  const manuscript = html.match(/<main\b[\s\S]*?<\/main>/)[0]
  assert.match(html,/<section popover id="info"[^>]*>\s*<h1>Draft<\/h1><p>Overview text<\/p>/)
  assert.doesNotMatch(manuscript,/Overview text|<table>/)
  assert.match(manuscript,/Margin note/)
  assert.match(manuscript,/<code hidden data-source="both">Original<\/code>/)
  assert.doesNotMatch(html,/<button id="next"/)
})

test('identical previews expose source changes and unsupported headings retain trailing text', () => {
  const html = preview(compare('\\section{Intro}\\label{a}','\\section{Intro}\\label{b}','tex',[]),'tex')
  assert.match(html,/预览相同/)
  assert.match(html,/<pre>\\section\{Intro\}\\label\{b\}<\/pre>/)
  assert.equal(splitBlocks('\\section{Intro} other text','tex')[0].kind,'code')
})

test('an unsupported multi-image figure shows its entire source', () => {
  const fig = '\\begin{figure}\n\\includegraphics{first.png}\n\\includegraphics{second.png}\n\\caption{Both}\n\\end{figure}'
  const warnings = new Set()
  const html = render(compare(fig,fig,'tex',[]), {}, {name:'fig', folders:['.','.'], format:'tex', warnings})
  assert.ok(html.includes('<pre><code>'+fig+'</code></pre>'))
  assert.equal(warnings.size,0)
})

function cli(t) {
  const dir=mkdtempSync(join(tmpdir(),'diff-and-tell-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return {
    write: (f,s)=>writeFileSync(join(dir,f),s),
    read: f=>readFileSync(join(dir,f),'utf8'),
    list: ()=>readdirSync(dir),
    run: (...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('scripts/review.mjs',skillDir)),...args],
      { cwd:dir,encoding:'utf8',windowsHide:true })
  }
}

test('list takes two drafts, preserves files, and never generates or updates HTML', t => {
  const {write,read,run,list}=cli(t)
  write('a.md','A\n\nB\n\nC\n\nD')
  write('b.md','A\n\nX\n\nY\n\nC\n\n'+'长'.repeat(80))
  const result = run('--list','a.md','b.md')
  assert.equal(result.status,0,result.stderr)
  assert.equal(result.stderr,'')
  assert.deepEqual(result.stdout.trim().split(/\r?\n/),['Changes: 2','L3 → R3,R5  X','L7 → R9  '+'长'.repeat(48)+'…'])
  assert.deepEqual(list().sort(),['a.md','b.md'])
  write('b.html','existing')
  assert.match(run('--list','b.md','a.md').stdout,/L3,L5 → R3/)
  assert.equal(run('--list','a.md','a.md').stdout.trim(),'Changes: 0')
  for (const flags of [['b.md'],['-o','b.html'],['--export','d.md']]) {
    const bad=run('--list','a.md','b.md',...flags)
    assert.equal(bad.status,1)
    assert.match(bad.stderr,/--list/)
  }
  assert.equal(read('b.html'),'existing')
  assert.equal(read('a.md'),'A\n\nB\n\nC\n\nD')
  assert.deepEqual(list().sort(),['a.md','b.html','b.md'])
})

test('list identifies insertion and deletion sides without rendering figures', t => {
  const {write,run,list}=cli(t)
  write('a.md','A')
  write('b.md','A\n\n![caption](missing.png)')
  const result = run('--list','a.md','b.md')
  assert.match(result.stdout,/— → R3  !\[caption\]/)
  assert.equal(result.stderr,'')
  assert.match(run('--list','b.md','a.md').stdout,/L3 → —  !\[caption\]/)
  assert.equal(list().length,2)
})

test('summary detects a misplaced note even when note and change counts match', t => {
  const {write,run}=cli(t)
  write('a.txt','A\n\nB')
  write('b.txt','X\n\nY')
  write('r.md','## L1\nfirst\n## R1\nsecond')
  const r = run('a.txt','b.txt','r.md')
  assert.equal(r.status,0,r.stderr)
  assert.match(r.stdout,/Notes: 2 · Changes covered: 1\/2 · On unchanged text: 0 · Unplaced: 0/)
  assert.match(r.stdout,/Missing notes: L3 → R3/)
  write('r.md','## L1-L3\nboth')
  const ok = run('a.txt','b.txt','r.md')
  assert.match(ok.stdout,/Changes covered: 2\/2/)
  assert.doesNotMatch(ok.stdout,/Missing notes/)
})

test('a long insertion costs one range in the summary and keeps precise positions in --list', t => {
  const {write,run}=cli(t)
  write('a.txt','start')
  write('b.txt','start\n\n'+Array.from({length:1000},(_,i)=>'line '+i).join('\n\n'))
  write('notes.md','')
  const r=run('a.txt','b.txt','notes.md')
  assert.equal(r.status,0,r.stderr)
  assert.match(r.stdout,/Missing notes: — → R3–R2001\r?\n/)
  assert.match(run('--list','a.txt','b.txt').stdout,/— → R3,R5,R7,.*R2001  line 0/)
})

test('the bundled example works from the writing directory and prints a linkable page path', t => {
  const {read,write,run,list}=cli(t)
  const skill=readFileSync(new URL('SKILL.md',skillDir),'utf8')
  const sample=skill.match(/^`{3,}markdown\r?\n([\s\S]*?)^`{3,}\s*$/m)[1]
  const original=Array.from({length:15},(_,i)=>'Line '+(i+1))
  write('my original.md',original.join('\n'))
  write('my review.md',sample)
  const r=run('my original.md','my review.md','--export','my draft.md','-o','my review.html')
  assert.equal(r.status,0,r.stderr)
  assert.equal(r.stderr,'')
  const [path,counts]=r.stdout.split(/\r?\n/)
  assert.equal(readFileSync(path,'utf8'),read('my review.html'))
  assert.match(counts,/Changes covered: 1\/1 .* Unplaced: 0/)
  assert.equal(read('my original.md'),original.join('\n'))
  const lines=read('my draft.md').split('\n')
  assert.equal(lines.length,13)
  assert.ok(sample.includes(lines[11]) && lines[11].length)
  assert.equal(lines[12],original[14])
  assert.equal(list().length,4)
})

test('diagnostics name the review file, lines, affected ranges and source size', t => {
  const {write,run,list}=cli(t)
  write('a.txt','A\nB\nC')
  write('r.md',edit('L2-L3','right')+edit('L1-L2','left'))
  assert.match(run('a.txt','r.md').stderr,/r\.md:1 Replacement L2–L3 overlaps L1–L2 at line 6/)
  write('r.md','\n'+edit('L4','more'))
  assert.match(run('a.txt','r.md').stderr,/r\.md:2 Invalid range L4 .*original lines: 3/)
  write('r.md','## L1\nwhy\n~~~replace\ntext')
  assert.match(run('a.txt','r.md').stderr,/r\.md:3 Unclosed code fence/)
  assert.equal(list().length,2)
})

test('a non-replace fence in a notes-only plan item is reported without guessing its intent', t => {
  const {write,run,read}=cli(t)
  write('a.txt','A\nB')
  write('r.md',edit('L1','X')+edit('L2','Y').replace('~~~replace','~~~replacement'))
  const r = run('a.txt','r.md','--export','b.txt')
  assert.equal(r.status,0,r.stderr)
  assert.match(r.stderr,/r\.md:8 .*replace.*L2 as a note only/)
  assert.match(r.stdout,/Changes covered: 1\/1 · On unchanged text: 1 · Unplaced: 0/)
  assert.equal(read('b.txt'),'X\nB')
})

test('missing review file or missing replace block cannot silently produce a no-op plan', t => {
  const {write,run,list}=cli(t)
  write('a.tex','before')
  write('b.tex','after')
  write('r.md',edit('L1','after').replace('~~~replace','~~~replacement'))
  assert.match(run('a.tex','b.tex').stderr,/Markdown review file/)
  assert.match(run('a.tex','r.md').stderr,/no replace block/)
  assert.equal(list().length,3)
})

test('direct input controls text; notes only, empty file, warnings and safe HTML', t => {
  const {write,read,run,list}=cli(t)
  write('a.txt','blue')
  write('b.txt','red')
  write('r.md',edit('L1','OLD PLAN')+'## R99\n<script>alert(1)</script>')
  const result=run('a.txt','b.txt','r.md')
  assert.equal(result.status,0,result.stderr)
  assert.match(result.stderr,/Unplaced r\.md:6 Invalid range R99 .*revised lines: 1/)
  assert.match(result.stdout,/Changes covered: 1\/1 · On unchanged text: 0 · Unplaced: 1/)
  const html=read('r.html')
  assert.ok(html.includes('red') && !html.includes('OLD PLAN') && html.includes('&lt;script&gt;'))
  assert.equal((html.match(/class="note" data-line/g)||[]).length,2)
  write('r.md','')
  const blank=run('a.txt','b.txt','r.md')
  assert.equal(blank.status,0)
  assert.match(blank.stdout,/Changes covered: 0\/1/)
  assert.deepEqual(list().sort(),['a.txt','b.txt','r.html','r.md'])
  assert.equal(run('a.txt','b.txt','r.md','--notes','hi').status,1)
})

test('plan input can export the exact derived source without overwriting inputs', t => {
  const {write,read,run,list}=cli(t)
  write('a.md','# Title\r\n\r\nbefore\r\n')
  write('notes.md',edit('L3','after'))
  assert.equal(run('a.md','notes.md','--export','a.md').status,1)
  const result=run('a.md','notes.md','--export','b.md')
  assert.equal(result.status,0,result.stderr)
  assert.equal(read('b.md'),'# Title\r\n\r\nafter\r\n')
  assert.equal(read('a.md'),'# Title\r\n\r\nbefore\r\n')
  assert.match(read('notes.html'),/<mark>after<\/mark>/)
  write('notes.md',edit('L3','more'))
  assert.equal(run('a.md','notes.md','--export','b.md').status,1)
  assert.equal(read('b.md'),'# Title\r\n\r\nafter\r\n')
  assert.equal(list().length,4)
})

const feedbackRanges = result => Array.from(preview(result,'text').matchAll(/ data-change="([^"]+)"/g), m => m[1])

test('feedback follows explicit edit boundaries, including retained lines inside a proposal', () => {
  const review = parseReview(edit('L1-L3','Revised.\n\n') + edit('L4','New.') + edit('L5',''))
  const plan = applyPlan('Start.\n\n\nNext.\nLast.',review.items)
  assert.deepEqual(feedbackRanges(plan),['L1–L3','L4','L5'])
})

test('two-draft decisions cover whole changes regardless of note count or empty sides', () => {
  const notes = parseReview('## L1\nOne\n## R3\nTwo\n## L3\nKeep')
  const split = compare('Old\n\nSame','New\n\nMore\n\nSame','text',notes.items)
  assert.equal(split.changes[0].notes.length,2)
  assert.deepEqual(feedbackRanges(split),['L1 → R1–R3'])
  assert.deepEqual(feedbackRanges(compare('','New','text')),['— → R1'])
  assert.deepEqual(feedbackRanges(compare('Old','','text')),['L1 → —'])
  assert.deepEqual(feedbackRanges(compare('Same','Same','text')),[])
})

test('a reply identifies its explanation even when the author skips the other one at the same range', () => {
  const md = '## L1-L2 术语\n保留术语\n## L3\n另一个位置\n## L1-L2 语气\n保留语气\n'
  const plan = fromPlan('A\nB\nC\n\nD', md + edit('L5','X'))
  const pair = compare(plan.original,plan.revised,'text',parseReview(md).items)
  for (const result of [plan,pair]) {
    const html = preview(result,'text')
    const entries = Array.from(html.matchAll(/data-reply="([^"]+)"(?: data-subject="([^"]+)")?/g),
      ([,range,subject]) => ({ range, subject, retained:true, comment:'' }))
    assert.deepEqual(entries.map(e=>e.subject), ['1/2 术语',undefined,'2/2 语气'])
    entries[2].comment = '同意。'
    const report = reviewSummary(entries)
    assert.equal(report.responses[0].index,2)
    const text = feedbackText('Draft',report,'')
    assert.match(text,/Regarding: 2\/2 语气\n\n> 同意。/)
    assert.doesNotMatch(text,/术语/)
  }
})

test('identical untitled notes stay distinct, with short escaped excerpts only on retained text', () => {
  const note = '## L1\n"A" <B>\n' + 'x'.repeat(80) + '\n'
  const items = parseReview(note + note).items
  const html = preview(compare('A','A','text',items),'text')
  for (const n of [1,2]) assert.ok(html.includes(`data-subject="${n}/2 &quot;A&quot; &lt;B&gt; ${'x'.repeat(40)}…"`))
  assert.doesNotMatch(preview(compare('A','B','text',items),'text'),/data-reply=|data-subject=/)
})

test('comments do not imply decisions, and only untouched changes take the collective choice', () => {
  const entries = [
    { range:'L1', decision:'accept', comment:'Use a shorter title.' },
    { range:'L3', decision:'keep', comment:'' },
    { range:'L5', decision:'', comment:'Think again.\n## L6' },
    { range:'R7', retained:true, comment:'Keep this qualification.' },
    { range:'L8', decision:'', comment:'   ' }
  ]
  const summary = reviewSummary(entries)
  assert.deepEqual(summary.totals, { accepted:1, kept:1, commented:1, pending:1 })
  const unchanged = feedbackText('Draft',summary,'')
  assert.match(unchanged,/\(1\) — Undecided/)
  const accepted = feedbackText('Draft',summary,'accept')
  const kept = feedbackText('Draft',summary,'keep')
  assert.equal(accepted.replace(') — Accept.',') — Undecided.'),unchanged)
  assert.equal(kept.replace(') — Keep original.',') — Undecided.'),unchanged)
  assert.deepEqual(accepted.split('\n').filter(line => line.startsWith('## ')),[
    '## L1 — Accept with comments','## L3 — Keep original','## L5 — Comment','## R7 — Comment on unchanged text'
  ])
  assert.ok(accepted.includes('> Think again.\n> ## L6'))
  assert.ok(!accepted.includes('L8'))
  entries[0].decision = ''
  assert.equal(reviewSummary(entries).totals.commented,2)
  assert.equal(entries[0].comment,'Use a shorter title.')
})

test('an author can decide once for the rest or submit only a reply on unchanged text', () => {
  const pending = reviewSummary([{range:'L1',decision:'',comment:''}])
  assert.equal(feedbackText('Draft',pending,''),'')
  assert.match(feedbackText('Draft',pending,'keep'),/\(1\) — Keep original/)
  const note = reviewSummary([{range:'R2',retained:true,comment:'保留限定。'}])
  assert.equal(note.totals.pending,0)
  assert.equal(feedbackText('Draft',note,'accept'),feedbackText('Draft',note,''))
  assert.match(feedbackText('Draft',note,''),/R2 — Comment on unchanged text\n\n> 保留限定。/)
})
