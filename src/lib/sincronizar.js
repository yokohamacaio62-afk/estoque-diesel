/*
 * sincronizar.js
 * ==============
 * Como cada item da FILA do modo offline é enviado ao Supabase quando a internet volta
 * (a fila em si está em lib/offline.js).
 * - cliente:   cadastra o cliente (e o veículo, se tiver) → devolve o número real.
 * - venda:     chama registrar_venda com o id_offline e a hora em que a venda foi feita;
 *              se veio de um orçamento, marca o orçamento como "virou venda".
 * - orcamento: grava o orçamento e os itens.
 * O id_offline faz o banco reconhecer um reenvio e não duplicar (migração supabase/migrations/20261114000000_v14_modo_offline.sql).
 */
import { supabase } from './supabase.js'
import { registrarExecutores, guardarIdReal } from './offline.js'

// insere com id_offline; se já tinha sido inserido antes (reenvio), devolve o id existente
async function inserirSemDuplicar(tabela, dados) {
  const inserido = await supabase.from(tabela).insert(dados).select('id').single()
  if (!inserido.error) return inserido.data.id
  if (inserido.error.code === '23505' && /id_offline/.test(inserido.error.message || '')) {
    const resposta = await supabase.from(tabela).select('id').eq('id_offline', dados.id_offline).single()
    if (resposta.error) throw resposta.error
    return resposta.data.id
  }
  throw inserido.error
}

registrarExecutores({
  async cliente(dados) {
    const id = await inserirSemDuplicar('clientes', {
      ...dados.dados,
      id_offline: dados.id_offline,
      criado_em: dados.feito_em,
    })
    if (dados.veiculo) {
      const vid = await inserirSemDuplicar('veiculos', {
        ...dados.veiculo.dados,
        cliente_id: id,
        id_offline: dados.veiculo.id_offline,
      })
      await guardarIdReal(dados.veiculo.id_local, vid)
    }
    return id
  },

  async venda(dados, resolver) {
    const { data: id, error } = await supabase.rpc('registrar_venda', {
      ...dados.args,
      p_cliente_id: await resolver(dados.args.p_cliente_id),
      p_veiculo_id: await resolver(dados.args.p_veiculo_id),
      p_id_offline: dados.id_offline,
      p_feito_em: dados.feito_em,
    })
    if (error) throw error
    if (dados.cotacao_id) {
      try {
        const cotacaoId = await resolver(dados.cotacao_id)
        await supabase
          .from('cotacoes')
          .update({ status: 'vendida', venda_id: id, fechada_em: dados.feito_em, motivo_perda: null })
          .eq('id', cotacaoId)
      } catch (_) {
        /* a venda já foi; o orçamento pode ser marcado à mão */
      }
    }
    return id
  },

  async orcamento(dados, resolver) {
    const id = await inserirSemDuplicar('cotacoes', {
      ...dados.dados,
      cliente_id: await resolver(dados.dados.cliente_id),
      veiculo_id: await resolver(dados.dados.veiculo_id),
      id_offline: dados.id_offline,
      criado_em: dados.feito_em,
    })
    const apagados = await supabase.from('cotacao_itens').delete().eq('cotacao_id', id)
    if (apagados.error) throw apagados.error
    const inseridos = await supabase.from('cotacao_itens').insert(dados.itens.map((i) => ({ ...i, cotacao_id: id })))
    if (inseridos.error) throw inseridos.error
    return id
  },
})
