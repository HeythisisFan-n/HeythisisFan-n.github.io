const shelfDialog = document.querySelector('.shelf-dialog')
if (shelfDialog?.showModal) {
  function showWork(work) {
    const cover = work.querySelector('.shelf-cover').cloneNode(true)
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
