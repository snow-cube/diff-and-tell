// Entries follow the manuscript. A reply to retained text never counts as a change.
export function reviewSummary(entries) {
  const totals = { accepted: 0, kept: 0, commented: 0, pending: 0 }
  const responses = []
  for (const [index, item] of entries.entries()) {
    const { decision, retained } = item
    const comment = item.comment.trim()
    if (!retained) {
      const key = decision === 'accept' ? 'accepted' : decision === 'keep' ? 'kept'
        : comment ? 'commented' : 'pending'
      totals[key]++
    }
    if (comment || decision) responses.push({ ...item, index, comment })
  }
  return { totals, responses }
}

export function feedbackText(title, { totals, responses }, rest) {
  const pending = totals.pending
  if (!responses.length && !(pending && rest)) return ''
  const parts = ['# ' + title.replace(/[\r\n]+/g, ' ') + ' — Review feedback']
  if (pending) {
    const action = rest === 'accept' ? 'Accept' : rest === 'keep' ? 'Keep original' : 'Undecided'
    parts.push('Changes without an author decision or comment (' + pending + ') — ' + action + '.')
  }
  for (const { range, decision, comment, retained, subject } of responses) {
    const label = retained ? 'Comment on unchanged text' : decision === 'accept' ? 'Accept'
      : decision === 'keep' ? 'Keep original' : 'Comment'
    const detail = decision && comment ? ' with comments' : ''
    parts.push('## ' + range + ' — ' + label + detail)
    if (subject) parts.push('Regarding: ' + subject)
    if (comment) parts.push(comment.split(/\r?\n/).map(line => '> ' + line).join('\n'))
  }
  return parts.join('\n\n') + '\n'
}

export function initFeedback(copyText, notify, jump) {
  const find = selector => document.querySelector(selector)
  const button = find('#opinions')
  const panel = find('#feedback')
  const title = find('#info h1').textContent
  const list = find('#responses')
  const rest = find('#rest')
  const copy = find('#copy-feedback')
  const download = find('#download-feedback')
  const editor = find('#editor')
  const field = editor.querySelector('textarea')
  const template = find('#response').content.firstElementChild
  const reply = find('#reply').content.firstElementChild
  let editing = null, exported = ''

  // A click promotes a hover preview. Only previews follow the pointer.
  let open = null
  function show(tools, mode = 'pinned') {
    if (open && open !== tools) {
      delete open.dataset.open
      open.querySelector('.reveal').setAttribute('aria-expanded',false)
    }
    open = tools
    if (open) {
      open.dataset.open = mode
      open.querySelector('.reveal').setAttribute('aria-expanded',true)
    }
  }
  document.addEventListener('pointerdown', event => {
    if (open && (!open.contains(event.target) || event.target === open)) show(null)
  })
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !open) return
    const toggle = open.querySelector('.reveal')
    if (toggle.offsetWidth) toggle.focus({preventScroll:true})
    else if (open.contains(document.activeElement)) document.activeElement.blur()
    show(null)
  })

  // A change has one decision even when its explanations are split across columns.
  const locations = document.querySelectorAll('#manuscript :is([data-change],[data-reply])')
  const entries = Array.from(locations, target => {
    const { change, reply: reference, subject } = target.dataset
    const retained = !!reference
    const range = (reference || change).replaceAll('–','-')
    const item = { range, retained, subject, decision: '', comment: '' }
    const view = (retained ? reply : template).cloneNode(true)
    view.querySelector('.annotate').onclick = view.querySelector('.remark').onclick = () => edit(item, view)
    if (retained) {
      target.replaceWith(view)
      view.prepend(target)
    } else {
      const area = target.querySelector('.review-area')
      area.append(view)
      bindDecision(item, view, area)
    }
    return item
  })
  button.hidden = !entries.length

  function bindDecision(item, view, area) {
    const tools = view.querySelector('.tools')
    const toggle = tools.querySelector('.reveal')
    const chip = toggle.querySelector('.chip')
    const { range } = item
    function labelToggle(label = '') {
      toggle.title = label ? label + '，更改决定' : '审阅改动'
      toggle.setAttribute('aria-label', toggle.title + ' ' + range)
    }
    labelToggle()
    toggle.onclick = () => {
      for (const animation of chip.getAnimations()) animation.cancel()
      show(tools.dataset.open === 'pinned' ? null : tools)
    }
    const actions = view.querySelector('.actions')
    actions.setAttribute('aria-label', '审阅 ' + range)
    actions.addEventListener('focusin', () => show(tools))
    tools.addEventListener('focusout', event => {
      if (tools === open && !tools.contains(event.relatedTarget)) show(null)
    })
    const options = actions.querySelectorAll('[data-decision]')
    for (const option of options) {
      option.onclick = event => {
        finish()
        item.decision = item.decision === option.dataset.decision ? '' : option.dataset.decision
        const move = item.decision && event.detail > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches
        const start = move && option.getBoundingClientRect().left
        const label = item.decision === 'accept' ? '已采纳' : item.decision === 'keep' ? '已保留' : ''
        tools.classList.toggle('decided', !!label)
        labelToggle(label)
        const result = chip.querySelector('span')
        result.replaceChildren()
        if (label) result.append(option.firstElementChild.cloneNode(true),label)
        for (const choice of options) {
          const active = choice.dataset.decision === item.decision
          choice.setAttribute('aria-pressed',active)
          choice.title = active ? '撤销决定' : choice.dataset.decision === 'accept' ? '采纳修改稿' : '保留原稿'
        }
        changed(item, view)
        toggle.focus({preventScroll:true})
        show(null)
        // Keep the button clickable at its final position throughout the move.
        if (move) {
          const dx = start - chip.getBoundingClientRect().left
          chip.animate([{ transform:'translateX('+dx+'px)' }, { transform:'none' }],
            { duration:190, easing:'cubic-bezier(.2,.75,.25,1)' })
        }
      }
    }
    area.onpointerenter = event => {
      if (event.pointerType !== 'mouse' || event.buttons || open?.dataset.open === 'pinned') return
      if (!item.decision && editing?.item !== item) show(tools,'preview')
    }
    area.onpointerleave = () => {
      if (tools.dataset.open === 'preview') show(null)
    }
  }
  const text = (report = reviewSummary(entries)) => feedbackText(title, report, rest.value)
  function warn(event) {
    const value = text()
    if (!value || value === exported) return
    event.preventDefault()
    event.returnValue = true
  }
  function changed(item, view) {
    if (view && !item.retained) view.closest('article').tick.classList.toggle('marked', !!(item.decision || item.comment))
    const report = reviewSummary(entries)
    if (!report.totals.pending) rest.value = ''
    const hasFeedback = !!(report.responses.length || rest.value)
    copy.disabled = download.disabled = !hasFeedback
    button.classList.toggle('marked', hasFeedback)
    if (hasFeedback && (!exported || text(report) !== exported)) window.addEventListener('beforeunload', warn)
    else window.removeEventListener('beforeunload', warn)
  }
  function saved(value) {
    exported = value
    changed()
  }
  function resize() {
    field.style.height = 'auto'
    field.style.height = field.scrollHeight + 'px'
  }
  window.addEventListener('resize', () => { if (editing) resize() })
  // Move one editor between responses. Escape keeps the draft, Cancel restores it.
  function edit(item, view) {
    finish()
    editing = { item, view, original:item.comment }
    field.value = item.comment
    view.querySelector('.remark').before(editor)
    view.classList.add('editing')
    editor.hidden = false
    resize()
    field.focus({ preventScroll:true })
    editor.scrollIntoView({ block:'nearest' })
  }
  function finish(cancel = false, focus = false) {
    if (!editing) return
    const { item, view, original } = editing
    editing = null
    item.comment = cancel ? original : field.value.trim()
    editor.hidden = true
    view.classList.remove('editing')
    const remark = view.querySelector('.remark')
    remark.hidden = !item.comment
    remark.querySelector('span').textContent = item.comment
    view.querySelector('.annotate').hidden = !!item.comment
    changed(item, view)
    if (focus) {
      const next = item.comment ? '.remark' : item.retained ? '.annotate' : '.reveal'
      view.querySelector(next).focus({ preventScroll:true })
    }
  }
  field.oninput = () => {
    editing.item.comment = field.value
    resize()
    window.addEventListener('beforeunload', warn)
  }
  editor.onkeydown = event => {
    if (event.isComposing) return
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault()
      finish(false,true)
    }
  }
  find('#finish-comment').onclick = () => finish(false,true)
  find('#cancel-comment').onclick = () => finish(true,true)

  function updatePanel() {
    const { totals, responses } = reviewSummary(entries)
    for (const [key,n] of Object.entries(totals)) find('#'+key).textContent = n
    rest.parentElement.hidden = !totals.pending
    rest.previousElementSibling.textContent = '其余 ' + totals.pending + ' 处改动'
    list.replaceChildren()
    for (const { index, range, comment, decision, retained, subject } of responses) {
      const link = document.createElement('button')
      const loc = document.createElement('span')
      loc.textContent = subject ? range + '\u2003' + subject : range
      const value = document.createElement('span')
      value.textContent = decision === 'accept' ? '已采纳' : decision === 'keep' ? '保留原稿' : retained ? '原文批注' : '批注'
      link.append(loc,value)
      if (comment) {
        const note = document.createElement('p')
        note.textContent = comment
        link.append(note)
      }
      link.onclick = () => {
        const target = locations[index]
        jump(target)
        const control = target.querySelector(retained ? 'button.ref' : '.new .label .ref,.old .label .ref')
        control?.focus({preventScroll:true})
      }
      list.append(link)
    }
  }
  panel.onbeforetoggle = event => {
    if (event.newState === 'open') {
      finish()
      updatePanel()
    }
  }
  rest.onchange = () => changed()
  changed()
  copy.onclick = async () => {
    const value = text()
    panel.hidePopover()
    if (await copyText(value)) saved(value)
  }
  download.onclick = () => {
    const value = text()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([value], { type:'text/markdown;charset=utf-8' }))
    link.download = panel.dataset.name.replace(/\.[^.]+$/, '') + '.feedback.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    panel.hidePopover()
    saved(value)
    notify('已请求下载')
  }
  window.addEventListener('beforeprint', () => finish())
  return () => finish()
}
