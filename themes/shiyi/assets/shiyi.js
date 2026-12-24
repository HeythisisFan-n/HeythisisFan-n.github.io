const slides = [...document.querySelectorAll('.slide')]
let current = 0
const pad = n => String(n).padStart(2, '0')
function turn(step) {
  slides[current].hidden = true
  current = (current + step + slides.length) % slides.length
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
