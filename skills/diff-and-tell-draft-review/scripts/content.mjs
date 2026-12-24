import { readFileSync, realpathSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, isAbsolute } from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { diffArrays } from 'diff'
import katex from 'katex'

export const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const code = text => '<pre><code>' + esc(text) + '</code></pre>'
const label = /\\label\{([^}]+)\}/g

// Inline font data keeps even a copied/printed page independent of the installation.
export function mathStyles() {
  const dist = dirname(createRequire(import.meta.url).resolve('katex'))
  const css = readFileSync(join(dist, 'katex.min.css'), 'utf8')
  const license = readFileSync(join(dist, '../LICENSE'), 'utf8')
  return '/* ' + license + ' */\n' + css.replace(/src:url\((fonts\/[\w-]+\.woff2)\)[^}]+/g, (_, file) =>
    'src:url(data:font/woff2;base64,' + readFileSync(join(dist, file)).toString('base64') + ') format("woff2")')
}

function picture(folder, filename) {
  // Only raster assets within the input directory. Never execute TeX, HTML, or user scripts.
  const base = realpathSync(folder)
  const outside = file => isAbsolute(relative(base, file)) || /^\.\.(?:[\\/]|$)/.test(relative(base, file))
  if (isAbsolute(filename) || outside(resolve(base, filename))) throw Error()
  const file = realpathSync(resolve(base, filename))
  if (outside(file)) throw Error()
  let ext = extname(file).slice(1).toLowerCase().replace(/^jpg$/, 'jpeg')
  let data
  if (ext === 'pdf') {
    data = execFileSync('pdftoppm', ['-singlefile','-scale-to','2100','-png',file],
      { windowsHide: true, timeout: 15000, maxBuffer: 16000000, stdio: ['ignore','pipe','pipe'] })
    ext = 'png'
  } else {
    if (!['png','jpeg','webp','gif'].includes(ext)) throw Error()
    data = readFileSync(file)
  }
  return `data:image/${ext};base64,${data.toString('base64')}`
}

export function references(blocks, format) {
  let figure = 0, equation = 0
  const refs = new Map(), levels = []
  for (const b of blocks) {
    if (b.kind === 'heading') {
      levels.length = b.level + 1
      if (!b.starred) {
        levels[b.level] = (levels[b.level] ?? 0) + 1
        b.number = levels.filter(Boolean).join('.')
      }
    }
    if (b.kind === 'math' && b.env && !b.env.endsWith('*') && b.env !== 'displaymath') b.number = String(++equation)
    if (b.kind === 'figure') b.number = String(++figure)
    if (format === 'tex' && b.number) for (const match of b.body.matchAll(label)) refs.set(match[1], b.number)
  }
  return refs
}

// Keep formulas and references atomic. Never insert diff markup into generated math.
const tokenPattern = /\$[^$\n]+?\$|\\\([^\n]*?\\\)|\\(?:eqref|ref|cite)\{[^}]+\}|\\(?:textbf|textit|emph)\{[^{}]*\}|\*\*[^*\n]+\*\*|`[^`\n]+`|--+|\p{Script=Han}|[a-zA-Z0-9]+(?:['’-][a-zA-Z0-9]+)*|\s+|./gu
const tokenize = text => text.match(tokenPattern) ?? []

export function highlight(group) {
  if (group.same || group.left.length !== 1 || group.right.length !== 1) return
  const [a] = group.left, [b] = group.right
  if (a.kind !== 'prose' || b.kind !== 'prose' || a.body.length + b.body.length > 8000) return
  const left = tokenize(a.body), right = tokenize(b.body)
  const diff = diffArrays(left, right, { maxEditLength: 220 })
  if (!diff) return
  const edits = diff.reduce((n, p) => n + (p.added || p.removed ? p.count : 0), 0)
  if (edits > Math.max(5, (left.length + right.length) * .34)) return
  a.parts = diff.filter(p => !p.added)
  b.parts = diff.filter(p => !p.removed)
}

export function contentRenderer(warnings) {
  const assets = new Map(), mathCache = new Map()
  function math(expr, displayMode) {
    const key = displayMode + expr
    if (!mathCache.has(key)) {
      const rendered = katex.renderToString(expr, { displayMode, trust: false, strict: 'ignore', maxSize: 20 })
      mathCache.set(key, rendered)
    }
    return mathCache.get(key)
  }

  function inline(tokens, format, refs) {
    return tokens.map(t => {
      if (format === 'text') return esc(t)
      if (t.startsWith('`') && t.length > 2) return '<code>' + esc(t.slice(1,-1)) + '</code>'
      if (t.startsWith('**')) return '<strong>' + esc(t.slice(2,-2)) + '</strong>'
      if (t.startsWith('$') && t.length > 2 || t.startsWith('\\(')) {
        try { return math(t.startsWith('$') ? t.slice(1,-1) : t.slice(2,-2), false) }
        catch { warnings.add('Some inline math is shown as source'); return '<code>' + esc(t) + '</code>' }
      }
      if (format === 'tex') {
        if (t === '--' || t === '---') return t === '--' ? '–' : '—'
        if (t === '~') return '&nbsp;'
        const ref = t.match(/^\\(eqref|ref)\{([^}]+)\}/)
        if (ref && refs.has(ref[2])) return ref[1] === 'eqref' ? '(' + refs.get(ref[2]) + ')' : refs.get(ref[2])
        const style = t.match(/^\\(textbf|textit|emph)\{(.*)\}/)
        if (style) {
          const tag = style[1] === 'textbf' ? 'strong' : 'em'
          return `<${tag}>${esc(style[2])}</${tag}>`
        }
      }
      return esc(t)
    }).join('')
  }
  function block(b, format, refs, folder) {
    const line = b.body
    const prose = s => inline(tokenize(s), format, refs)
    if (b.kind === 'space') return '<span class="empty">空行</span>'
    if (b.kind === 'heading') return `<h2><small>${esc(b.number ?? '')}</small>${prose(b.title)}</h2>`
    if (b.kind === 'figure') {
      const md = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
      // Preview a complete single-image figure or show the entire source, never just the first image.
      const tex = line.trim().match(/^\\begin\{figure\*?\}(?:\[[^\]]*\])?\s*(?:\\centering\s*)?\\includegraphics(?:\[[^\]]*\])?\{([^{}]+)\}\s*(?:\\caption\{([^{}]*)\}\s*)?(?:\\label\{[^{}]*\}\s*)?\\end\{figure\*?\}$/)
      const path = md?.[2] ?? tex?.[1]
      const caption = md?.[1] ?? tex?.[2]
      if (path) {
        const key = resolve(folder, path)
        try {
          if (!assets.has(key)) assets.set(key, picture(folder, path))
          return `<figure><img loading="lazy" alt="${esc(caption || path)}" src="${assets.get(key)}"><figcaption><b>Fig. ${b.number}</b> ${prose(caption ?? '')}</figcaption></figure>`
        } catch { warnings.add(`Image shown as source · ${path}`) }
      }
      return code(line)
    }
    if (b.kind === 'math') {
      let expr = b.env ? line.trim().slice(b.env.length + 8, -(b.env.length + 6)) : line.trim().slice(2, -2)
      if (b.env?.startsWith('align')) expr = '\\begin{aligned}' + expr + '\\end{aligned}'
      if (b.env?.startsWith('gather')) expr = '\\begin{gathered}' + expr + '\\end{gathered}'
      try {
        const html = math(expr.replace(label, '').trim(), true)
        return `<div class="equation"><div>${html}</div>${b.number ? '<span>(' + b.number + ')</span>' : ''}</div>`
      } catch { warnings.add(`Math shown as source at line ${b.start}`); return code(line) }
    }
    if (b.kind === 'code') return code(line)
    const text = b.parts ? b.parts.map(p => {
      const html = inline(p.value, format, refs)
      return (p.added || p.removed) && html.trim() ? '<mark>' + html + '</mark>' : html
    }).join('') : prose(line)
    return '<p>' + text + '</p>'
  }
  return {
    block, get hasMath() { return mathCache.size > 0 },
    note: text => inline(tokenize(text), 'md', new Map()).replaceAll('\n','<br>')
  }
}
