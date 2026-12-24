/*
 * main.jsx
 * ========
 * Ponto de entrada do sistema.
 * Liga o React na <div id="root"> do index.html e carrega as fontes (Inter e JetBrains Mono) e o estilo (pasta styles/).
 * Também liga o "service worker" (public/sw.js), que guarda o site para abrir sem internet,
 * o registro de erros (lib/monitoramento.js, só se houver VITE_SENTRY_DSN) e a tela de erro (ErroTela).
 * Normalmente você NÃO precisa mexer aqui.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import ErroTela from './components/ErroTela.jsx'
import { iniciarMonitoramento } from './lib/monitoramento.js'
// fontes guardadas no próprio site (pacotes @fontsource): não dependem do Google e funcionam sem internet
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '@fontsource/jetbrains-mono/latin-600.css'
import './styles/index.css'

// MODO OFFLINE: guarda os arquivos do site no navegador (só no site publicado, não no npm run dev)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const registroServiceWorker = await navigator.serviceWorker.ready
      const urls = [
        ...new Set([
          ...performance.getEntriesByType('resource').map((r) => r.name),
          ...[...document.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="modulepreload"]')].map(
            (x) => x.src || x.href,
          ),
        ]),
      ]
      registroServiceWorker.active?.postMessage({ tipo: 'guardar', urls })
    } catch (_) {
      /* sem service worker o sistema funciona, só não abre sem internet */
    }
  })
}

iniciarMonitoramento()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErroTela>
      <App />
    </ErroTela>
  </StrictMode>,
)
