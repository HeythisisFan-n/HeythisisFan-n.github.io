const rail = document.querySelector('.date-nav')
if (rail) {
  const years = []
  for (const link of rail.querySelectorAll('a')) {
    const target = document.getElementById(link.hash.slice(1))
    if (link.matches('.date-year')) years.push({link,target,months:[]})
    else years.at(-1).months.push({link,target})
  }

  function markDate() {
    const line = Math.max(120,Math.min(200,innerHeight * .22))
    const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2
    const target = document.querySelector(':target')
    const top = target?.getBoundingClientRect().top
    // Several months can start in one row or share the last possible scroll position.
    const pinned = top >= -1 && (bottom || top <= line)
    const reached = entry => entry.target.getBoundingClientRect().top <= line
    const year = (pinned && years.find(y => y.target.contains(target))) ||
      (bottom && scrollY > 0 ? years.at(-1) : years.findLast(reached)) || years[0]
    const {months} = year
    let month = months[0]
    if (pinned && target !== year.target) {
      const date = target.closest('.scrap,.shelf-item')?.querySelector('time')?.dateTime
      month = months.find(m => m.target === target || m.target.id === `m-${date?.slice(0,7)}`)
    } else if (!pinned && year.target.getBoundingClientRect().top < 0) {
      month = bottom ? months.at(-1) : months.findLast(reached) || months[0]
    }
    const active = month ? [year.link,month.link] : [year.link]
    if (active.every(a => a.hasAttribute('aria-current'))) return
    rail.querySelectorAll('[aria-current]').forEach(a => a.removeAttribute('aria-current'))
    for (const a of active) a.setAttribute('aria-current','location')
    for (const a of active) {
      const row = a.parentElement
      if (a.offsetLeft < row.scrollLeft || a.offsetLeft + a.offsetWidth > row.scrollLeft + row.clientWidth)
        row.scrollLeft = a.offsetLeft
    }
    const last = month ? month.link.parentElement : year.link
    if (year.link.offsetTop < rail.scrollTop || last.offsetTop + last.offsetHeight > rail.scrollTop + rail.clientHeight)
      rail.scrollTop = year.link.offsetTop
  }
  window.addEventListener('scroll',markDate,{passive:true})
  window.addEventListener('resize',markDate)
  window.addEventListener('hashchange',markDate)
  window.addEventListener('pageshow',markDate)
  markDate()
}
