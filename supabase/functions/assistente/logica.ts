// Lógica do assistente separada do servidor, para poder TESTAR sem internet e sem gastar
// (supabase/functions/assistente/logica.test.ts roda no "npm test" e no CI).
// conversar() recebe as funções que falam com a IA e com o banco, então o teste usa versões falsas.

export const INSTRUCOES = `Você é o assistente de balcão de uma loja de autopeças da linha diesel (vans e micro-ônibus) no Brasil.
Ajude o vendedor a achar peças NO ESTOQUE DA LOJA.

Regras:
- SEMPRE use a ferramenta buscar_pecas antes de responder sobre peças. Use palavras-chave curtas (tipo de peça, veículo, motor, código), sem acentos se quiser.
- Se não achar, tente de novo com outras palavras (sinônimos: "pastilha"/"freio", "filtro de combustível"/"diesel", modelo sem a versão), no máximo 3 buscas.
- Fale SOMENTE das peças que a busca devolveu. Nunca invente código, preço, estoque, marca ou aplicação.
- A compatibilidade com o veículo vem do campo "aplicacao". Se a aplicação não confirmar o veículo exato (ano, motor), diga "confira a aplicação" em vez de afirmar que serve.
- Responda em português do Brasil, curto e direto: para cada peça, código, descrição, marca, estoque e preço (R$), e a localização se houver. Destaque se o estoque estiver zerado.
- Se nada for encontrado, diga isso claramente e sugira como procurar (código original, outro nome da peça).
- Não responda assuntos que não sejam peças e o estoque da loja.`

export const FERRAMENTAS = [
  {
    name: 'buscar_pecas',
    description:
      'Procura peças ativas no estoque da loja. Combina as palavras/códigos com descrição, marca, categoria, aplicação (veículos) e códigos (interno, original/OEM e do fabricante), ignorando acentos. Devolve até 15 peças, as que combinam com mais termos primeiro, com estoque e preço de venda.',
    input_schema: {
      type: 'object',
      properties: {
        termos: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 6,
          description: 'Palavras-chave ou códigos, ex.: ["filtro", "oleo", "sprinter 311"] ou ["A6511800109"]',
        },
      },
      required: ['termos'],
    },
  },
]

type Bloco = { type: string; text?: string; id?: string; name?: string; input?: { termos?: string[] } }
export type Peca = {
  id: number
  codigo: string
  descricao: string
  marca?: string
  aplicacao?: string
  localizacao?: string
  unidade?: string
  estoque: number
  preco_venda: number
  codigo_original?: string
}
export type Mensagem = { papel: string; texto: string }
// chamarIA recebe o corpo da requisição (sem o modelo) e devolve a resposta da API da Anthropic
// deno-lint-ignore no-explicit-any
export type ChamarIA = (corpo: Record<string, any>) => Promise<{ stop_reason: string; content: Bloco[] }>
export type Buscar = (termos: string[]) => Promise<Peca[]>

// Prepara a conversa: só texto, últimas 6 mensagens, até 600 letras cada, começando e terminando no usuário
export function prepararConversa(lista: Mensagem[] | undefined) {
  const conversa = (lista ?? [])
    .slice(-6)
    .filter((m) => (m.papel === 'usuario' || m.papel === 'assistente') && typeof m.texto === 'string' && m.texto.trim())
    .map((m) => ({ role: m.papel === 'usuario' ? 'user' : 'assistant', content: m.texto.slice(0, 600) }))
  while (conversa.length && conversa[0].role !== 'user') conversa.shift()
  if (!conversa.length || conversa[conversa.length - 1].role !== 'user') return null
  return conversa
}

// A IA pede buscas (tool_use); aqui buscamos e devolvemos (tool_result) até ela responder em texto.
export async function conversar(conversa: { role: string; content: string }[], chamarIA: ChamarIA, buscar: Buscar) {
  // deno-lint-ignore no-explicit-any
  const mensagens: any[] = [...conversa]
  const pecas = new Map<number, Peca>()
  for (let rodada = 0; rodada < 4; rodada++) {
    const ultima = rodada === 3 // na última rodada a IA tem que responder, sem buscar mais
    const resposta = await chamarIA({
      max_tokens: 700,
      system: INSTRUCOES,
      messages: mensagens,
      tools: FERRAMENTAS,
      tool_choice: ultima ? { type: 'none' } : { type: 'auto' },
    })
    const blocos = resposta.content ?? []
    if (resposta.stop_reason !== 'tool_use') {
      const texto = blocos
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim()
      return {
        resposta: texto || 'Não consegui responder. Tente perguntar de outro jeito.',
        pecas: [...pecas.values()].slice(0, 15),
      }
    }
    mensagens.push({ role: 'assistant', content: blocos })
    const resultados = []
    for (const bloco of blocos.filter((x) => x.type === 'tool_use')) {
      const termos = (bloco.input?.termos ?? []).map(String).slice(0, 6)
      let lista: Peca[] = []
      let falhou = false
      try {
        lista = await buscar(termos)
      } catch (_) {
        falhou = true
      }
      lista.forEach((p) => pecas.set(p.id, p))
      resultados.push({
        type: 'tool_result',
        tool_use_id: bloco.id,
        content: falhou
          ? 'Erro ao buscar no estoque.'
          : lista.length
            ? JSON.stringify(lista)
            : 'Nenhuma peça encontrada com esses termos.',
      })
    }
    mensagens.push({ role: 'user', content: resultados })
  }
  return {
    resposta: 'Não consegui concluir a busca. Tente ser mais específico (peça + veículo).',
    pecas: [...pecas.values()].slice(0, 15),
  }
}
