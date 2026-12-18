/*
 * sw.js — "service worker" do MODO OFFLINE
 * ==========================================
 * Guarda os arquivos do site (páginas, scripts, estilos, fontes) no navegador para o sistema
 * ABRIR MESMO SEM INTERNET. Os dados (peças, clientes, vendas) não passam por aqui: eles ficam
 * em src/lib/offline.js.
 * - Página (index.html): tenta a internet primeiro (pega a versão nova do Netlify); se não
 *   responder em 4 s, usa a cópia guardada.
 * - Arquivos /assets/ (têm o código da versão no nome) e fontes: usa a cópia; se não tiver, baixa e guarda.
 * - A página avisa quais arquivos ela usa (mensagem "guardar") para já ficarem salvos na 1ª visita.
 * (ignoreVary: a cópia vale mesmo que o servidor mande "Vary" — senão ela não seria achada sem internet.)
 * Normalmente você NÃO precisa mexer aqui. Se mudar algo, troque o número em CACHE.
 */
const CACHE = 'estoque-diesel-v1'
const FONTES = ['fonts.googleapis.com', 'fonts.gstatic.com']

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add('/'))
      .catch(() => {}),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) if (nome !== CACHE) await caches.delete(nome)
      await self.clients.claim()
    })(),
  )
})

function comLimite(promessa, ms) {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error('tempo')), ms)
    promessa.then(
      (r) => {
        clearTimeout(t)
        ok(r)
      },
      (e) => {
        clearTimeout(t)
        falha(e)
      },
    )
  })
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // página do sistema: internet primeiro, cópia se falhar
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const r = await comLimite(fetch(req), 4000)
          if (r.ok) cache.put('/', r.clone())
          return r
        } catch (_) {
          return (await cache.match('/', { ignoreVary: true })) || Response.error()
        }
      })(),
    )
    return
  }

  // arquivos do site e fontes: cópia primeiro
  const doSite =
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') || /\.(png|svg|ico|webmanifest)$/.test(url.pathname))
  if (doSite || FONTES.includes(url.hostname)) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        const guardado = await cache.match(req, { ignoreVary: true })
        if (guardado) return guardado
        const r = await fetch(req)
        if (r.ok || r.type === 'opaque') cache.put(req, r.clone())
        return r
      })(),
    )
  }
})

// A página manda a lista de arquivos que está usando: guarda todos e apaga as versões antigas.
self.addEventListener('message', (e) => {
  if (e.data?.tipo !== 'guardar') return
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const urls = (e.data.urls || []).filter((u) => {
        try {
          const x = new URL(u)
          return (x.origin === self.location.origin && x.pathname.startsWith('/assets/')) || FONTES.includes(x.hostname)
        } catch (_) {
          return false
        }
      })
      for (const u of urls) {
        if (!(await cache.match(u, { ignoreVary: true }))) {
          try {
            const r = await fetch(u)
            if (r.ok || r.type === 'opaque') await cache.put(u, r)
          } catch (_) {
            /* tenta na próxima */
          }
        }
      }
      // apaga arquivo antigo quando existe um novo com o mesmo nome (ex.: index-ABC.js → index-XYZ.js)
      const atuais = urls.map((u) => new URL(u).pathname).filter((p) => p.startsWith('/assets/'))
      const prefixo = (p) => p.replace(/-[^-/]+(\.\w+)$/, '$1')
      const prefixosAtuais = new Set(atuais.map(prefixo))
      for (const req of await cache.keys()) {
        const p = new URL(req.url).pathname
        if (p.startsWith('/assets/') && !atuais.includes(p) && prefixosAtuais.has(prefixo(p))) await cache.delete(req)
      }
    })(),
  )
})
