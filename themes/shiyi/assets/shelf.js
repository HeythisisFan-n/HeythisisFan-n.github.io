const rail = document.querySelector('.shelf-years')
if (rail) {
  const markers = [...rail.querySelectorAll('a')]
  const sections = markers.map(a => document.getElementById(a.hash.slice(1)))
  function markYear() {
    const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2
    const target = sections.findIndex(section => '#' + section.id === location.hash)
    let index = sections.findLastIndex(section => section.getBoundingClientRect().top <= Math.max(88, innerHeight * .25))
    if (atBottom && (scrollY > 0 || target >= 0)) {
      index = target >= 0 && sections[target].getBoundingClientRect().top >= 0 ? target : sections.length - 1
    }
    const active = markers[Math.max(0, index)]
    if (active.hasAttribute('aria-current')) return
    rail.querySelector('[aria-current]')?.removeAttribute('aria-current')
    active.setAttribute('aria-current','location')
    if (active.offsetLeft < rail.scrollLeft || active.offsetLeft + active.offsetWidth > rail.scrollLeft + rail.clientWidth)
      rail.scrollLeft = active.offsetLeft
    if (active.offsetTop < rail.scrollTop || active.offsetTop + active.offsetHeight > rail.scrollTop + rail.clientHeight)
      rail.scrollTop = active.offsetTop
  }
  window.addEventListener('scroll',markYear,{passive:true})
  window.addEventListener('resize',markYear)
  window.addEventListener('hashchange',markYear)
  markYear()
}

const shelfDialog = document.querySelector('.shelf-dialog')
if (shelfDialog?.showModal) {
  function showWork(work) {
    const cover = work.querySelector('.shelf-cover').cloneNode(true)
    cover.querySelector('b')?.remove()
    const note = work.nextElementSibling.cloneNode(true)
    note.removeAttribute('id')
    note.querySelector('h3').id = 'work-title'
    shelfDialog.querySelector('.shelf-detail').replaceChildren(cover,note)
    shelfDialog.showModal()
    shelfDialog.scrollTop = 0
  }
  document.querySelectorAll('.shelf-open').forEach(work => {
    work.setAttribute('aria-haspopup','dialog')
    work.addEventListener('click',e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      showWork(work)
    })
  })
  shelfDialog.querySelector('button').onclick = () => shelfDialog.close()
  shelfDialog.addEventListener('click',e => {
    if (e.target !== shelfDialog) return
    const r = shelfDialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shelfDialog.close()
  })
}
