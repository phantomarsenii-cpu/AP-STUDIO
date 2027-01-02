// Анонимный счёт шагов веб-версии для нашей статистики: только имя шага, один раз на браузер.
// Ни сумм, ни имён, ни данных о человеке. Работает лишь на нашем сайте: проверки и копии страницы не считаются.
const URL_ = 'https://go-stats.eventars.workers.dev/c?l=f-fw-'
const live = /^(www\.)?apstudiomobile\.pl$/.test(location.hostname) && !navigator.webdriver
export function step(name) {
  if (!live || !navigator.onLine) return
  try {
    const key = 'finars-step-' + name
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1') // память недоступна — ошибка, и шаг не считаем, чтобы не повторять его
    navigator.sendBeacon(URL_ + name)
  } catch { /* статистика не должна мешать работе */ }
}
