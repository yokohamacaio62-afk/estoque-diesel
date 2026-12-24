/*
 * supabase.js
 * ===========
 * Conexão com o banco de dados (Supabase) e funções de apoio.
 *
 * - supabase: o "cliente" usado em todo o sistema para ler/gravar no banco.
 *   A URL e a chave vêm do arquivo .env (VITE_SUPABASE_URL e VITE_SUPABASE_KEY).
 * - buscarTudo(): a API devolve no máximo 1000 linhas por vez; esta função busca de
 *   1000 em 1000 até acabar. Use sempre que a lista puder passar de 1000 itens.
 * - mensagemErro(): traduz os erros mais comuns do banco para português.
 * - chamarFuncao(): chama as funções do servidor (Edge Functions: gerenciar-equipe,
 *   consulta-placa, assistente) e traduz os erros delas.
 * As CONSULTAS ao banco ficam em lib/api/ (um arquivo por assunto): telas e componentes não usam `supabase` direto.
 * - fetchMonitorado (lib/offline.js): percebe quando a internet cai e volta (modo offline).
 */
import { createClient } from '@supabase/supabase-js'
import { fetchMonitorado } from './offline.js'
import { registrarErro } from './monitoramento.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY

export const configurado = Boolean(url && key && !url.includes('SEU-PROJETO'))

export const supabase = configurado ? createClient(url, key, { global: { fetch: fetchMonitorado } }) : null

// Busca todas as linhas, de 1000 em 1000 (limite padrão da API).
export async function buscarTudo(montarConsulta) {
  const passo = 1000
  let de = 0
  const todas = []
  for (;;) {
    const { data, error } = await montarConsulta().range(de, de + passo - 1)
    if (error) throw error
    todas.push(...data)
    if (data.length < passo) break
    de += passo
  }
  return todas
}

// Cadastro repetido (código 23505): qual regra de "não pode repetir" foi quebrada.
const REPETIDOS = {
  produtos_codigo_key: 'Já existe uma peça com esse código.',
  veiculos_placa_unica: 'Já existe um veículo com essa placa.',
  contas_bancarias_nome_unico: 'Já existe um banco/caixa com esse nome.',
  contas_bancarias_um_padrao: 'Só pode haver um banco padrão.',
  despesa_categorias_nome_key: 'Já existe uma categoria com esse nome.',
  despesas_fixa_mes_unica: 'Essa despesa fixa já foi lançada neste mês.',
  pedido_parcelas_numero_unico: 'Já existe um boleto com esse número neste pedido.',
}

// Nome da coluna do banco → nome do campo na tela (ex.: observacoes → observações)
const ACENTOS = { numero: 'número', codigo: 'código', razao: 'razão' }
const nomeDoCampo = (coluna) =>
  coluna
    .split('_')
    .map((p) => ACENTOS[p] ?? p.replace(/coes$/, 'ções').replace(/cao$/, 'ção').replace(/ao$/, 'ão'))
    .join(' ')

// Erro do banco (PostgreSQL / API do Supabase) tem um código de 5 letras ou PGRST...
const ehErroDoBanco = (erro) => typeof erro?.code === 'string' && /^([0-9A-Z]{5}|PGRST\d+)$/.test(erro.code)

/**
 * Traduz o erro para uma frase em português para mostrar na tela.
 * - Mensagens das regras do sistema (as funções do banco dão "raise exception" em português) aparecem como estão.
 * - Erro técnico inesperado (nome de tabela, coluna, SQL...) NÃO aparece: a tela mostra uma frase simples
 *   e o detalhe vai para o Sentry (lib/monitoramento.js), onde só quem cuida do sistema vê.
 */
export function mensagemErro(erro) {
  if (!erro) return 'Erro desconhecido.'
  const mensagem = erro.message || String(erro)
  if (erro.code === '23505') {
    const regra = Object.keys(REPETIDOS).find((nome) => mensagem.includes(nome))
    return regra ? REPETIDOS[regra] : 'Já existe um cadastro com esses dados.'
  }
  if (erro.code === '23503')
    return /"produtos"/.test(mensagem)
      ? 'Esta peça tem movimentações registradas. Em vez de excluir, marque como inativa.'
      : 'Este cadastro está sendo usado em outros registros e não pode ser excluído.'
  const tamanho = /relation "([a-z_]+)" violates check constraint "\1_([a-z_]+)_tamanho"/.exec(mensagem)
  if (erro.code === '23514' && tamanho) return `O campo "${nomeDoCampo(tamanho[2])}" está grande demais.`
  if (erro.code === '42501' || /row-level security|permission denied/i.test(mensagem))
    return 'Você não tem permissão para fazer isso.'
  if (/Invalid login credentials/i.test(mensagem)) return 'E-mail ou senha incorretos.'
  if (/rate limit|too many requests/i.test(mensagem))
    return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
  if (/Failed to fetch|NetworkError|Load failed|sem internet|AbortError|aborted/i.test(mensagem))
    return 'Sem internet: isso só funciona com internet. Vendas, orçamentos e clientes novos funcionam offline.'
  if (/maximum allowed size|too large/i.test(mensagem)) return 'Arquivo grande demais.'
  if (/mime type|invalid_mime/i.test(mensagem)) return 'Tipo de arquivo não aceito.'
  if (ehErroDoBanco(erro) && erro.code !== 'P0001') {
    registrarErro(erro, { onde: 'mensagemErro', codigo: erro.code })
    return 'Não foi possível concluir. Tente de novo; se continuar, avise o administrador.'
  }
  return mensagem
}

// Chama uma função do servidor (Edge Function) e traduz os erros.
export async function chamarFuncao(nome, corpo) {
  const { data, error } = await supabase.functions.invoke(nome, { body: corpo })
  if (!error) return data
  let mensagem = error.message
  try {
    const detalhes = await error.context?.json?.()
    if (detalhes?.erro) mensagem = detalhes.erro
    else if (detalhes?.msg || detalhes?.message) mensagem = detalhes.msg || detalhes.message
  } catch (_) {
    /* mantém a mensagem original */
  }
  if (/Failed to send a request|Failed to fetch|not found|404/i.test(mensagem))
    mensagem = `A função "${nome}" não foi encontrada no Supabase. Confira se ela foi publicada (veja o LEIA-ME).`
  if (/Invalid JWT/i.test(mensagem))
    mensagem = `O Supabase recusou o login na função. Desligue "Verify JWT" nas configurações da função ${nome}.`
  throw new Error(mensagem)
}
