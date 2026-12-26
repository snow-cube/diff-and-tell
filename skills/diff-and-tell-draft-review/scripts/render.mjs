import { readFileSync } from 'node:fs'
import { blockRange, join, position, splitBlocks } from './compare.mjs'
import { contentRenderer, references, esc, highlight, mathStyles } from './content.mjs'

const asset = file => readFileSync(new URL('../assets/' + file, import.meta.url), 'utf8')
const num = n => n.toLocaleString('en-US')
const delta = n => (n > 0 ? '+' : '') + num(n)

// Small inline icons keep the document portable.
const paths = {
  outline: 'M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM9 4V20M5.8 8h.4m-.4 3h.4',
  down: 'm6 9 6 6 6-6', up: 'm6 15 6-6 6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  source: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  copy: 'M8 10q0-2 2-2h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2ZM15 5q0-2-2-2H5q-2 0-2 2v8q0 2 2 2',
  print: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6ZM17 11h1',
  close: 'M6 6l12 12M6 18 18 6', top: 'M12 20V7m-6 6 6-6 6 6M5 3h14',
  plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
  note: 'M8 18H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3.5ZM8 9h8M8 13h5',
  fold: 'M12 2v7m-3-3 3 3 3-3m-3 16v-7m-3 3 3-3 3 3M3 12h18',
  unfold: 'M12 9V2m-3 3 3-3 3 3m-3 10v7m-3-3 3 3 3-3M3 12h18',
  accept: 'm4 12 5 5L20 6',
  review: 'M20 12.5V18a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h5.5M9 15l.8-3.7L18.4 2.7a1.7 1.7 0 0 1 2.4 0l.5.5a1.7 1.7 0 0 1 0 2.4L12.7 14.2ZM16.5 4.6l2.9 2.9',
  keep: 'M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2',
  pen: 'm15 5 4 4M4 20l4.5-1L21 6.5a1.4 1.4 0 0 0 0-2L19.5 3a1.4 1.4 0 0 0-2 0L5 15.5Z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  stats: 'M5 19v-6M12 19V5M19 19V9'
}
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${key === 'more' ? 3.4 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
const hint = text => `title="${text}" aria-label="${text}"`

function source(blocks, side) {
  if (!blocks.length) return ''
  const raw = esc(join(blocks)).replaceAll('\r','&#13;')
  return `<code hidden data-source="${side}">${raw}</code>`
}

function sourceButton(side, range) {
  const name = side === 'L' ? '原稿' : side === 'R' ? '修改稿' : '正文'
  return `<button class="source" data-show="${side}" ${hint(`查看${name}源码 ${range}`)}>${icon('source')}</button>`
}

function metrics([left, right]) {
  const percent = left.chars ? (right.chars-left.chars)*100/left.chars : 0
  const rate = percent ? ` <small>(${percent>0 ? '+' : ''}${percent.toFixed(1)}%)</small>` : ''
  const rows = [['chars','非空白字符'],['words','词项']].map(([key,title]) =>
    `<tr><td>${title}</td><td>${num(left[key])}</td><td>${num(right[key])}</td><td>${delta(right[key]-left[key])}${key==='chars' ? rate : ''}</td></tr>`)
  return `<table><thead><tr><th>篇幅</th><th>原稿</th><th>修改稿</th><th>变化</th></tr></thead>
  <tbody>${rows.join('')}</tbody></table>
  <p class="muted">统计包含标记、公式和代码。词项按字母和数字估算，连字符词算一项，汉字逐字计。</p>`
}

function toolbar({ title, name, intro, changes, count, stats, face }) {
  const modes = [['compare','对照'],['changes','只看改动'],['original','原稿'],['revised','修改稿']]
  const remark = `<button class="remark" title="编辑批注" hidden><span></span>${icon('pen')}</button>`
  const annotate = `<button class="annotate" ${hint('写批注')}>${icon('pen')}</button>`
  return `<nav aria-label="审阅工具">
  <div class="start">
    <button popovertarget="outline" hidden ${hint('目录')}>${icon('outline')}</button>
    <button class="title" popovertarget="info" ${hint('文稿信息与篇幅')}><span>${esc(title)}</span>${icon('down')}</button>
  </div>
  <div class="modes" role="group" aria-label="阅读模式">${modes.map(([m,s])=>`<button data-mode="${m}" aria-pressed="${m==='compare'}">${s}</button>`).join('')}</div>
  <label class="compact"><select aria-label="阅读模式">${modes.map(([m,s])=>`<option value="${m}">${s}</option>`).join('')}</select>${icon('down')}</label>
  <div class="end">
    ${changes ? `<div class="step"><button id="prev" ${hint('上一处改动')}>${icon('up')}</button><span id="progress">${changes} 处改动</span><button id="next" ${hint('下一处改动')}>${icon('down')}</button></div>` : ''}
    <button id="opinions" popovertarget="feedback" ${hint('审阅意见')}>${icon('pen')}<span>审阅意见</span></button>
    <button popovertarget="type" ${hint('阅读设置')} class="aa">Aa</button>
    <button popovertarget="more" ${hint('更多操作')}>${icon('more')}</button>
  </div>
</nav>
${changes ? '<div id="trail" aria-hidden="true"></div>' : ''}
<section popover id="feedback" aria-label="审阅意见" data-name="${esc(name)}">
  <h2>审阅意见${changes ? `<small>${changes} 处改动</small>` : ''}<button id="close-feedback" popovertarget="feedback" popovertargetaction="hide" ${hint('关闭')}>${icon('close')}</button></h2>
  <div class="totals" role="group" aria-label="改动统计"${changes ? '' : ' hidden'}>
    <div><b id="accepted"></b>已采纳</div><div><b id="kept"></b>保留原稿</div>
    <div><b id="commented"></b>仅批注</div><div><b id="pending"></b>未处理</div>
  </div>
  <div id="responses"></div>
  <label class="remaining"><span></span><select id="rest" aria-label="其余未处理的改动">
    <option value="">暂不决定</option><option value="accept">全部采纳</option><option value="keep">全部保留原稿</option>
  </select>${icon('down')}</label>
  <p>意见仅存于当前页面，关闭前请复制或下载。</p>
  <footer><button id="download-feedback">${icon('download')}下载 Markdown</button>
  <button class="primary" id="copy-feedback">${icon('copy')}复制审阅意见</button></footer>
</section>
<template id="reply"><div class="response reply">${remark}${annotate}</div></template>
<template id="response">
  <div class="response">
    ${remark}
    <div class="tools">
      <button class="reveal" aria-expanded="false"><span class="chip">${icon('review')}<span></span>${icon('down')}</span></button>
      <div class="actions" role="group">
        <button data-decision="accept" aria-pressed="false" title="采纳修改稿">${icon('accept')}采纳</button>
        <button data-decision="keep" aria-pressed="false" title="保留原稿">${icon('keep')}保留</button>
        ${annotate}
      </div>
    </div>
  </div>
</template>
<div id="editor" hidden>
  <textarea rows="1" aria-label="我的批注" placeholder="写下你的意见…" autocomplete="off"></textarea>
  <footer><button id="cancel-comment">取消</button><button id="finish-comment" aria-keyshortcuts="Control+Enter Meta+Enter">完成</button></footer>
</div>
<section popover id="outline" aria-label="目录"><a href="#top">${icon('top')}开头</a></section>
<section popover id="info" aria-label="文稿信息">
  <h1>${esc(title)}</h1>${intro}
  <div class="counts">${changes} 处改动　${count} 条说明</div>${metrics(stats)}
  ${name !== title ? `<div class="file">${esc(name)}</div>` : ''}
</section>
<section popover id="type" aria-label="阅读设置">
  <div class="faces">${[['serif','衬线'],['sans','无衬线']].map(([f,label])=>`<button data-face="${f}" aria-pressed="${face===f}"><span aria-hidden="true">Aa</span>${label}</button>`).join('')}</div>
  <div class="scale">字号<div><button data-scale="-1" ${hint('缩小字号')}>${icon('minus')}</button><button id="scale" data-scale="0" ${hint('恢复默认字号')}>100%</button><button data-scale="1" ${hint('放大字号')}>${icon('plus')}</button></div></div>
  <button id="marks" role="switch" aria-checked="true">差异高亮<span></span></button>
</section>
<section popover id="more" aria-label="更多操作">
  <button id="about">${icon('stats')}文稿信息与篇幅</button>
  <button data-full="L">${icon('copy')}复制原稿全文</button>
  <button data-full="R">${icon('copy')}复制修改稿全文</button>
  <hr><button id="print">${icon('print')}打印</button><a href="#top">${icon('top')}回到开头</a>
</section>
<dialog id="source" aria-labelledby="source-name">
  <div><strong id="source-name"></strong><button class="copy" ${hint('复制源码')}>${icon('copy')}</button><button id="close" ${hint('关闭')}>${icon('close')}</button></div>
  <pre></pre>
</dialog>
<div id="status" role="status"></div>`
}

// The source document owns numbering and paragraph boundaries. Reuse each intact
// review block in the reader. A cut through a block needs just one whole preview.
function draft(text, pieces, format) {
  const blocks = splitBlocks(text, format).filter(b => b.kind !== 'space')
  const refs = references(blocks, format)
  const starts = new Map(blocks.map(b => [b.start, b]))
  const whole = new Set()
  for (const b of pieces) {
    const match = starts.get(b.start)
    if (match && match.end === b.end && match.kind === b.kind && match.body === b.body) {
      b.number = match.number
      whole.add(b)
      starts.delete(b.start)
    }
  }
  return { refs, whole, extra: [...starts.values()] }
}

function heading(b) {
  return b.kind === 'heading' ? ` data-level="${b.level}" data-title="${esc(b.title.replaceAll('--','–'))}"` : ''
}
const range = (block, side) => `data-${side}="${block.start}-${block.through}"`

// A change needs its enclosing headings. All other retained text belongs to
// context, regardless of how many unrelated sections it spans.
function manuscript(articles) {
  const ancestors = []
  for (const a of articles) {
    for (const block of a.blocks) {
      if (block.kind === 'heading') {
        ancestors.length = block.level
        if (a.same) ancestors[block.level] = a
      }
      if (!a.same) ancestors.forEach(h => { h.fold = false })
    }
  }

  let html = '', seenChange = false
  for (let i = 0; i < articles.length;) {
    const a = articles[i]
    if (!a.fold) {
      html += a.html
      seenChange ||= !a.same
      i++
      continue
    }
    const start = i
    while (articles[i]?.fold) i++
    const run = articles.slice(start,i)
    const content = run.map(a => a.html).join('')
    if (run.every(a => a.blank)) { html += content; continue }
    const between = seenChange && articles[i] && !articles[i].same
    html += `<details class="context" open><summary${between ? '' : ' hidden'} ${hint('展开或收起上下文')}>${icon('unfold')}${icon('fold')}</summary>${content}</details>`
  }
  return html
}

export function render(result, review, { name, folders, format, warnings }) {
  const { groups, unplaced, count, stats } = result
  const leftDraft = draft(result.original, result.left, format)
  const rightDraft = draft(result.revised, result.right, format)
  const renderer = contentRenderer(warnings)
  const title = review.title || name
  const changes = result.changes.length
  // Only replies sharing a retained range need more than a line reference.
  const subjects = new Map()
  for (const g of groups) {
    if (!g.same || g.notes.length < 2) continue
    for (const same of Map.groupBy(g.notes, position).values()) {
      if (same.length < 2) continue
      same.forEach((n,i) => {
        const words = [...(n.title?.trim() || n.body).replace(/\s+/g,' ')]
        const label = words.length > 48 ? words.slice(0,48).join('') + '…' : words.join('')
        subjects.set(n, `${i+1}/${same.length} ${label}`)
      })
    }
  }
  function noteHTML(n, repeated = false, retained = false) {
    const label = position(n)
    const reply = retained ? ` data-reply="${label}"` : ''
    const subject = subjects.has(n) ? ` data-subject="${esc(subjects.get(n))}"` : ''
    const ref = n.anchor
      ? `<button class="ref" aria-label="标出对应正文 ${label}" aria-pressed="false">${label}</button>`
      : `<span class="ref">${label}</span>`
    return `<div class="note" data-line="${n.side + n.start}" data-end="${n.end}"${reply}${subject}>${icon('note')}<div>${repeated ? '' : ref}${n.title ? '<b>' + esc(n.title) + '</b>' : ''}${renderer.note(n.body)}</div></div>`
  }
  const notes = (items, repeated, retained) => items.length ? `<aside>${items.map(n => noteHTML(n, repeated, retained)).join('')}</aside>` : ''
  const articles = groups.map((g,i) => {
    const id = 'unit-' + (i+1)
    highlight(g)
    const left = g.left.map(b => renderer.block(b, format, leftDraft.refs, folders[0]))
    const right = g.right.map(b => renderer.block(b, format, rightDraft.refs, folders[1]))
    const sameView = left.length === right.length && left.every((html,k) => html === right[k])
    const shared = g.same && sameView
    const head = shared && g.left.length === 1 && g.left[0].kind === 'heading'
    const rawOnly = !g.same && sameView
    const l = blockRange(g.left, 'L'), r = blockRange(g.right, 'R')
    const location = g.same ? '' : ` data-change="${g.proposal || l + ' → ' + r}"`
    const primary = g.right.some(b => b.kind === 'heading') || g.left.length === 0 ? g.right : g.left

    function body(blocks, side, previews) {
      if (!blocks.length) return '<div class="empty">—</div>'
      return blocks.map((b,k) => {
        const ranges = shared ? range(g.left[k],'l') + ' ' + range(g.right[k],'r') : range(b,side.toLowerCase())
        const flow = ((shared || side === 'L') && leftDraft.whole.has(g.left[k]) ? 'l' : '') +
          ((shared || side === 'R') && rightDraft.whole.has(g.right[k]) ? 'r' : '')
        const local = g.independent ? notes(g.notes.filter(n=>n.side === side && b.start <= n.anchor && n.anchor <= b.through)) : ''
        const display = rawOnly ? `<pre>${esc(b.raw)}</pre><div class="reading-preview">${previews[k]}</div>` : previews[k]
        return `<div class="block" ${ranges} data-flow="${flow}"${heading(b)}>${display}</div>${local}`
      }).join('')
    }
    const identical = shared && join(g.left) === join(g.right)
    const raw = identical ? source(g.left, 'both') : source(g.left, 'L') + source(g.right, 'R')
    if (shared && !g.notes.length && g.left.every(b=>b.kind==='space')) {
      return { same: true, fold: true, blocks: [], blank: true, html: raw }
    }
    function column(cls, caption, blocks, side, previews, ref) {
      const line = blocks.length ? `<a class="ref" href="#${id}">${ref}</a>${sourceButton(side, ref)}` : ''
      return `<div class="side ${cls}"><div class="label">${caption}${line}</div><div class="prose">${body(blocks,side,previews)}</div></div>`
    }
    const prose = shared
      ? `<div class="prose single">${body(g.right,'R',right)}</div><div class="locator"><a href="#${id}" ${hint(l+' → '+r)}>#</a>${identical ? sourceButton('both',l+' → '+r) : sourceButton('L',l) + sourceButton('R',r)}</div>`
      : `<div class="dual">${column('old','原稿',g.left,'L',left,l)}${column('new','修改稿',g.right,'R',right,r)}</div>`
    const repeated = !g.same && g.left.length === 1 && g.right.length === 1 && g.notes.length === 1 && [l,r].includes(position(g.notes[0]))
    const explanation = g.independent ? '' : notes(g.notes, repeated, g.same)
    const reviewArea = g.same ? explanation : `<div class="review-area">${explanation}</div>`
    return { same: g.same, fold: g.same, blocks: primary, html: `<article id="${id}" class="${head ? 'head' : g.same ? 'same' : 'change'}${!g.left.length ? ' added' : !g.right.length ? ' removed' : ''}"${location}${shared ? ' tabindex="-1"' : ''}>
      ${rawOnly ? '<div class="fallback">预览相同，显示源码差异</div>' : ''}${prose}${reviewArea}${raw}</article>` }
  })

  const content = manuscript(articles)
  const extra = [leftDraft, rightDraft].map((draft,i) => {
    const side = i ? 'r' : 'l'
    return draft.extra.map(b => `<div class="block" ${range(b,side)} data-flow="${side}"${heading(b)}>${renderer.block(b, format, draft.refs, folders[i])}</div>`).join('')
  }).join('')
  const orphan = unplaced.length ? `<section id="unplaced"><h2>未定位说明（${unplaced.length}）</h2>${unplaced.map(n => noteHTML(n)).join('')}</section>` : ''
  const intro = review.intro ? `<p>${renderer.note(review.intro)}</p>` : ''
  const face = format === 'tex' ? 'serif' : 'sans'
  if (count !== ((content+orphan).match(/class="note" data-line=/g) ?? []).length) throw Error('Rendered note count does not match the review')
  return `<!doctype html>
<html lang="zh-CN" id="top"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(title)} — 双栏审阅</title><style>${renderer.hasMath ? mathStyles() : ''}
${asset('review.css')}</style></head><body class="compare" data-face="${face}">
${toolbar({title, name, intro, changes, count, stats, face})}
<main class="${format}">${orphan}<section id="manuscript">${content || '<p class="empty">两份正文均为空。</p>'}</section><section hidden id="reader"></section></main>
<template id="whole-blocks">${extra}</template>
<script type="module">${asset('feedback.mjs')}
${asset('page.js')}</script></body></html>`
}
