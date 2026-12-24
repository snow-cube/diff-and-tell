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
articles.forEach((row,i) => { row.unit = i })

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
      row.lastUnit = units[end]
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
  clearNote()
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

// Derive the outline from this view. In a pair, prefer the revised heading.
const outline = get('#outline')
const home = outline.firstElementChild
for (const link of all('[href="#top"]')) link.onclick = event => {
  event.preventDefault()
  closeMenus()
  scrollTo(0,0)
}
function updateOutline() {
  for (const el of all('.block[id]')) el.removeAttribute('id')
  const links = []
  for (const row of rows) {
    if (row.closest('details:not([open])')) continue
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
        closeMenus()
        heading.scrollIntoView()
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
  const active = selected >= 0 ? selected :
    lo && changes[lo-1].getBoundingClientRect().bottom > edge ? lo-1 : -1
  previous = active >= 0 ? active-1 : lo-1
  next = active >= 0 ? active+1 : lo
  const label = active < 0 ? changes.length + ' 处改动' : (active + 1) + ' / ' + changes.length
  if (get('#progress').textContent !== label) get('#progress').textContent = label
  get('#prev').disabled = previous < 0
  get('#next').disabled = next >= changes.length
}
function step(index) {
  const target = changes[index]
  if (!target) return
  target.scrollIntoView()
  selected = index
  selectedAt = scrollY
  trackChanges()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    target.animate([{backgroundColor:'#f0f0ee'},{backgroundColor:'transparent'}],550)
}
if (changes.length) {
  get('#prev').onclick = () => step(previous)
  get('#next').onclick = () => step(next)
  addEventListener('scroll', trackChanges, {passive:true})
  new ResizeObserver(trackChanges).observe(get('main'))
  trackChanges()
} else {
  get('[data-mode=changes]').disabled = true
  get('option[value=changes]').disabled = true
}

// Keep the visible text or the explicitly selected change through reflow.
function reflow(update) {
  const anchor = scrollY > 10 && rows.find(a => a.offsetHeight && a.getBoundingClientRect().bottom > topEdge())
  const offset = anchor && anchor.getBoundingClientRect().top - topEdge()
  const fraction = anchor && Math.max(0, -offset / anchor.offsetHeight)
  update()
  if (selected >= 0 && reader.hidden) {
    changes[selected].scrollIntoView()
  } else if (anchor) {
    if (anchor.offsetHeight) {
      const y = Math.max(0,offset) - fraction * anchor.offsetHeight
      scrollBy(0,anchor.getBoundingClientRect().top - topEdge() - y)
    } else {
      const target = rows.find(a => (a.lastUnit ?? a.unit) >= anchor.unit && a.offsetHeight) || rows.findLast(a => a.offsetHeight)
      target?.scrollIntoView()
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

// Hover, focus and activation all identify the same single range.
let pinned = null
function showNote(item) {
  for (const block of all('.block.focus')) block.classList.remove('focus')
  if (!item) return
  const side = item.dataset.line[0].toLowerCase()
  const first = Number(item.dataset.line.slice(1)), last = Number(item.dataset.end)
  for (const block of blocks) {
    if (!block.dataset[side]) continue
    const [lo,hi] = bounds(block,side)
    if (lo <= last && first <= hi) block.classList.add('focus')
  }
}
function clearNote() {
  pinned?.setAttribute('aria-pressed','false')
  pinned = null
  showNote(null)
}
for (const item of all('article .note')) {
  item.onpointerenter = e => { if (e.pointerType === 'mouse') showNote(item) }
  item.onpointerleave = () => showNote(pinned)
  item.onfocus = () => showNote(item)
  item.onblur = clearNote
  item.onclick = () => {
    const activate = pinned !== item
    clearNote()
    if (activate) {
      pinned = item
      item.setAttribute('aria-pressed','true')
      showNote(item)
    }
  }
  item.onkeydown = event => {
    if (event.key === 'Escape') clearNote()
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      item.click()
    }
  }
}
document.addEventListener('pointerdown', event => {
  if (pinned && !pinned.contains(event.target)) clearNote()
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
for (const button of all('.copy,[data-full]')) button.onclick = async () => {
  const side = button.dataset.full
  const text = side ? all('[data-source="both"],[data-source="' + side + '"]').map(el => el.textContent).join('') : preview.textContent
  closeMenus()
  const container = dialog.open ? dialog : root
  container.append(statusText)
  let ok = false
  try {
    await navigator.clipboard.writeText(text)
    ok = true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.readOnly = true
    container.append(box)
    box.select()
    try { ok = document.execCommand('copy') } catch {}
    if (ok) box.remove()
    else box.onblur = () => box.remove()
  }
  statusText.textContent = ok ? '已复制' : '已选中，请复制'
  clearTimeout(timer)
  timer = setTimeout(() => { statusText.textContent = '' }, 1600)
}
