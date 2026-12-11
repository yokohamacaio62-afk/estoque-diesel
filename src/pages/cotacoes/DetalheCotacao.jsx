/*
 * DetalheCotacao.jsx
 * ==================
 * DETALHE DO ORÇAMENTO: imprimir, WhatsApp, editar, "Virou venda" (abre o Balcão) e
 * "Não virou venda" (MotivoPerda pede o motivo).
 */
import { useMemo, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { numeroProvisorio } from '../../lib/offline.js'
import { moeda, qtd, quando, plural, linkWhatsApp } from '../../lib/util.js'
import { MOTIVOS_PERDA, nomeCliente, Situacao, Margem, paraMostrar, textoCotacao, imprimirCotacao } from './comum.jsx'

export function DetalheCotacao({ cotacao: c, admin, produtos, toasts, aoFechar, aoEditar, aoVender, aoMudar }) {
  const [perdendo, setPerdendo] = useState(false)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const semCadastro = c.cotacao_itens.filter((i) => !i.produto_id)
  const faltaEstoque = c.cotacao_itens.filter((i) => i.produto_id && Number(porId[i.produto_id]?.estoque ?? 0) < Number(i.quantidade))
  const telefone = c.contato_telefone || c.clientes?.telefone

  async function mudar(dados, msg) {
    const { error } = await supabase.from('cotacoes').update(dados).eq('id', c.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(msg)
    aoMudar()
  }

  async function excluir() {
    if (!confirm(`Excluir o orçamento #${c.id}?`)) return
    const { error } = await supabase.from('cotacoes').delete().eq('id', c.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Orçamento excluído.'); aoFechar(); aoMudar()
  }

  return (
    <Modal titulo={c.offline ? `Orçamento ${numeroProvisorio(c.id)} (sem internet)` : `Orçamento #${c.id}`} aoFechar={aoFechar} largo>
      {c.offline && <p className="faixa-offline pequena">Feito sem internet: guardado neste computador e sobe quando a internet voltar. Até lá dá para imprimir, mandar por WhatsApp e vender.</p>}
      <div className="detalhe-cab">
        <div><small>Situação</small><b><Situacao c={c} /></b></div>
        <div><small>Cliente</small><b>{nomeCliente(c)}</b></div>
        {telefone && <div><small>Telefone</small><b>{telefone}</b></div>}
        {c.veiculos && <div><small>Veículo</small><b>{c.veiculos.placa} {[c.veiculos.marca, c.veiculos.modelo].filter(Boolean).join(' ')}</b></div>}
        <div><small>Criado</small><b>{quando(c.criado_em)}</b></div>
        <div><small>Atendente</small><b>{c.vendedor?.nome || '—'}</b></div>
      </div>
      {c.status === 'perdida' && <p className="caixa-erro">Não virou venda{c.motivo_perda ? `: ${c.motivo_perda}` : ''}{c.fechada_em ? ` — ${quando(c.fechada_em)}` : ''}</p>}
      {c.status === 'vendida' && <p className="caixa-ok">Virou a venda #{c.venda_id ?? '—'}{c.fechada_em ? ` em ${quando(c.fechada_em)}` : ''}</p>}

      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead><tr><th>Peça</th><th className="num">Qtd</th><th className="num">Preço</th>{admin && <th className="num">Margem</th>}<th className="num">Total</th><th className="num">Estoque hoje</th></tr></thead>
          <tbody>
            {c.cotacao_itens.map((i) => {
              const p = i.produto_id ? porId[i.produto_id] : null
              return (
                <tr key={i.id}>
                  <td>{i.codigo && <span className="codigo">{i.codigo}</span>} {i.descricao} {!i.produto_id && <span className="tag pedido-aberto">sem cadastro</span>}</td>
                  <td className="num">{qtd(i.quantidade)}</td>
                  <td className="num">{moeda(i.preco_unitario)}</td>
                  {admin && <td className="num"><Margem preco={Number(i.preco_unitario)} custo={p ? Number(p.custo || 0) : null} /></td>}
                  <td className="num">{moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td>
                  <td className="num">{p ? <span className={'saldo' + (Number(p.estoque) < Number(i.quantidade) ? ' zerado' : '')}>{qtd(p.estoque)}</span> : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="totais-venda">
        <span>Subtotal {moeda(c.subtotal)}</span>
        {Number(c.desconto) > 0 && <span>Desconto − {moeda(c.desconto)}</span>}
        <b>Total {moeda(c.total)}</b>
      </div>
      {c.observacao && <p className="dica">Obs.: {c.observacao}</p>}

      {c.status === 'aberta' && (semCadastro.length > 0 || faltaEstoque.length > 0) && (
        <p className="dica aviso-cotacao">
          {semCadastro.length > 0 && <>⚠ {plural(semCadastro.length, 'item sem cadastro', 'itens sem cadastro')}: cadastre a peça e dê entrada no estoque antes de vender. </>}
          {faltaEstoque.length > 0 && <>⚠ Sem estoque suficiente hoje: {faltaEstoque.map((i) => i.codigo || i.descricao).join(', ')}.</>}
        </p>
      )}

      <div className="acoes-form quebra">
        {admin && !c.offline && <button className="btn perigo" onClick={excluir}>Excluir</button>}
        <span className="espaco" />
        <button className="btn" onClick={() => imprimirCotacao(paraMostrar(c))}>Imprimir</button>
        {telefone && <a className="btn" href={linkWhatsApp(telefone, textoCotacao(paraMostrar(c)))} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>}
        {c.status === 'aberta' ? (
          <>
            {!c.offline && <button className="btn" onClick={aoEditar}>Editar</button>}
            {!c.offline && <button className="btn perigo" onClick={() => setPerdendo(true)}>Não virou venda</button>}
            <button className="btn primario entrada" onClick={() => {
              aoVender(c)
            }}>Virou venda →</button>
          </>
        ) : (
          <button className="btn" onClick={() => mudar({ status: 'aberta', motivo_perda: null, fechada_em: null, venda_id: null }, 'Orçamento reaberto.')}
            disabled={c.status === 'vendida' && !!c.venda_id}
            title={c.status === 'vendida' && c.venda_id ? 'Já gerou uma venda; para desfazer, cancele a venda.' : ''}>
            Reabrir
          </button>
        )}
      </div>
      {c.status === 'aberta' && (
        <p className="dica direita">“Virou venda” abre o Balcão com as peças deste orçamento — é só conferir e finalizar.</p>
      )}

      {perdendo && (
        <MotivoPerda aoFechar={() => setPerdendo(false)}
          aoConfirmar={(motivo) => { setPerdendo(false); mudar({ status: 'perdida', motivo_perda: motivo, fechada_em: new Date().toISOString() }, `Orçamento #${c.id} marcado como não vendido.`) }} />
      )}
    </Modal>
  )
}

function MotivoPerda({ aoFechar, aoConfirmar }) {
  const [motivo, setMotivo] = useState('')
  const [outro, setOutro] = useState('')
  const final = motivo === 'Outro' ? outro.trim() || 'Outro' : motivo
  return (
    <Modal titulo="Por que não virou venda?" aoFechar={aoFechar}>
      <div className="form">
        <div className="motivos-escolha">
          {MOTIVOS_PERDA.map((m) => (
            <button key={m} type="button" className={'forma' + (motivo === m ? ' ativa' : '')} onClick={() => setMotivo(m)}>{m}</button>
          ))}
        </div>
        {motivo === 'Outro' && <label>Qual?<input value={outro} onChange={(e) => setOutro(e.target.value)} autoFocus /></label>}
        <p className="dica">Saber o motivo ajuda a ver onde a loja está perdendo vendas (preço, falta de peça, prazo…).</p>
        <div className="acoes-form">
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={!motivo} onClick={() => aoConfirmar(final)}>Confirmar</button>
        </div>
      </div>
    </Modal>
  )
}
