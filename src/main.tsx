import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import { App } from './features/App'
import './fonts.css'
import './style.css'
import './mobile.css'

createRoot(document.getElementById('root')!).render(<App />)

if (import.meta.env.PROD && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  function installationFailed() {
    const notice = document.createElement('p')
    notice.className = 'notice'
    notice.setAttribute('role', 'alert')
    notice.textContent = 'Çevrimdışı kurulum tamamlanamadı. İnternete bağlıyken çalışmaya devam edebilirsin. Bağlantını ve boş depolama alanını kontrol edip sayfayı yenile.'
    document.body.prepend(notice)
  }
  navigator.serviceWorker.register('/sw.js').then((registration) => {
    // Registration can succeed before the first cache.addAll finishes.
    if (registration.active || registration.waiting) return
    const worker = registration.installing
    if (!worker || worker.state === 'redundant') return installationFailed()
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !registration.active && !registration.waiting) installationFailed()
    })
  }).catch(installationFailed)
}
