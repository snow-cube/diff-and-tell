const all = selector => [...document.querySelectorAll(selector)]
const get = selector => document.querySelector(selector)
const root = document.body
const nav = get('nav')
const manuscript = get('#manuscript')
const reader = get('#reader')
const articles = all('#manuscript article')
const changes = all('article.change')
const blocks = all('#manuscript .block')
const topEdge = () => nav.offsetHeight + 20
const closeMenus = () => all(':popover-open').forEach(panel => panel.hidePopover())
get('#about').onclick = () => { closeMenus(); get('#info').showPopover() }

const bounds = (block, side) => block.dataset[side].split('-').map(Number)
const previews = [...blocks, ...get('#whole-blocks').content.children]
let rows = articles
articles.forEach((row,i) => { row.unit = row.lastUnit = i })
const unfolded = row => !row.closest('details:not([open])')

// Only the active edition is mounted. Source lines link the continuous reading
// order back to the comparison, even when a paragraph spans multiple edits.
function readDraft(side) {
  const units = []
  for (const block of blocks) {
    if (!block.dataset[side]) continue
    const [start,end] = bounds(block,side)
    for (let i=start; i<=end; i++) units[i] = block.closest('article').unit
  }
  return previews.filter(b => b.dataset.flow.includes(side))
    .sort((a,b) => parseInt(a.dataset[side]) - parseInt(b.dataset[side]))
    .map(block => {
      const row = document.createElement('article')
      const [start,end] = bounds(block,side)
      row.unit = units[start]
      row.lastUnit = units[end] ?? row.unit
      row.className = block.hasAttribute('data-level') ? 'head' : 'paragraph'
      const prose = document.createElement('div')
      prose.className = 'prose'
      const copy = block.cloneNode(true)
      copy.classList.remove('focus')
      const preview = copy.querySelector('.reading-preview')
      if (preview) copy.replaceChildren(...preview.childNodes)
      prose.append(copy)
      row.append(prose)
      return row
    })
}

function changeMode(mode) {
  if (root.classList.contains(mode)) return
  finishComment()
  locateNote(null)
  reflow(() => {
    const read = mode === 'original' || mode === 'revised'
    root.className = mode + (read ? ' read' : '')
    rows = read ? readDraft(mode === 'original' ? 'l' : 'r') : articles
    reader.replaceChildren(...(read ? rows : []))
    reader.hidden = !read
    manuscript.hidden = read
    for (const el of all('.context')) el.open = mode !== 'changes'
    for (const button of all('[data-mode]')) button.setAttribute('aria-pressed', button.dataset.mode === mode)
    get('.compact select').value = mode
    updateOutline()
  })
}
for (const button of all('[data-mode]')) button.onclick = () => changeMode(button.dataset.mode)
get('.compact select').onchange = event => changeMode(event.target.value)

// Only the last input device highlights a row in the native picker.
for (const select of all('select')) {
  select.onkeydown = () => select.classList.add('using-keys')
  select.onpointermove = select.onpointerdown = () => select.classList.remove('using-keys')
}

// Derive the outline from this view. In a pair, prefer the revised heading.
const outline = get('#outline')
const home = outline.firstElementChild
for (const link of all('[href="#top"]')) link.onclick = event => {
  event.preventDefault()
  jump(document.documentElement)
}
function updateOutline() {
  for (const el of all('.block[id]')) el.removeAttribute('id')
  const links = []
  for (const row of rows) {
    if (!unfolded(row)) continue
    const column = row.querySelector('.new [data-level]') ? row.querySelector('.new') : row
    for (const heading of column.querySelectorAll('.block[data-level]')) {
      const link = document.createElement('a')
      const number = document.createElement('span')
      number.textContent = heading.querySelector('small')?.textContent || ''
      heading.id = 'nav-' + links.length
      link.href = '#' + heading.id
      link.dataset.level = heading.dataset.level
      link.append(number,heading.dataset.title)
      link.onclick = event => {
        event.preventDefault()
        jump(heading)
      }
      links.push(link)
    }
  }
  get('[popovertarget=outline]').hidden = !links.length
  outline.replaceChildren(home,...links)
}
outline.ontoggle = () => {
  if (!outline.matches(':popover-open')) return
  const active = [...outline.children].findLast(a => get(a.hash).getBoundingClientRect().top <= topEdge()+16)
  for (const a of outline.children) {
    if (a === active) a.setAttribute('aria-current','location')
    else a.removeAttribute('aria-current')
  }
  if (active) outline.scrollTop = active.offsetTop - 60
}
updateOutline()
for (const summary of all('summary:not([hidden])')) {
  summary.onclick = () => requestAnimationFrame(updateOutline)
}

// A selected change is explicit. Free scrolling instead gives us either a
// current change or a gap with one adjacent change in each direction.
let selected = -1, selectedAt = null, previous = -1, next = 0
const trail = get('#trail')
let currentTick
function markPosition(index) {
  const tick = changes[index]?.tick
  if (tick === currentTick) return
  currentTick?.classList.remove('current')
  currentTick = tick
  currentTick?.classList.add('current')
  const total = String(changes.length)
  // A figure space keeps the slash in place when the digit count changes.
  get('#progress').textContent = tick ? String(index+1).padStart(total.length,'\u2007') + ' / ' + total : total + ' 处改动'
}
// The last change may be unable to reach the reading edge at the end of the page.
function fixedChange(edge) {
  if (selected >= 0) return selected
  const atEnd = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1
  return atEnd && changes.at(-1)?.getBoundingClientRect().top > edge ? changes.length-1 : -1
}
function trackChanges() {
  if (selectedAt !== scrollY) selected = -1
  if (!changes.length || !reader.hidden) return
  const edge = topEdge()+1
  let lo = 0, hi = changes.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (changes[mid].getBoundingClientRect().top <= edge) lo = mid + 1
    else hi = mid
  }
  let active = fixedChange(edge)
  if (active < 0 && lo && changes[lo-1].getBoundingClientRect().bottom > edge) active = lo-1
  // Keep the last reached number through gaps, but allow a jump back to it.
  const position = active >= 0 ? active : lo-1
  markPosition(position)
  previous = active >= 0 ? active-1 : position
  next = position+1
  get('#prev').disabled = previous < 0
  get('#next').disabled = next >= changes.length
}
// Several destinations can share a scroll offset, especially in a short draft.
function jump(target) {
  if (!target) return
  closeMenus()
  if (target.closest('details:not([open])') || !target.getClientRects().length) changeMode('compare')
  target.scrollIntoView()
  const row = target.closest('article')
  selected = changes.indexOf(articles[row?.unit])
  selectedAt = scrollY
  trackChanges()
}
manuscript.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#unit-"]')
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  jump(link.closest('article'))
})

// A title describes the whole change only when it has a single explanation.
function trailTitle(change) {
  const notes = change.querySelectorAll('.note')
  const title = notes.length === 1 && notes[0].querySelector('b')?.textContent.trim()
  if (title) return title
  const block = change.querySelector(change.matches('.removed') ? '.old .block' : '.new .block')
  if (block.dataset.title) return block.dataset.title
  const paragraph = block.querySelector('p')
  if (paragraph) {
    // A rendered formula contains several representations of the same expression.
    let text = ''
    function read(node) {
      if (node.nodeType === Node.TEXT_NODE) text += node.data.slice(0,120)
      else if (node.matches('.katex')) text += '…'
      else for (const child of node.childNodes) {
        read(child)
        if (text.length >= 120) break
      }
    }
    read(paragraph)
    return text.trim() === '…' && paragraph.querySelector('.katex') ? '公式' : text.trim()
  }
  if (block.querySelector('.equation')) return '公式'
  if (block.querySelector('figure')) return '插图'
  return block.querySelector('.empty') ? '空行' : '源码'
}

function initTrail() {
  for (const [index,change] of changes.entries()) {
    change.tick = document.createElement('i')
    change.tick.index = index
    trail.append(change.tick)
  }
  // Reuse one preview. Browsing never changes the reading position.
  const tip = document.createElement('div')
  const meta = document.createElement('div'), line = document.createElement('p')
  const context = document.createElement('small'), status = document.createElement('span')
  const position = new Text(), decision = new Text(), title = new Text(), preview = new Text()
  tip.id = 'trail-tip'
  context.append(title)
  status.append(decision)
  meta.append(position,context,status)
  line.append(preview)
  tip.append(meta,line)
  trail.append(tip)

  // Keep the wave local, including when the pointer skips several ticks.
  const levels = ['far','near','peek','near','far']
  let active, delay, step
  function wave(tick, on) {
    levels.forEach((level,i) => changes[tick.index+i-2]?.tick.classList.toggle(level,on))
  }
  function show() {
    const change = changes[active.index]
    const comment = change.querySelector('.remark span').textContent
    const label = trailTitle(change)
    position.data = (active.index+1) + ' / ' + changes.length + '\u2003' + change.dataset.change
    decision.data = change.querySelector('.chip span').textContent
    title.data = comment ? label : ''
    preview.data = comment || label
    line.classList.toggle('quoted', !!comment)
    tip.classList.add('visible')
  }
  function hide() {
    if (!active) return
    clearTimeout(delay)
    wave(active,false)
    active = null
    tip.classList.remove('visible')
  }
  trail.onpointerover = event => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    const tick = event.target
    // Measure and wait only on entry. Subsequent ticks need no layout reads.
    if (!active) {
      step = trail.clientHeight / changes.length
      delay = setTimeout(show,160)
    }
    if (active) wave(active,false)
    active = tick
    wave(active,true)
    tip.style.transform = 'translateY(' + Math.round((tick.index + .5) * step) + 'px)'
    if (tip.classList.contains('visible')) show()
  }
  trail.onclick = event => {
    if (event.pointerType === 'touch') return
    hide()
    jump(changes[event.target.index])
  }
  trail.onpointerleave = hide
  addEventListener('scroll',hide,{passive:true})
  addEventListener('resize',hide)
  addEventListener('blur',hide)
  addEventListener('keydown', event => { if (event.key === 'Escape') hide() })
}

if (changes.length) {
  initTrail()
  get('#prev').onclick = () => jump(changes[previous])
  get('#next').onclick = () => jump(changes[next])
  addEventListener('scroll', trackChanges, {passive:true})
  new ResizeObserver(trackChanges).observe(get('main'))
  trackChanges()
} else {
  get('[data-mode=changes]').disabled = true
  get('option[value=changes]').disabled = true
}

// A closed context can still report layout boxes. Only anchor to unfolded text.
function reflow(update) {
  const edge = topEdge()
  const fixed = changes[fixedChange(edge)]
  const visible = row => unfolded(row) && row.offsetHeight
  const anchor = scrollY > 10 && rows.find(row => visible(row) && row.getBoundingClientRect().bottom > edge)
  const before = anchor && anchor.getBoundingClientRect()
  update()
  if (fixed && reader.hidden) {
    fixed.scrollIntoView()
  } else if (anchor) {
    const target = visible(anchor) ? anchor : rows.find(row => row.lastUnit >= anchor.unit && visible(row))
    if (target && target.unit <= anchor.lastUnit) {
      const after = target.getBoundingClientRect()
      const offset = before.top - edge
      const y = offset < 0 ? offset * after.height / before.height : offset
      scrollBy(0, after.top - edge - y)
    } else {
      (target || rows.findLast(visible))?.scrollIntoView()
    }
  }
  selectedAt = scrollY
  trackChanges()
}

const faces = all('#type [data-face]')
for (const button of faces) button.onclick = () => reflow(() => {
  root.dataset.face = button.dataset.face
  for (const option of faces) option.setAttribute('aria-pressed',option === button)
})
let scale = 100
const sizes = all('[data-scale]')
for (const button of sizes) button.onclick = () => reflow(() => {
  const delta = +button.dataset.scale * 10
  scale = delta ? scale + delta : 100
  root.style.setProperty('--zoom', scale / 100)
  get('#scale').textContent = scale + '%'
  sizes[0].disabled = scale <= 80
  sizes[2].disabled = scale >= 140
})
get('#marks').onclick = event => {
  const plain = document.documentElement.classList.toggle('plain')
  event.currentTarget.setAttribute('aria-checked', !plain)
}
get('#print').onclick = () => { closeMenus(); window.print() }

// Only an explicit line reference marks the corresponding blocks.
let pinned = null
function locateNote(ref) {
  if (pinned === ref) return
  if (pinned) {
    pinned.setAttribute('aria-pressed','false')
    for (const block of all('.block.focus')) block.classList.remove('focus')
  }
  pinned = ref
  if (!ref) return
  ref.setAttribute('aria-pressed','true')
  const item = ref.closest('.note')
  const side = item.dataset.line[0].toLowerCase()
  const first = Number(item.dataset.line.slice(1)), last = Number(item.dataset.end)
  for (const block of blocks) {
    if (!block.dataset[side]) continue
    const [lo,hi] = bounds(block,side)
    if (lo <= last && first <= hi) block.classList.add('focus')
  }
}
document.addEventListener('click', event => {
  const ref = event.target.closest('.note button.ref')
  locateNote(ref === pinned ? null : ref)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') locateNote(null)
})

const dialog = get('#source')
const preview = get('#source pre')
for (const button of all('[data-show]')) button.onclick = () => {
  const el = button.closest('article').querySelector('[data-source="' + button.dataset.show + '"]')
  preview.textContent = el.textContent
  get('#source-name').textContent = button.title.slice(2)
  dialog.showModal()
  preview.scrollTop = 0
}
get('#close').onclick = () => dialog.close()
dialog.onclick = e => {
  if (e.target !== dialog) return
  const rect = dialog.getBoundingClientRect()
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close()
}

let timer
const statusText = get('#status')
function notify(message) {
  const container = dialog.open ? dialog : root
  container.append(statusText)
  statusText.textContent = message
  clearTimeout(timer)
  timer = setTimeout(() => { statusText.textContent = '' }, 1600)
}
async function copyText(text) {
  closeMenus()
  let ok = false
  try {
    await navigator.clipboard.writeText(text)
    ok = true
  } catch {
    const box = document.createElement('textarea')
    box.className = 'manual-copy'
    box.value = text
    box.readOnly = true
    const container = dialog.open ? dialog : root
    container.append(box)
    box.select()
    try { ok = document.execCommand('copy') } catch {}
    if (ok) box.remove()
    else box.onblur = () => box.remove()
  }
  notify(ok ? '已复制' : '已选中，请复制')
  return ok
}
for (const button of all('.copy,[data-full]')) button.onclick = () => {
  const side = button.dataset.full
  copyText(side ? all('[data-source="both"],[data-source="' + side + '"]').map(el => el.textContent).join('') : preview.textContent)
}
const finishComment = initFeedback(copyText, notify, jump)
