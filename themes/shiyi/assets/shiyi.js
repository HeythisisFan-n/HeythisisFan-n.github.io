const slides = [...document.querySelectorAll('.slide')]
let current = 0
const pad = n => String(n).padStart(2, '0')
function turn(step) {
  slides[current].hidden = true
  current = (current + step + slides.length) % slides.length
  slides[current].style.setProperty('--step', `${step * 16}px`)
  slides[current].hidden = false
  document.querySelector('.turn output').textContent = `${pad(current + 1)} / ${pad(slides.length)}`
}
document.querySelectorAll('[data-step]').forEach(button => {
  button.addEventListener('click', () => turn(Number(button.dataset.step)))
})
document.querySelector('.frame')?.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') turn(-1)
  if (event.key === 'ArrowRight') turn(1)
})
const random = document.querySelector('[data-random]')
if (random) {
  const urls = JSON.parse(random.dataset.random)
  if (urls.length) random.href = urls[Math.floor(Math.random() * urls.length)]
}

const journal = document.querySelector('.journal')
if (journal && journal.querySelector('section')) {
  const book = journal.querySelector('.spread')
  const pages = [...book.children]
  const tabs = journal.querySelectorAll('.years a')
  const pager = journal.querySelector('.pager')
  const jump = pager.querySelector('.jump')
  const trigger = jump.querySelector('button')
  const list = jump.querySelector('#page-list')
  const choices = pages.map((page, i) => {
    const dates = [...page.querySelectorAll('time')].map(el => el.textContent)
    const range = dates.length > 1 ? `${dates[0]} – ${dates.at(-1)}` : dates[0]
    const item = document.createElement('a')
    item.href = '#' + page.id
    for (const text of [pad(i+1), `${page.dataset.year} 年`, range]) {
      const field = document.createElement('span')
      field.textContent = text
      item.append(field)
    }
    list.append(item)
    return item
  })
  function toggleList(open, restore = false) {
    trigger.setAttribute('aria-expanded',String(open))
    list.hidden = !open
    if (open) {
      list.style.maxHeight = `${Math.max(120,trigger.getBoundingClientRect().top - 24)}px`
      list.querySelector('[aria-current]').focus()
    } else if (restore) trigger.focus({preventScroll:true})
  }
  trigger.onclick = () => toggleList(list.hidden)
  jump.addEventListener('keydown', e => {
    if (e.key === 'Escape') return toggleList(false,true)
    const index = choices.indexOf(e.target)
    const keys = {ArrowDown:index+1,ArrowUp:index-1,Home:0,End:choices.length-1}
    if (!(e.key in keys)) return
    e.preventDefault()
    if (list.hidden) toggleList(true)
    else choices[(keys[e.key]+choices.length)%choices.length].focus()
  })
  document.addEventListener('pointerdown', e => {
    if (!list.hidden && !jump.contains(e.target)) toggleList(false)
  })
  jump.addEventListener('focusout', e => {
    if (!list.hidden && !jump.contains(e.relatedTarget)) toggleList(false)
  })
  const [back, forward] = pager.querySelectorAll(':scope > button')
  const phone = matchMedia('(max-width:760px)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let start = 0
  let step = 1
  let animation
  let drag
  function expose(first) {
    pages.forEach((page, i) => { page.hidden = i < first || i >= first + step })
  }
  function stopTurn() {
    cancelAnimationFrame(animation)
    drag = null
    expose(start)
    book.querySelector('.turning')?.remove()
  }

  // Keep the old spread visible on the stationary side. The turning sheet
  // shows the old page on its face and the incoming page on its reverse.
  function sheet(from, to) {
    const single = step === 1
    const forward = to > from
    const right = single || forward
    const layer = document.createElement('div')
    layer.className = 'turning'
    layer.inert = true
    layer.setAttribute('aria-hidden', 'true')
    function copy(page) {
      const leaf = page?.cloneNode(true) || document.createElement('div')
      leaf.hidden = false
      leaf.removeAttribute('id')
      leaf.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'))
      layer.append(leaf)
      return leaf
    }
    if (!single) copy(pages[from + (forward ? 0 : 1)]).classList.add('leaf', right ? 'verso' : 'recto')
    if (single && !forward) copy(pages[from])
    const shadow = layer.appendChild(document.createElement('div'))
    shadow.className = 'shade'
    const front = copy(pages[single ? Math.min(from,to) : from + Number(forward)])
    const reverse = copy(single ? null : pages[to + Number(!forward)])
    const lifted = layer.appendChild(document.createElement('div'))
    lifted.className = 'lifted'
    lifted.append(reverse)
    for (const side of [front, reverse]) {
      side.classList.add('leaf')
      side.style.left = single || !right ? '0' : '50%'
    }
    if (single) reverse.classList.add('verso')
    const light = reverse.appendChild(document.createElement('div'))
    light.className = 'shade'
    book.append(layer)
    const w = book.clientWidth / step
    const h = book.clientHeight
    const sign = right ? 1 : -1
    const base = right ? 0 : w
    const clip = (x, y, edge) => `polygon(${edge} 0,${x}px 0,${y}px 100%,${edge} 100%)`
    return progress => {
      // In page coordinates the crease is x + k*y = d. Reflect the folded
      // trapezoid across it, compensating for the reverse side's mirrored x.
      const p = single && !forward ? 1 - progress : progress
      const lift = Math.sin(Math.PI * p)
      const k = Math.min(.25, .4*w/h) * Math.pow(lift,.7)
      const d = (1-p)*w + k*h/2
      const scale = 2/(1+k*k)
      const a = scale - 1, b = sign*k*scale
      const x = base + sign*(scale*d - a*(w-base))
      const y = k*scale*(d - (w-base))
      front.style.clipPath = clip(base+sign*d, base+sign*(d-k*h), right ? '0%' : '100%')
      reverse.style.clipPath = clip(base+sign*(w-d), base+sign*(w-d+k*h), right ? '0%' : '100%')
      reverse.style.transform = `matrix(${a},${b},${-b},${a},${x},${y})`
      const angle = Math.atan(k)*180/Math.PI
      const cosine = 1/Math.sqrt(1+k*k)
      const fold = (p-.5)*w*cosine
      lifted.style.filter = `drop-shadow(${-sign*lift*9}px ${lift*9}px ${lift*10}px rgba(48,25,9,${lift*.36}))`
      light.style.background = `linear-gradient(${sign*(90-angle)}deg,transparent calc(50% + ${fold-150}px),#7858371c calc(50% + ${fold-76}px),#7155340a calc(50% + ${fold-32}px),#62472a38 calc(50% + ${fold}px))`
      light.style.opacity = lift
      const crease = (single ? .5-p : 1-p)*w*cosine
      shadow.style.background = `linear-gradient(${sign*(90+angle)}deg,transparent calc(50% + ${crease-40}px),#44210c66 calc(50% + ${crease}px),transparent calc(50% + ${crease+105}px))`
      shadow.style.opacity = lift
    }
  }
  function settle(render, progress = 0, end = 1) {
    const duration = Math.max(170,(phone.matches ? 730 : 940)*Math.abs(end-progress))
    let began
    function frame(time) {
      began ??= time
      const fraction = Math.min(1, (time-began)/duration)
      if (fraction === 1) return stopTurn()
      render(progress + (end-progress)*(1-Math.cos(fraction*Math.PI))/2)
      animation = requestAnimationFrame(frame)
    }
    render(progress)
    animation = requestAnimationFrame(frame)
  }
  function showPage(animate = false) {
    stopTurn()
    const target = document.getElementById(location.hash.slice(1))
    const index = Math.max(0, pages.indexOf(target?.closest('section')))
    const previous = start
    step = phone.matches ? 1 : 2
    start = index - index % step
    updateControls(index)
    if (animate && previous !== start && !reduced.matches) settle(sheet(previous, start))
  }
  function updateControls(index) {
    const end = Math.min(start + step, pages.length)
    toggleList(false)
    choices.forEach((item,i) => {
      if (i === index) item.setAttribute('aria-current','page')
      else item.removeAttribute('aria-current')
    })
    expose(start)
    for (const tab of tabs) {
      if (tab.hash === `#y${pages[index].dataset.year}-1`) tab.setAttribute('aria-current', 'location')
      else tab.removeAttribute('aria-current')
    }
    back.disabled = start === 0
    forward.disabled = end === pages.length
    pager.hidden = back.disabled && forward.disabled
    trigger.querySelector('span').textContent = `${start + 1}${end > start + 1 ? '–' + end : ''} / ${pages.length}`
  }
  function go(hash) {
    if (hash !== location.hash) history.pushState(null, '', hash)
    showPage(true)
    if (journal.getBoundingClientRect().top < 0) journal.scrollIntoView()
  }
  function flip(direction) {
    const page = pages[start + direction * step]
    if (page) go('#' + page.id)
  }
  for (const tab of [...tabs,...choices]) tab.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (list.contains(tab)) toggleList(false,true)
    go(tab.hash)
  })
  back.onclick = () => flip(-1)
  forward.onclick = () => flip(1)
  window.addEventListener('hashchange', () => showPage())
  window.addEventListener('resize', stopTurn)
  phone.addEventListener('change', () => showPage())
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || !list.hidden) return
    if (event.key === 'ArrowLeft') flip(-1)
    if (event.key === 'ArrowRight') flip(1)
  })
  book.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || book.querySelector('.turning')) return
    if (e.pointerType === 'mouse' && e.target.closest('a')) return
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, time:e.timeStamp}
  })
  book.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return
    const dx = drag.x-e.clientX
    if (!drag.direction) {
      if (Math.abs(dx) < 9 || (e.pointerType !== 'mouse' && Math.abs(dx) < Math.abs(drag.y-e.clientY))) return
      drag.direction = Math.sign(dx)
      drag.to = start + drag.direction*step
      if (!pages[drag.to]) { drag = null; return }
      book.setPointerCapture(e.pointerId)
      if (!reduced.matches) {
        expose(drag.to)
        drag.render = sheet(start, drag.to)
      }
    }
    drag.progress = Math.min(1, Math.max(0, dx*drag.direction/book.clientWidth))
    drag.render?.(drag.progress)
  })
  function release(e) {
    if (drag?.id !== e.pointerId) return
    const gesture = drag
    drag = null
    if (!gesture.direction) return
    const quickSwipe = e.pointerType === 'touch' && e.timeStamp-gesture.time < 400 &&
      (gesture.x-e.clientX)*gesture.direction > 54
    const finish = e.type === 'pointerup' && (gesture.progress >= .28 || quickSwipe)
    if (finish) {
      history.pushState(null,'','#'+pages[gesture.to].id)
      // Keep the existing fold until the finger's remaining travel is complete.
      start = gesture.to
      updateControls(start)
      if (gesture.render) settle(gesture.render, gesture.progress)
    } else if (gesture.render) settle(gesture.render, gesture.progress, 0)
  }
  book.addEventListener('pointerup', release)
  book.addEventListener('pointercancel', release)
  showPage()
}

const chapters = [...document.querySelectorAll('.prose h2[id]')]
if (chapters.length >= 3) {
  const contents = document.createElement('nav')
  contents.className = 'chapters'
  contents.setAttribute('aria-label', '文章章节')
  chapters.forEach((heading, i) => {
    const link = document.createElement('a')
    link.href = '#' + heading.id
    link.textContent = `${pad(i+1)} ${heading.textContent}`
    contents.append(link)
  })
  document.querySelector('.mast').after(contents)
}

const prints = document.querySelectorAll('.prints')
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      entry.target.classList.add('reveal')
      observer.unobserve(entry.target)
    }
  })
  prints.forEach(group => observer.observe(group))
}

const links = document.querySelectorAll('.prints a, .moment-photo')
if (links.length && window.HTMLDialogElement) {
  const viewer = document.createElement('dialog')
  viewer.className = 'viewer'
  viewer.setAttribute('aria-label', '照片预览')
  viewer.innerHTML = '<button aria-label="关闭预览">×</button><img alt=""><div><button aria-label="上一张">←</button><output aria-live="polite"></output><button aria-label="下一张">→</button></div>'
  document.body.append(viewer)
  let photo = 0
  function display(index) {
    photo = (index + links.length) % links.length
    const image = viewer.querySelector('img')
    image.src = links[photo].href
    image.alt = links[photo].querySelector('img').alt
    viewer.querySelector('output').textContent = `${photo + 1} / ${links.length}`
  }
  viewer.querySelector('div').hidden = links.length < 2
  const [close, prev, next] = viewer.querySelectorAll('button')
  prev.onclick = () => display(photo - 1)
  next.onclick = () => display(photo + 1)
  viewer.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') display(photo - 1)
    if (e.key === 'ArrowRight') display(photo + 1)
  })
  viewer.addEventListener('click', e => {
    if (e.target === viewer || e.target === close || e.target.matches('img')) viewer.close()
  })
  links.forEach((link, i) => {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      display(i)
      viewer.showModal()
    })
  })
}
