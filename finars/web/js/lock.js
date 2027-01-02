// PIN при открытии. Хранится только отпечаток PIN в этом браузере; данные он не шифрует, а закрывает экран (SecurityHelper.kt).
import { $, act, memo, openSheet, refresh, stop, t, toast, val } from './ui.js'

const KEY = 'finars-pin', PAUSE = [30, 60, 300, 900, 1800], AWAY = 60000
const read = () => { try { return JSON.parse(memo.get(KEY)) } catch { return null } }
const write = v => { if (v) memo.set(KEY, JSON.stringify(v)); else try { localStorage.removeItem(KEY) } catch { /* нечего убирать */ } }
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
async function digest(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 210000 }, key, 256))
}
export const hasPin = () => !!read()?.hash
const wait = p => Math.ceil(((p.until ?? 0) - Date.now()) / 1000)
const late = s => (s >= 60 ? t('lock_locked_out_minutes', Math.floor(s / 60), s % 60) : t('lock_locked_out_seconds', s))
/** Верный PIN → true; неверный → текст ошибки. После пяти промахов пауза растёт. */
async function check(pin) {
  const p = read()
  if (wait(p) > 0) return late(wait(p))
  if (await digest(pin, p.salt) === p.hash) { write({ salt: p.salt, hash: p.hash }); return true }
  const tries = (p.tries ?? 0) + 1, pause = tries >= 5 ? PAUSE[Math.min(tries - 5, PAUSE.length - 1)] : 0
  write({ ...p, tries, until: pause ? Date.now() + pause * 1000 : 0 })
  return pause ? late(pause) : t('lock_wrong_pin')
}
let box = null
/** Закрывает экран, пока не введён верный PIN. */
export function lock() {
  if (!hasPin() || box) return Promise.resolve()
  return new Promise(done => {
    box = document.createElement('dialog'); box.id = 'lock'
    box.innerHTML = `<form novalidate><img src="img/logo.png" alt=""><h1>${t('lock_title')}</h1><p class="dim">${t('lock_subtitle')}</p><input class="in" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="PIN"><p class="red small" role="alert" data-msg></p><button class="btn main" type="submit">${t('lock_unlock_button')}</button><p class="dim small" data-help hidden>${t('w_pin_forgot')}</p></form>`
    box.addEventListener('cancel', e => e.preventDefault())
    box.addEventListener('close', () => { if (box) box.showModal() }) // второе нажатие «Назад» на Android закрывает окно само
    const form = $('form', box), msg = $('[data-msg]', box); let busy = false
    const attempt = async () => {
      const pin = form.elements.pin.value
      if (busy || !/^\d{4,6}$/.test(pin)) return
      busy = true; const r = await check(pin); busy = false
      if (r === true) { const b = box; box = null; clearInterval(timer); b.close(); b.remove(); return done() }
      msg.textContent = r; form.elements.pin.value = ''; $('[data-help]', box).hidden = false; form.elements.pin.focus()
    }
    form.onsubmit = e => { e.preventDefault(); attempt() }
    const timer = setInterval(() => { const s = wait(read() ?? {}); if (s > 0) msg.textContent = late(s); else if (msg.dataset.was > 0) msg.textContent = ''; msg.dataset.was = s }, 500)
    document.body.append(box); box.showModal(); form.elements.pin.focus()
  })
}
let left = 0
document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > AWAY) lock() })

const pinField = (name, label) => `<label class="f">${label}<input class="in" name="${name}" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></label>`
const setPin = () => openSheet(t('security_set_pin_title'), `<p class="dim small">${t('w_pin_about')}</p>${pinField('a', t('security_set_pin_message'))}${pinField('b', t('security_confirm_pin_title'))}<button class="btn main" type="submit">${t('save')}</button>`, async f => {
  if (!/^\d{4,6}$/.test(val(f, 'a'))) return stop(f, f.elements.a, t('security_pin_length_error'))
  if (val(f, 'a') !== val(f, 'b')) return stop(f, f.elements.b, t('security_pin_mismatch'))
  const salt = hex(crypto.getRandomValues(new Uint8Array(16))); write({ salt, hash: await digest(val(f, 'a'), salt) })
  refresh(); toast(t('security_pin_saved'))
})
act.pin = () => {
  if (!hasPin()) return void setPin()
  openSheet(t('security_disable_pin_title'), `${pinField('now', t('security_enter_current_pin'))}<div class="btns"><button class="btn main" type="submit" value="change">${t('security_change_pin')}</button><button class="btn danger" type="button" data-off>${t('w_pin_off')}</button></div>`, async f => {
    const r = await check(val(f, 'now'))
    if (r !== true) return stop(f, f.elements.now, r)
    if (f.dataset.off) { write(null); refresh(); toast(t('security_pin_disabled')) } else setTimeout(setPin, 60)
  }).addEventListener('click', e => { if (e.target.closest('[data-off]')) { const f = e.currentTarget; f.dataset.off = 1; f.requestSubmit(); setTimeout(() => { delete f.dataset.off }) } })
}
