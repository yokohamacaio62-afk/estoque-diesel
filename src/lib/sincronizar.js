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
  const r = await supabase.from(tabela).insert(dados).select('id').single()
  if (!r.error) return r.data.id
  if (r.error.code === '23505' && /id_offline/.test(r.error.message || '')) {
    const x = await supabase.from(tabela).select('id').eq('id_offline', dados.id_offline).single()
    if (x.error) throw x.error
    return x.data.id
  }
  throw r.error
}

registrarExecutores({
  async cliente(d) {
    const id = await inserirSemDuplicar('clientes', { ...d.dados, id_offline: d.id_offline, criado_em: d.feito_em })
    if (d.veiculo) {
      const vid = await inserirSemDuplicar('veiculos', { ...d.veiculo.dados, cliente_id: id, id_offline: d.veiculo.id_offline })
      await guardarIdReal(d.veiculo.id_local, vid)
    }
    return id
  },

  async venda(d, resolver) {
    const { data: id, error } = await supabase.rpc('registrar_venda', {
      ...d.args,
      p_cliente_id: await resolver(d.args.p_cliente_id),
      p_veiculo_id: await resolver(d.args.p_veiculo_id),
      p_id_offline: d.id_offline,
      p_feito_em: d.feito_em,
    })
    if (error) throw error
    if (d.cotacao_id) {
      try {
        const cid = await resolver(d.cotacao_id)
        await supabase.from('cotacoes')
          .update({ status: 'vendida', venda_id: id, fechada_em: d.feito_em, motivo_perda: null }).eq('id', cid)
      } catch (_) { /* a venda já foi; o orçamento pode ser marcado à mão */ }
    }
    return id
  },

  async orcamento(d, resolver) {
    const id = await inserirSemDuplicar('cotacoes', {
      ...d.dados,
      cliente_id: await resolver(d.dados.cliente_id),
      veiculo_id: await resolver(d.dados.veiculo_id),
      id_offline: d.id_offline, criado_em: d.feito_em,
    })
    const del = await supabase.from('cotacao_itens').delete().eq('cotacao_id', id)
    if (del.error) throw del.error
    const ins = await supabase.from('cotacao_itens').insert(d.itens.map((i) => ({ ...i, cotacao_id: id })))
    if (ins.error) throw ins.error
    return id
  },
})
