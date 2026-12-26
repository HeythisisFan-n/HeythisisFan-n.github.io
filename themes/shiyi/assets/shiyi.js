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

if (prints.length && window.HTMLDialogElement) {
  const viewer = document.createElement('dialog')
  viewer.className = 'viewer'
  viewer.setAttribute('aria-label', '照片预览')
  viewer.innerHTML = '<button aria-label="关闭预览">×</button><img alt="">'
  document.body.append(viewer)
  viewer.addEventListener('click', () => viewer.close())
  document.querySelectorAll('.prints a').forEach(link => {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      viewer.querySelector('img').src = link.href
      viewer.showModal()
    })
  })
}
