/*
 * main.jsx
 * ========
 * Ponto de entrada do sistema.
 * Liga o React na <div id="root"> do index.html e carrega o estilo (styles.css).
 * Também liga o "service worker" (public/sw.js), que guarda o site para abrir sem internet.
 * Normalmente você NÃO precisa mexer aqui.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

// MODO OFFLINE: guarda os arquivos do site no navegador (só no site publicado, não no npm run dev)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      const urls = [...new Set([
        ...performance.getEntriesByType('resource').map((r) => r.name),
        ...[...document.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="modulepreload"]')].map((x) => x.src || x.href),
      ])]
      reg.active?.postMessage({ tipo: 'guardar', urls })
    } catch (_) { /* sem service worker o sistema funciona, só não abre sem internet */ }
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)
