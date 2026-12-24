#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const usage = `Diff & Tell · Side-by-side draft review · UTF-8
  node review.mjs ORIGINAL REVIEW.md [-o OUT.html] [--export REVISED]
  node review.mjs ORIGINAL REVISED REVIEW.md [-o OUT.html]
  node review.mjs --list ORIGINAL REVISED

Writes REVIEW.html beside REVIEW.md. --list prints locations and excerpts only.
With one draft, include at least one replace block. Use --export for a full draft.
With two drafts, supply notes only. REVIEW.md may be empty.

## L12-L14
Putting the deadline first makes it easier to find.
~~~replace
By Friday, send the signed form to the coordinator.
~~~

## R18
The new contact details give readers a way to ask for help.

L = original, R = revised. Lines start at 1. Ranges include both ends.
Only L entries can replace text. Omit the block for a note, leave it empty to delete.`

function read(file) {
  const data = readFileSync(file)
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data) }
  catch { throw Error(`Expected UTF-8 input · ${file}`) }
}

function checkOutput(target, protectedFiles) {
  const key = p => {
    const s = existsSync(p) ? realpathSync(p) : resolve(realpathSync(dirname(p)), basename(p))
    return process.platform === 'win32' ? s.toLowerCase() : s
  }
  const dest = key(target)
  if (protectedFiles.some(file => key(file) === dest) ||
      (existsSync(target) && statSync(target).nlink > 1)) throw Error(`Output conflicts with another file · ${target}`)
}

const coarseMessage = 'Large diff, using sequential alignment'

function listChanges({ changes, coarse }, position) {
  const ranges = (blocks, side) => blocks.map(({ start, end }) => position({ side, start, end })).join(',') || '—'
  console.log(`Changes: ${changes.length}${coarse ? ' · ' + coarseMessage : ''}`)
  for (const g of changes) {
    const first = g.right[0] ?? g.left[0]
    const text = Array.from(first.body.replace(/\s+/gu, ' ').trim())
    const excerpt = text.slice(0,48).join('') + (text.length > 48 ? '…' : '')
    console.log(`${ranges(g.left,'L')} → ${ranges(g.right,'R')}  ${excerpt || '(blank line)'}`)
  }
}

function summary({ changes, kept, count, unplaced, stats }, mode, blockRange) {
  const missing = changes.filter(g => !g.covered)
  const address = g => blockRange(g.left, 'L') + ' → ' + blockRange(g.right, 'R')
  console.log(`${mode} · Notes: ${count} · Changes covered: ${changes.length - missing.length}/${changes.length} · On unchanged text: ${kept} · Unplaced: ${unplaced.length}`)
  if (missing.length) console.log('Missing notes: ' + missing.slice(0,5).map(address).join(' | ') +
    (missing.length > 5 ? ` (+${missing.length - 5} more)` : ''))
  console.log(`Non-space characters: ${stats[0].chars} → ${stats[1].chars} · Sources verified`)
}

async function main() {
  const { positionals: args, values } = parseArgs({ allowPositionals: true, options: {
    out: { type: 'string', short: 'o' }, export: { type: 'string' }, list: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
  } })
  if (values.help) return console.log(usage)
  if (values.list && (args.length !== 2 || values.out !== undefined || values.export !== undefined))
    throw Error('Use --list ORIGINAL REVISED without a review file, -o or --export')
  if (![2,3].includes(args.length)) throw Error(usage)
  const { applyPlan, blockRange, compare, formatOf, parseReview, position } = await import('./compare.mjs')
  const [original] = args, revised = args.length === 3 ? args[1] : null, notes = args.at(-1)
  const format = formatOf(original)
  if (values.list) return listChanges(compare(read(original), read(args[1]), format), position)
  if (!/\.(md|markdown)$/i.test(notes)) throw Error('The last input must be a Markdown review file. For two drafts, supply REVIEW.md even if empty.')
  const output = values.out ?? resolve(dirname(notes), basename(notes, extname(notes)) + '.html')
  if (!/\.html?$/i.test(output)) throw Error('Use an .html output file')
  if (revised && values.export) throw Error('--export requires a proposal and a single original draft')
  checkOutput(output, args)
  if (values.export) checkOutput(values.export, [...args, output])
  const review = parseReview(read(notes), notes)
  const edits = review.items.filter(item => item.replacement).length
  const warnings = new Set()
  if (!revised && !edits) throw Error(`${notes} has no replace block. For notes only, use ORIGINAL REVISED REVIEW.md`)
  if (revised && edits) warnings.add('Using the revised draft. Ignoring replace blocks')
  const a = read(original)
  const result = revised ? compare(a, read(revised), format, review.items) : applyPlan(a, review.items, format)
  const { revised: b } = result
  if (result.coarse) warnings.add(coarseMessage)
  for (const n of result.unplaced) warnings.add('Unplaced ' + n.reason)
  if (!revised) for (const n of review.items) {
    if (n.codeLine && !n.replacement) warnings.add(`${notes}:${n.codeLine} Fence lacks the replace tag. Treating ${position(n)} as a note only`)
  }
  const { render } = await import('./render.mjs')
  const html = render(result, review, {
    name: basename(original), format, warnings, folders: [dirname(original), dirname(revised ?? original)]
  })
  if (values.export) {
    if (existsSync(values.export) && read(values.export) !== b) throw Error(`${values.export} already has different content. Choose another export path`)
    if (!existsSync(values.export)) writeFileSync(values.export, b, { flag: 'wx' })
  }
  writeFileSync(output, html)
  console.log(resolve(output))
  summary(result, revised ? 'Two drafts' : `Replacements: ${edits}`, blockRange)
  if (warnings.size) console.warn('Warning · ' + [...warnings].slice(0,5).join(' | ') + (warnings.size > 5 ? '…' : ''))
}

try { await main() } catch (error) {
  const missingPackage = error.code === 'ERR_MODULE_NOT_FOUND' && error.message.includes('Cannot find package')
  console.error(missingPackage
    ? `Install dependencies once: pnpm --dir "${dirname(fileURLToPath(import.meta.url))}" install --frozen-lockfile --ignore-scripts`
    : 'Review failed · ' + error.message)
  process.exitCode = 1
}
