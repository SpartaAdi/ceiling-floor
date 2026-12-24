import { useEffect } from 'react'

const IDLE_MS = 120_000
const CHECK_MS = 3_600_000

/**
 * Moves the open app to a new version by itself: when you look away or come back,
 * or after two quiet minutes. Never while a window is open in it or you are writing, so no text is lost.
 */
export function useAutoUpdate() {
  useEffect(() => {
    const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined
    if (!sw) return
    let installed = !!sw.controller
    let fresh = false
    let touched = Date.now()
    const load = () => {
      if (!fresh || document.querySelector('dialog[open], textarea:focus')) return
      fresh = false
      window.location.reload()
    }
    const check = () => void sw.getRegistration().then((r) => r?.update()).catch(() => {}) // offline: next time
    const onChange = () => {
      fresh = installed // the very first install is not an update
      installed = true
      if (document.visibilityState === 'hidden') load()
    }
    const onVisibility = () => {
      load()
      if (document.visibilityState === 'visible') check()
    }
    const onTouch = () => void (touched = Date.now())
    const quiet = window.setInterval(() => Date.now() - touched > IDLE_MS && load(), 60_000)
    const hourly = window.setInterval(check, CHECK_MS)
    sw.addEventListener('controllerchange', onChange)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pointerdown', onTouch)
    window.addEventListener('keydown', onTouch)
    return () => {
      window.clearInterval(quiet)
      window.clearInterval(hourly)
      sw.removeEventListener('controllerchange', onChange)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pointerdown', onTouch)
      window.removeEventListener('keydown', onTouch)
    }
  }, [])
}
