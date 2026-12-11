/*
 * monitoramento.js
 * ================
 * REGISTRO DE ERROS com o Sentry (sentry.io, plano grátis "Developer": 1 usuário, 5 mil erros/mês,
 * aviso por e-mail). Quando um computador da loja tem um erro inesperado (tela quebrou, falha no
 * código), ele aparece no painel do Sentry com a tela, o navegador e o passo a passo.
 *
 * - Só liga se existir VITE_SENTRY_DSN no .env (e no site publicado). Sem ele, nada acontece.
 * - A biblioteca do Sentry só é baixada quando está ligado (não pesa no sistema de quem não usa).
 * - Privacidade: não manda e-mail, nome, IP nem o conteúdo das buscas; do usuário vai só o código (id).
 * - Erros "esperados" (estoque insuficiente, sem permissão, sem internet) NÃO são mandados:
 *   só o que é defeito do sistema.
 */
const DSN = import.meta.env.VITE_SENTRY_DSN
let sentry = null
const antes = []          // erros que aconteceram antes do Sentry terminar de carregar

export async function iniciarMonitoramento() {
  if (!DSN || !import.meta.env.PROD || sentry) return
  try {
    const S = await import('@sentry/react')
    S.init({
      dsn: DSN,
      environment: 'producao',
      sendDefaultPii: false,       // sem IP, cookies, e-mail
      tracesSampleRate: 0,         // só erros (não mede desempenho)
      // tira os filtros das URLs (ex.: ?nome=ilike.*joao*) antes de mandar
      beforeBreadcrumb(b) {
        if (b?.data?.url) b.data.url = String(b.data.url).split('?')[0]
        return b
      },
      // não manda erro de falta de internet: isso é tratado pelo modo offline
      beforeSend(evento, dica) {
        const m = String(dica?.originalException?.message || evento?.message || '')
        if (/Failed to fetch|NetworkError|Load failed|sem internet|AbortError/i.test(m)) return null
        return evento
      },
    })
    sentry = S
    antes.splice(0).forEach(([e, c]) => S.captureException(e, { extra: c }))
  } catch (_) { /* sem Sentry o sistema funciona normalmente */ }
}

// Registra um erro inesperado (com um pouco de contexto: em que parte do sistema aconteceu)
export function registrarErro(erro, contexto = {}) {
  if (!DSN) return
  if (sentry) sentry.captureException(erro, { extra: contexto })
  else if (antes.length < 20) antes.push([erro, contexto])
}

// Quem estava usando (só o código do usuário e o papel, nada pessoal)
export function identificarUsuario(perfil) {
  if (sentry && perfil?.id) { sentry.setUser({ id: perfil.id }); sentry.setTag('papel', perfil.papel || '') }
}
