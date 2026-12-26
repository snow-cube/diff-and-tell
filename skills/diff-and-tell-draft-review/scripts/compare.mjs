import { diffArrays } from 'diff'
import { extname } from 'node:path'

export function formatOf(name) {
  const ext = extname(name).toLowerCase()
  return ['.tex', '.latex'].includes(ext) ? 'tex' : ['.md', '.markdown', '.mdx'].includes(ext) ? 'md' : 'text'
}

const lines = text => text.match(/[^\n]*\n|[^\n]+$/g) ?? []
const fence = line => line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
const closes = (line, tag) => line.trim().length >= tag.length && [...line.trim()].every(ch => ch === tag[0])

// Parse the file as a sequence of headings, never treating a heading in a code fence as a note.
export function parseReview(text, file = 'review.md') {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')
  const at = line => `${file}:${line}`
  const intro = { body: [] }, items = []
  let item = intro
  for (let i = 0; i < src.length; i++) {
    const line = src[i]
    const head = /^##\s+([LR])(\d+)(?:\s*[-–]\s*([LR]?)(\d+))?(?:\s+(.*))?$/.exec(line)
    if (head) {
      const [, side, first, endSide, last, title] = head
      if (endSide && side !== endSide) throw Error(`${at(i + 1)} Use the same side at both ends of a range`)
      item = { side, start: +first, end: +(last ?? first), title, body: [], file, line: i + 1 }
      items.push(item)
      continue
    }
    if (/^##\s/.test(line)) throw Error(`${at(i + 1)} Expected a location such as ## L12 or ## R20-R22`)
    const open = fence(line)
    if (!open) { item.body.push(line); continue }
    const start = i
    while (++i < src.length && !closes(src[i], open[1])) {}
    if (i === src.length) throw Error(`${at(start + 1)} Unclosed code fence`)
    if (open[2].trim() !== 'replace') {
      item.codeLine ??= start + 1
      item.body.push(...src.slice(start, i + 1))
    } else {
      if (item.side !== 'L' || item.replacement) throw Error(`${at(start + 1)} Each replace block needs its own L heading`)
      item.replacement = src.slice(start + 1, i)
    }
  }
  const title = intro.body[0]?.match(/^#\s+(.+)$/)?.[1]
  if (title) intro.body.shift()
  for (const entry of items) entry.body = entry.body.join('\n').trim()
  return { title, intro: intro.body.join('\n').trim(), items }
}

export function position({ side, start, end }) {
  return side + start + (end === start ? '' : '–' + side + end)
}

export const blockRange = (blocks, side) => blocks.length
  ? position({ side, start: blocks[0].start, end: blocks.at(-1).end })
  : '—'

function rangeError(item, total) {
  const side = item.side === 'L' ? 'original' : 'revised'
  const reason = item.start < 1 ? 'line numbers start at 1' : item.end < item.start ? 'end precedes start' : 'out of bounds'
  return `${item.file}:${item.line} Invalid range ${position(item)} (${reason}, ${side} lines: ${total})`
}

function special(line, format) {
  if (format === 'text') return
  if (format === 'tex') {
    const h = /^\\(chapter|(?:sub){0,2}section)(\*?)\{([^{}]+)\}(?:\s*\\label\{[^}]+\})?$/.exec(line)
    if (h) return { kind: 'heading', title: h[3], level: ['chapter','section','subsection','subsubsection'].indexOf(h[1]), starred: !!h[2] }
    if (/^\\(chapter|(?:sub){0,2}section)\b/.test(line)) return { kind: 'code' }
    const env = /^\\begin\{([^}]+)\}/.exec(line)?.[1]
    if (env && env !== 'document') {
      const kind = /^figure\*?$/.test(env) ? 'figure' : /^(equation|align|gather|displaymath)\*?$/.test(env) ? 'math' : 'code'
      return { kind, env, closes: s => s.includes(`\\end{${env}}`) }
    }
    if (/^(%|\\(?:end|documentclass|usepackage|begin|label)\{)/.test(line)) return { kind: 'code' }
  } else {
    const h = /^(#{1,6})\s+(.+)/.exec(line)
    if (h) return { kind: 'heading', title: h[2], level: h[1].length }
    const f = fence(line)
    if (f) return { kind: 'code', closes: s => closes(s, f[1]), fenced: true }
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(line)) return { kind: 'figure' }
  }
  if (line.startsWith('$$') || line.startsWith('\\[')) {
    const delimiter = line.startsWith('$$') ? '$$' : '\\]'
    return { kind: 'math', closes: s => s.endsWith(delimiter) }
  }
}

export function splitBlocks(text, format, offset = 0) {
  const rows = lines(text), blocks = []
  const line = i => rows[i].trim()
  for (let i = 0; i < rows.length;) {
    const begin = i
    // A comment introducing a float belongs to that float, including for annotation placement.
    if (format === 'tex' && line(i).startsWith('%')) {
      let next = i + 1
      while (next < rows.length && line(next).startsWith('%')) next++
      if (next < rows.length && /^\\begin\{figure\*?\}/.test(line(next))) i = next
    }
    const content = i, mark = special(line(i), format)
    let type = mark ?? { kind: line(i) ? 'prose' : 'space' }
    i++
    if (mark?.closes) {
      if (mark.fenced || !mark.closes(line(content).slice(2))) {
        while (i < rows.length && !mark.closes(line(i))) i++
        if (i < rows.length) i++
        else type = { kind: 'code' }
      }
    } else if (type.kind === 'prose') {
      while (i < rows.length && line(i) && !special(line(i), format)) i++
    }
    const end = i
    while (i < rows.length && !line(i)) i++
    const raw = rows.slice(begin, i).join('')
    const body = rows.slice(content, end).join('').replace(/^\uFEFF/, '').trimEnd()
    // Paragraph separators belong to the lossless source, not to the alignment key.
    blocks.push({ ...type, start: offset + begin + 1, end: offset + end, through: offset + i, raw, body, key: raw.trimEnd().replace(/\r\n/g, '\n') })
  }
  return blocks
}

export const join = blocks => blocks.map(x => x.raw).join('')

// Both metrics use the full source, regardless of markup, layout or edit boundaries.
export function measure(text) {
  const chars = Array.from(text.replace(/\s/gu, '')).length
  const words = text.replace(/\p{Script=Han}/gu, ' $& ').match(/[\p{L}\d]+(?:[-'’]+[\p{L}\d]+)*/gu)?.length ?? 0
  return { chars, words }
}

const unit = (left, right, same = false) => ({ left, right, same, notes: [] })

// An edit is already an alignment. Emit it once, alongside the untouched stretches.
export function applyPlan(original, items, format = 'text') {
  // The encoding prefix stays outside all editable lines, even when line 1 is deleted.
  const bom = original.startsWith('\uFEFF') ? '\uFEFF' : ''
  const src = lines(original.slice(bom.length))
  const edits = items.filter(e => e.replacement).sort((a, b) => a.start - b.start)
  const output = [bom], groups = []
  if (bom) {
    const prefix = splitBlocks(bom, format, -1)
    groups.push(unit(prefix, prefix, true))
  }
  const defaultEol = original.match(/\r?\n/)?.[0] ?? '\n'
  let cursor = 0, written = 0
  function emit(until, edit) {
    const before = src.slice(cursor, until).join('')
    const end = before.match(/\r?\n$/)?.[0] ?? ''
    const after = !edit ? before : edit.replacement.length
      ? edit.replacement.join(end || defaultEol) + end : ''
    const left = splitBlocks(before, format, cursor)
    const right = splitBlocks(after, format, written)
    if (edit) groups.push({ ...unit(left, right, before === after), proposal: position(edit) })
    else left.forEach((block, i) => groups.push(unit([block], [right[i]], true)))
    output.push(after)
    cursor = until
    written += lines(after).length
  }
  for (const [i, e] of edits.entries()) {
    if (e.start < 1 || e.end < e.start || e.end > src.length) throw Error(rangeError(e, src.length))
    if (e.start <= cursor) {
      const prev = edits[i-1]
      throw Error(`${e.file}:${e.line} Replacement ${position(e)} overlaps ${position(prev)} at line ${prev.line}`)
    }
    if (e.start > cursor + 1) emit(e.start - 1)
    emit(e.end, e)
  }
  if (cursor < src.length) emit(src.length)
  return finish(original, output.join(''), groups, items)
}

// Only two independently supplied files need alignment. Equal blocks delimit runs.
// Parallel, like-shaped runs are read in order. Otherwise keep the two sides independent.
export function compare(a, b, format, items = []) {
  const left = splitBlocks(a, format), right = splitBlocks(b, format)
  const changes = diffArrays(left.map(x => x.key), right.map(x => x.key), { maxEditLength: 2000 })
  const groups = []
  let i = 0, j = 0
  function run(l, r) {
    if (l.length === r.length && l.every((block, k) => block.kind === r[k].kind)) {
      l.forEach((block, k) => groups.push(unit([block], [r[k]], block.key === r[k].key)))
    } else {
      groups.push({ ...unit(l, r), independent: true })
    }
  }
  if (!changes) run(left, right)
  else for (let k = 0; k < changes.length;) {
    const part = changes[k]
    if (part.added || part.removed) {
      const first = i, second = j
      while (changes[k]?.added || changes[k]?.removed) {
        const change = changes[k++]
        if (change.added) j += change.count
        else i += change.count
      }
      run(left.slice(first,i), right.slice(second,j))
    } else {
      for (let n = 0; n < part.count; n++) groups.push(unit([left[i++]], [right[j++]], true))
      k++
    }
  }
  return finish(a, b, groups, items, !changes)
}

// Both paths must cover their sources exactly. A range is shown once, at its first
// changed unit (or its start if unchanged), and keeps both endpoints for the reader.
function finish(original, revised, groups, items, coarse = false) {
  const index = { L: [null], R: [null] }, unplaced = []
  for (const [side, name, input] of [['L','left',original], ['R','right',revised]]) {
    if (groups.map(g => join(g[name])).join('') !== input) throw Error(side + ' source reconstruction failed')
    for (const g of groups)
      for (const block of g[name])
        for (let n = block.start; n <= block.through; n++) index[side][n] = g
  }
  const notes = items.filter(e => e.body || e.title)
  let kept = 0
  for (const note of notes) {
    const table = index[note.side]
    if (note.start < 1 || note.end < note.start || !table[note.start] || !table[note.end]) {
      unplaced.push({ ...note, reason: rangeError(note, table.length - 1) })
      continue
    }
    // Display a note once, but count every change its range touches on the specified side.
    let anchor
    for (let line = note.start; line <= note.end; line++) {
      if (table[line].same) continue
      table[line].covered = true
      anchor ??= line
    }
    if (!anchor) { kept++; anchor = note.start }
    table[anchor].notes.push({ ...note, anchor })
  }
  if (groups.reduce((n,g) => n + g.notes.length, unplaced.length) !== notes.length) throw Error('Note count mismatch')
  return { original, revised, groups, changes: groups.filter(g => !g.same), kept, unplaced, count: notes.length, coarse, stats: [measure(original), measure(revised)],
    left: groups.flatMap(g => g.left), right: groups.flatMap(g => g.right) }
}
