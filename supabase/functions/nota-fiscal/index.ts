// =====================================================================
//  Edge Function: nota-fiscal (V31)
//  Emite, atualiza e cancela a NF-e (nota A4, modelo 55) de uma venda pela Focus NFe.
//
//  Ações (POST, corpo em JSON):
//   - { acao: 'emitir', venda_id, modelo }          monta a nota e manda para a Focus
//   - { acao: 'consultar', nota_id }                pergunta de novo à Focus (nota "processando",
//                                                   ou arquivo que não baixou)
//   - { acao: 'cancelar', nota_id, justificativa }  cancela na SEFAZ (15 a 255 letras)
//
//  Regras:
//   - só quem é administrador ou está marcado como Caixa (tela Equipe);
//   - a VENDA É LIDA AQUI DO BANCO e a nota é montada com as MESMAS regras da pré-nota
//     (src/lib/notaFiscal.js): o site só diz qual venda, não manda preço nem imposto;
//   - o ambiente (homologação = teste / produção) vem de "Dados fiscais da loja";
//   - no máximo uma nota em andamento ou autorizada por venda (o banco garante);
//   - nota recusada pela SEFAZ: corrige o cadastro e clica em Emitir de novo (mesma referência
//     na Focus, para ela reaproveitar o número).
//
//  Publicar (Supabase CLI; ele junta ../_shared, este pasta e src/lib/notaFiscal.js):
//    npx supabase functions deploy nota-fiscal --no-verify-jwt --use-api --remote=ID_DO_PROJETO
//  Segredos (painel do Supabase → Edge Functions → Secrets):
//    FOCUS_TOKEN_HOMOLOGACAO  (e, só no dia de ir para produção, FOCUS_TOKEN_PRODUCAO)
// =====================================================================
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import { clienteAdmin, conferirLimite, conferirUsuario, responder, servir } from '../_shared/servidor.ts'
import { CAMPOS_VENDA_NOTA, montarNota, podeEmitirNota, problemaNaJustificativa } from '../../../src/lib/notaFiscal.js'
import { lerRespostaCancelamento, lerRespostaFocus, notaParaFocus } from './paraFocus.js'
import { conectarFocus, FocusSemResposta, type Ambiente, type Focus } from './focus.ts'
import { guardarArquivo } from './arquivos.ts'

type Linha = Record<string, any>

const espera = (ms: number) => new Promise((fim) => setTimeout(fim, ms))
const agora = () => new Date().toISOString()
const NOME_AMBIENTE = { homologacao: 'homologação', producao: 'produção' }
const OCUPADA = 'Já tem uma nota desta venda sendo emitida. Espere alguns segundos e clique em "Atualizar".'

servir(async (req) => {
  const admin = clienteAdmin()

  // 1) Quem está chamando? Logado, ativo, e administrador ou Caixa.
  const usuario = await conferirUsuario(req, admin)
  if (usuario instanceof Response) return usuario
  const { data: perfil } = await admin.from('perfis').select('papel, ativo, caixa').eq('id', usuario.id).maybeSingle()
  if (!podeEmitirNota(perfil))
    return responder(403, {
      erro: 'Só quem é Caixa ou administrador emite e cancela nota. Peça ao administrador (tela Equipe).',
    })

  let corpo: Record<string, unknown>
  try {
    corpo = await req.json()
  } catch (_) {
    return responder(400, { erro: 'Dados inválidos.' })
  }

  if (corpo.acao === 'emitir') {
    // limite por pessoa: se uma senha vazar, não dá para disparar centenas de notas
    const limite = await conferirLimite(admin, usuario.id, 'nota-fiscal', { porHora: 60, porDia: 400 })
    if (limite) return limite
    return await emitir(admin, usuario.id, corpo)
  }
  if (corpo.acao === 'consultar') return await consultar(admin, corpo)
  if (corpo.acao === 'cancelar') return await cancelar(admin, usuario.id, corpo)
  return responder(400, { erro: 'Ação desconhecida.' })
})

// ---------------------------------------------------------------------
//  EMITIR
// ---------------------------------------------------------------------
async function emitir(admin: SupabaseClient, usuarioId: string, corpo: Record<string, unknown>) {
  const vendaId = Number(corpo.venda_id)
  if (!Number.isInteger(vendaId) || vendaId <= 0) return responder(400, { erro: 'Venda inválida.' })
  const modelo = corpo.modelo === 'auto' || corpo.modelo === '65' ? String(corpo.modelo) : '55'

  const [vendaLida, empresaLida] = await Promise.all([
    admin.from('vendas').select(CAMPOS_VENDA_NOTA).eq('id', vendaId).maybeSingle(),
    admin.from('empresa_fiscal').select('*').eq('id', 1).maybeSingle(),
  ])
  if (vendaLida.error || empresaLida.error) {
    console.error('ler venda', vendaLida.error?.message, empresaLida.error?.message)
    return responder(500, { erro: 'Erro ao ler a venda. Tente de novo.' })
  }
  if (!vendaLida.data) return responder(404, { erro: 'Venda não encontrada.' })

  const { nota, pendencias } = montarNota(vendaLida.data, empresaLida.data, { modelo })
  if (nota.modelo !== 55)
    return responder(400, { erro: 'A NFC-e (cupom do balcão) ainda não está ligada. Escolha NF-e.' })
  if (pendencias.length)
    return responder(400, { erro: `Falta resolver antes de emitir: ${pendencias.join(' ')}`, pendencias })

  const ambiente = nota.ambiente as Ambiente
  const focus = conectarFocus(ambiente)
  if (!focus)
    return responder(500, {
      erro: `Falta cadastrar o token da Focus de ${NOME_AMBIENTE[ambiente]} nos segredos do Supabase.`,
    })

  const { data: notasDaVenda, error: erroNotas } = await admin
    .from('notas_fiscais')
    .select('*')
    .eq('venda_id', vendaId)
    .order('criado_em', { ascending: false })
  if (erroNotas) {
    console.error('notas da venda', erroNotas.message)
    return responder(500, { erro: 'Erro ao ler as notas da venda. Tente de novo.' })
  }
  const autorizada = notasDaVenda.find((n) => n.situacao === 'autorizada')
  if (autorizada) return responder(400, { erro: `Esta venda já tem a NF-e nº ${autorizada.numero} autorizada.` })
  const emAndamento = notasDaVenda.find((n) => n.situacao === 'processando')
  if (emAndamento) return responder(200, { nota: await atualizarPelaFocus(admin, focus, emAndamento) })

  const dadosDaLinha = {
    situacao: 'processando',
    motivo: null,
    status_sefaz: null,
    valor_total: nota.totais.total,
    destinatario: [nota.destinatario?.nome, nota.destinatario?.cnpj || nota.destinatario?.cpf]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 500),
    usuario_id: usuarioId,
    atualizada_em: agora(),
  }
  const corpoFocus = notaParaFocus(nota)

  // nota recusada antes: tenta de novo com a MESMA referência (a Focus reaproveita o número)
  const recusada = notasDaVenda.find(
    (n) => ['rejeitada', 'erro'].includes(n.situacao) && n.modelo === 55 && n.ambiente === ambiente,
  )
  let linha: Linha
  if (recusada) {
    const { data, error } = await admin
      .from('notas_fiscais')
      .update({ ...dadosDaLinha, tentativas: Number(recusada.tentativas || 1) + 1 })
      .eq('id', recusada.id)
      .eq('situacao', recusada.situacao)
      .select()
      .maybeSingle()
    if (error?.code === '23505') return responder(409, { erro: OCUPADA })
    if (error) throw error
    if (!data) return responder(409, { erro: OCUPADA }) // outra pessoa mexeu nesta nota ao mesmo tempo
    linha = data
  } else {
    const nova = await novaLinha(admin, vendaId, nota.serie, ambiente, dadosDaLinha)
    if (nova instanceof Response) return nova
    linha = nova
  }

  let resposta
  try {
    resposta = await focus.emitir(linha.referencia, corpoFocus)
  } catch (erro) {
    if (erro instanceof FocusSemResposta)
      return responder(200, {
        nota: linha,
        aviso: 'A Focus demorou para responder. Clique em "Atualizar" daqui a pouco para ver se a nota saiu.',
      })
    throw erro
  }
  let resultado = lerRespostaFocus(resposta.json, resposta.status)

  // a Focus não aceitou reenviar com a mesma referência: começa uma nova
  if (recusada && resultado.situacao === 'erro' && /refer[eê]ncia/i.test(resultado.motivo ?? '')) {
    await admin.from('notas_fiscais').update({ situacao: 'erro', motivo: resultado.motivo }).eq('id', linha.id)
    const nova = await novaLinha(admin, vendaId, nota.serie, ambiente, dadosDaLinha)
    if (nova instanceof Response) return nova
    linha = nova
    resposta = await focus.emitir(linha.referencia, corpoFocus)
    resultado = lerRespostaFocus(resposta.json, resposta.status)
  }

  // a NF-e costuma ficar alguns segundos "processando": pergunta de novo algumas vezes
  for (let vez = 0; vez < 5 && resultado.situacao === 'processando'; vez++) {
    await espera(1500)
    try {
      const consulta = await focus.consultar(linha.referencia)
      if (consulta.status !== 404) resultado = lerRespostaFocus(consulta.json, consulta.status)
    } catch (_) {
      break
    }
  }
  return responder(200, { nota: await aplicar(admin, focus, linha, resultado) })
}

/** Cria a linha da nota ("processando") com uma referência nova para a Focus. */
async function novaLinha(
  admin: SupabaseClient,
  vendaId: number,
  serie: number,
  ambiente: Ambiente,
  dados: Record<string, unknown>,
): Promise<Linha | Response> {
  const { data, error } = await admin
    .from('notas_fiscais')
    .insert({
      ...dados,
      venda_id: vendaId,
      modelo: 55,
      serie,
      ambiente,
      referencia: `venda-${vendaId}-${crypto.randomUUID().slice(0, 8)}`,
    })
    .select()
    .single()
  if (error?.code === '23505') return responder(409, { erro: OCUPADA })
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------
//  CONSULTAR (atualizar)
// ---------------------------------------------------------------------
async function consultar(admin: SupabaseClient, corpo: Record<string, unknown>) {
  const linha = await lerNota(admin, corpo.nota_id)
  if (!linha) return responder(404, { erro: 'Nota não encontrada.' })
  const focus = conectarFocus(linha.ambiente)
  if (!focus)
    return responder(500, {
      erro: `Falta cadastrar o token da Focus de ${NOME_AMBIENTE[linha.ambiente as Ambiente]} nos segredos do Supabase.`,
    })
  try {
    return responder(200, { nota: await atualizarPelaFocus(admin, focus, linha) })
  } catch (erro) {
    if (erro instanceof FocusSemResposta) return responder(502, { erro: 'A Focus não respondeu. Tente de novo.' })
    throw erro
  }
}

/** Pergunta à Focus como está a nota e grava. */
async function atualizarPelaFocus(admin: SupabaseClient, focus: Focus, linha: Linha): Promise<Linha> {
  const resposta = await focus.consultar(linha.referencia)
  if (resposta.status === 404) {
    if (linha.situacao !== 'processando') return linha
    return await aplicar(admin, focus, linha, {
      situacao: 'erro',
      status_sefaz: null,
      motivo: 'A nota não chegou na Focus. Clique em "Emitir" de novo.',
    })
  }
  return await aplicar(admin, focus, linha, lerRespostaFocus(resposta.json, resposta.status))
}

// ---------------------------------------------------------------------
//  CANCELAR
// ---------------------------------------------------------------------
async function cancelar(admin: SupabaseClient, usuarioId: string, corpo: Record<string, unknown>) {
  const justificativa = String(corpo.justificativa ?? '').trim()
  const problema = problemaNaJustificativa(justificativa)
  if (problema) return responder(400, { erro: problema })

  const linha = await lerNota(admin, corpo.nota_id)
  if (!linha) return responder(404, { erro: 'Nota não encontrada.' })
  if (linha.situacao !== 'autorizada') return responder(400, { erro: 'Só nota autorizada pode ser cancelada.' })
  const focus = conectarFocus(linha.ambiente)
  if (!focus)
    return responder(500, {
      erro: `Falta cadastrar o token da Focus de ${NOME_AMBIENTE[linha.ambiente as Ambiente]} nos segredos do Supabase.`,
    })

  let resposta
  try {
    resposta = await focus.cancelar(linha.referencia, justificativa)
  } catch (erro) {
    if (erro instanceof FocusSemResposta)
      return responder(502, { erro: 'A Focus não respondeu. Clique em "Atualizar" para ver se cancelou.' })
    throw erro
  }
  const r = lerRespostaCancelamento(resposta.json, resposta.status)
  if (!r.cancelada) return responder(400, { erro: r.motivo })

  const xml = await guardarArquivo(admin, focus, r.caminho_xml_cancelamento, linha as any, 'cancelamento')
  const { data, error } = await admin
    .from('notas_fiscais')
    .update({
      situacao: 'cancelada',
      status_sefaz: r.status_sefaz,
      cancelada_em: agora(),
      cancelada_por: usuarioId,
      motivo_cancelamento: justificativa,
      ...(xml ? { xml_cancelamento_path: xml } : {}),
      atualizada_em: agora(),
    })
    .eq('id', linha.id)
    .select()
    .single()
  if (error) throw error
  return responder(200, { nota: data })
}

// ---------------------------------------------------------------------
//  Partes comuns
// ---------------------------------------------------------------------
async function lerNota(admin: SupabaseClient, id: unknown): Promise<Linha | null> {
  const notaId = Number(id)
  if (!Number.isInteger(notaId) || notaId <= 0) return null
  const { data, error } = await admin.from('notas_fiscais').select('*').eq('id', notaId).maybeSingle()
  if (error) throw error
  return data
}

/** Grava na linha da nota o que a Focus respondeu (e baixa o XML e o DANFE que faltarem). */
async function aplicar(admin: SupabaseClient, focus: Focus, linha: Linha, r: Record<string, any>): Promise<Linha> {
  const mudanca: Record<string, unknown> = {
    situacao: r.situacao,
    status_sefaz: r.status_sefaz ?? null,
    motivo: r.motivo ?? null,
    atualizada_em: agora(),
  }
  if (r.situacao === 'autorizada' || r.situacao === 'denegada' || r.situacao === 'cancelada') {
    for (const campo of ['numero', 'serie', 'chave', 'protocolo']) if (r[campo]) mudanca[campo] = r[campo]
  }
  if (r.situacao === 'autorizada' && !linha.autorizada_em) mudanca.autorizada_em = agora()
  if (r.situacao === 'cancelada') {
    if (!linha.cancelada_em) mudanca.cancelada_em = agora()
    // cancelada fora do sistema (painel da Focus): mantém o motivo que já estava
    delete mudanca.motivo
  }

  const chave = (mudanca.chave as string) || linha.chave
  const arquivo = { ambiente: linha.ambiente, chave, criado_em: linha.criado_em }
  if (chave && r.situacao !== 'rejeitada' && r.situacao !== 'erro') {
    if (!linha.xml_path && r.caminho_xml) {
      const caminho = await guardarArquivo(admin, focus, r.caminho_xml, arquivo, 'nfe')
      if (caminho) mudanca.xml_path = caminho
    }
    if (!linha.danfe_path && r.caminho_danfe) {
      const caminho = await guardarArquivo(admin, focus, r.caminho_danfe, arquivo, 'danfe')
      if (caminho) mudanca.danfe_path = caminho
    }
    if (!linha.xml_cancelamento_path && r.caminho_xml_cancelamento) {
      const caminho = await guardarArquivo(admin, focus, r.caminho_xml_cancelamento, arquivo, 'cancelamento')
      if (caminho) mudanca.xml_cancelamento_path = caminho
    }
  }

  const { data, error } = await admin.from('notas_fiscais').update(mudanca).eq('id', linha.id).select().single()
  if (error) throw error
  return data
}
