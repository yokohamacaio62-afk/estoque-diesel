/*
 * ProdutoExtras.jsx
 * =================
 * Seções extras da peça (aparecem ao EDITAR): foto, peças equivalentes e fornecedores.
 * - Equivalentes: peças com o mesmo "grupo_equivalencia" substituem umas às outras.
 *   Ligar duas peças junta os grupos; remover tira a peça do grupo.
 * - Fornecedores: tabela produto_fornecedores (código e custo da peça em cada fornecedor,
 *   e qual é o preferencial — usado no “Gerar pedidos do estoque baixo”).
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'
import BuscaPeca from './BuscaPeca.jsx'
import FotoPeca from './FotoPeca.jsx'
import { moeda, qtd, lerNumero } from '../lib/formatos.js'

const novoGrupo = () =>
  crypto.randomUUID?.() ||
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (caractere) => {
    const aleatorio = (Math.random() * 16) | 0
    return (caractere === 'x' ? aleatorio : (aleatorio & 0x3) | 0x8).toString(16)
  })

export const equivalentesDe = (produto, produtos) =>
  produto?.grupo_equivalencia
    ? produtos.filter((p) => p.id !== produto.id && p.grupo_equivalencia === produto.grupo_equivalencia)
    : []

// Seções extras da peça: foto, peças equivalentes e fornecedores.
export default function ProdutoExtras({ produto, produtos, admin, toasts, recarregar }) {
  return (
    <div className="produto-extras">
      <div className="extra-foto">
        <h3 className="titulo-secao">Foto</h3>
        <FotoPeca produto={produto} editavel={admin} toasts={toasts} aoMudar={recarregar} />
      </div>
      <div className="extra-col">
        <Equivalentes produto={produto} produtos={produtos} admin={admin} toasts={toasts} recarregar={recarregar} />
        <FornecedoresDaPeca produto={produto} admin={admin} toasts={toasts} />
      </div>
    </div>
  )
}

function Equivalentes({ produto, produtos, admin, toasts, recarregar }) {
  const lista = equivalentesDe(produto, produtos)

  async function ligar(outro) {
    if (outro.id === produto.id) return
    const grupo = produto.grupo_equivalencia || outro.grupo_equivalencia || novoGrupo()
    try {
      // se as duas peças já tinham grupos diferentes, junta tudo num grupo só
      for (const grupoAntigo of [produto.grupo_equivalencia, outro.grupo_equivalencia]) {
        if (grupoAntigo && grupoAntigo !== grupo) {
          const respostaGrupo = await supabase
            .from('produtos')
            .update({ grupo_equivalencia: grupo })
            .eq('grupo_equivalencia', grupoAntigo)
          if (respostaGrupo.error) throw respostaGrupo.error
        }
      }
      const resposta = await supabase
        .from('produtos')
        .update({ grupo_equivalencia: grupo })
        .in('id', [produto.id, outro.id])
      if (resposta.error) throw resposta.error
      toasts.ok(`${outro.codigo} agora é equivalente a ${produto.codigo}.`)
      recarregar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }

  async function desligar(outro) {
    const resposta = await supabase.from('produtos').update({ grupo_equivalencia: null }).eq('id', outro.id)
    if (resposta.error) return toasts.erro(mensagemErro(resposta.error))
    if (lista.length === 1) await supabase.from('produtos').update({ grupo_equivalencia: null }).eq('id', produto.id)
    toasts.ok('Equivalência removida.')
    recarregar()
  }

  return (
    <div>
      <h3 className="titulo-secao">Peças equivalentes</h3>
      <p className="dica">
        Peças que substituem esta (original × paralela, outras marcas). No balcão, quando uma estiver em falta, o
        sistema avisa da outra.
      </p>
      {lista.length > 0 && (
        <ul className="lista">
          {lista.map((item) => (
            <li key={item.id}>
              <div>
                <span className="codigo">{item.codigo}</span> {item.descricao}
                <small className="sub">{[item.marca, item.codigo_fabricante].filter(Boolean).join(' · ')}</small>
              </div>
              <span className={'saldo' + (Number(item.estoque) <= 0 ? ' zerado' : '')}>{qtd(item.estoque)}</span>
              {admin && (
                <button type="button" className="btn mini perigo" onClick={() => desligar(item)}>
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <BuscaPeca
          produtos={produtos}
          aoEscolher={ligar}
          mostrarPreco={false}
          filtro={(p) =>
            p.id !== produto.id && !(produto.grupo_equivalencia && p.grupo_equivalencia === produto.grupo_equivalencia)
          }
          placeholder="Adicionar peça equivalente…"
        />
      )}
    </div>
  )
}

function FornecedoresDaPeca({ produto, admin, toasts }) {
  const [vinculos, setVinculos] = useState(null)
  const [fornecedores, setFornecedores] = useState([])
  const [novo, setNovo] = useState({ fornecedor_id: '', codigo_fornecedor: '', custo: '', preferencial: false })

  const carregar = useCallback(async () => {
    const [vinculosResp, fornecedoresResp] = await Promise.all([
      supabase.from('produto_fornecedores').select('*, fornecedores(nome)').eq('produto_id', produto.id),
      supabase.from('fornecedores').select('id, nome').eq('ativo', true).order('nome'),
    ])
    if (vinculosResp.error) toasts.erro(mensagemErro(vinculosResp.error))
    setVinculos(vinculosResp.data || [])
    setFornecedores(fornecedoresResp.data || [])
  }, [produto.id, toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  async function adicionar() {
    if (!novo.fornecedor_id) return toasts.erro('Escolha o fornecedor.')
    const custo = novo.custo.trim() ? lerNumero(novo.custo) : null
    if (custo !== null && !(custo >= 0)) return toasts.erro('Custo inválido.')
    if (novo.preferencial)
      await supabase.from('produto_fornecedores').update({ preferencial: false }).eq('produto_id', produto.id)
    const { error } = await supabase.from('produto_fornecedores').upsert({
      produto_id: produto.id,
      fornecedor_id: Number(novo.fornecedor_id),
      codigo_fornecedor: novo.codigo_fornecedor.trim() || null,
      custo,
      preferencial: novo.preferencial,
    })
    if (error) return toasts.erro(mensagemErro(error))
    setNovo({ fornecedor_id: '', codigo_fornecedor: '', custo: '', preferencial: false })
    carregar()
  }
  async function remover(vinculo) {
    const { error } = await supabase
      .from('produto_fornecedores')
      .delete()
      .eq('produto_id', produto.id)
      .eq('fornecedor_id', vinculo.fornecedor_id)
    if (error) return toasts.erro(mensagemErro(error))
    carregar()
  }
  async function tornarPreferencial(vinculo) {
    await supabase.from('produto_fornecedores').update({ preferencial: false }).eq('produto_id', produto.id)
    const { error } = await supabase
      .from('produto_fornecedores')
      .update({ preferencial: true })
      .eq('produto_id', produto.id)
      .eq('fornecedor_id', vinculo.fornecedor_id)
    if (error) return toasts.erro(mensagemErro(error))
    carregar()
  }

  const usados = new Set((vinculos || []).map((v) => v.fornecedor_id))

  return (
    <div>
      <h3 className="titulo-secao">Fornecedores</h3>
      {!vinculos ? (
        <p className="dica">Carregando…</p>
      ) : vinculos.length === 0 ? (
        <p className="dica">Nenhum fornecedor ligado a esta peça.</p>
      ) : (
        <ul className="lista">
          {vinculos.map((vinculo) => (
            <li key={vinculo.fornecedor_id}>
              <div>
                <strong>{vinculo.fornecedores?.nome}</strong>{' '}
                {vinculo.preferencial && <span className="tag entrada">preferencial</span>}
                <small className="sub">
                  {[
                    vinculo.codigo_fornecedor && 'cód. ' + vinculo.codigo_fornecedor,
                    vinculo.custo != null && moeda(vinculo.custo),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              {admin && !vinculo.preferencial && (
                <button type="button" className="btn mini" onClick={() => tornarPreferencial(vinculo)}>
                  Preferencial
                </button>
              )}
              {admin && (
                <button type="button" className="btn mini perigo" onClick={() => remover(vinculo)}>
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {admin &&
        (fornecedores.length === 0 ? (
          <p className="dica">
            Cadastre fornecedores no menu <b>Fornecedores</b>.
          </p>
        ) : (
          <div className="linha-form quatro add-forn">
            <select value={novo.fornecedor_id} onChange={(e) => setNovo({ ...novo, fornecedor_id: e.target.value })}>
              <option value="">Fornecedor…</option>
              {fornecedores
                .filter((f) => !usados.has(f.id))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
            </select>
            <input
              placeholder="Cód. no fornecedor"
              value={novo.codigo_fornecedor}
              onChange={(e) => setNovo({ ...novo, codigo_fornecedor: e.target.value })}
            />
            <input
              placeholder="Custo"
              inputMode="decimal"
              value={novo.custo}
              onChange={(e) => setNovo({ ...novo, custo: e.target.value })}
            />
            <button type="button" className="btn" onClick={adicionar}>
              Ligar
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={novo.preferencial}
                onChange={(e) => setNovo({ ...novo, preferencial: e.target.checked })}
              />{' '}
              Preferencial
            </label>
          </div>
        ))}
    </div>
  )
}
