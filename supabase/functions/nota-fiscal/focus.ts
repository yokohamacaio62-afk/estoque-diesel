// =====================================================================
//  Conversa com a API da Focus NFe (https://doc.focusnfe.com.br).
//  - Homologação (teste, sem valor fiscal): https://homologacao.focusnfe.com.br
//  - Produção (nota de verdade):            https://api.focusnfe.com.br
//  O TOKEN de cada ambiente fica só nos segredos do Supabase (nunca no site nem no GitHub):
//    FOCUS_TOKEN_HOMOLOGACAO e FOCUS_TOKEN_PRODUCAO
//  FOCUS_URL_HOMOLOGACAO / FOCUS_URL_PRODUCAO só servem para testar com uma Focus falsa.
// =====================================================================

const ENDERECOS = {
  homologacao: 'https://homologacao.focusnfe.com.br',
  producao: 'https://api.focusnfe.com.br',
}

export type Ambiente = 'homologacao' | 'producao'
export type RespostaFocus = { status: number; json: Record<string, unknown> }

/** Erro de rede (a Focus não respondeu): não dá para saber se a nota chegou lá. */
export class FocusSemResposta extends Error {}

export interface Focus {
  emitir(ref: string, corpo: unknown): Promise<RespostaFocus>
  consultar(ref: string): Promise<RespostaFocus>
  cancelar(ref: string, justificativa: string): Promise<RespostaFocus>
  baixar(caminho: string): Promise<Uint8Array>
}

/** Conexão com a Focus do ambiente da nota, ou null se o token daquele ambiente não foi cadastrado. */
export function conectarFocus(ambiente: Ambiente): Focus | null {
  const sufixo = ambiente === 'producao' ? 'PRODUCAO' : 'HOMOLOGACAO'
  const token = Deno.env.get(`FOCUS_TOKEN_${sufixo}`)
  if (!token) return null
  const base = (Deno.env.get(`FOCUS_URL_${sufixo}`) ?? ENDERECOS[ambiente]).replace(/\/$/, '')
  // a Focus usa "autenticação básica": o token é o usuário e a senha fica vazia
  const autorizacao = 'Basic ' + btoa(`${token}:`)

  async function pedir(metodo: string, caminho: string, corpo?: unknown): Promise<RespostaFocus> {
    let resposta: Response
    try {
      resposta = await fetch(base + caminho, {
        method: metodo,
        headers: { Authorization: autorizacao, 'Content-Type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(25_000),
      })
    } catch (erro) {
      console.error('focus sem resposta', metodo, caminho, String(erro))
      throw new FocusSemResposta('A Focus não respondeu.')
    }
    const texto = await resposta.text()
    let json: Record<string, unknown> = {}
    try {
      json = texto ? JSON.parse(texto) : {}
    } catch (_) {
      json = { mensagem: texto.slice(0, 300) }
    }
    return { status: resposta.status, json }
  }

  const ref = (texto: string) => encodeURIComponent(texto)
  return {
    emitir: (referencia, corpo) => pedir('POST', `/v2/nfe?ref=${ref(referencia)}`, corpo),
    consultar: (referencia) => pedir('GET', `/v2/nfe/${ref(referencia)}?completa=0`),
    cancelar: (referencia, justificativa) => pedir('DELETE', `/v2/nfe/${ref(referencia)}`, { justificativa }),
    async baixar(caminho) {
      // os caminhos dos arquivos vêm da própria Focus (ex.: /arquivos_development/.../x.pdf)
      if (!caminho.startsWith('/')) throw new Error('caminho de arquivo inesperado')
      const resposta = await fetch(base + caminho, {
        headers: { Authorization: autorizacao },
        signal: AbortSignal.timeout(25_000),
      })
      if (!resposta.ok) throw new Error(`arquivo da Focus: ${resposta.status}`)
      return new Uint8Array(await resposta.arrayBuffer())
    },
  }
}
