/*
 * PosicaoContas.jsx
 * =================
 * Três cartões (só administrador): CONTAS A RECEBER, CONTAS A PAGAR e a DIFERENÇA entre elas.
 * Aparece no Painel e no Financeiro. Os números vêm de lib/contas.js (carregarPosicao).
 * - "A receber" abre a tela Contas a receber.
 * - "A pagar" abre a lista do que falta pagar (despesas + pedidos de compra), com o botão "Paguei".
 */
import { useCallback, useEffect, useState } from 'react'
import { mensagemErro } from '../lib/supabase.js'
import Modal from './Modal.jsx'
import { carregarPosicao } from '../lib/contas.js'
import { pagarDespesaHoje } from '../lib/despesas.js'
import { moeda, plural, dataCurta } from '../lib/util.js'

export default function PosicaoContas({ toasts, irPara, versao }) {
  const [p, setP] = useState(null)
  const [vendoPagar, setVendoPagar] = useState(false)

  const carregar = useCallback(async () => {
    try { setP(await carregarPosicao()) } catch (e) { toasts.erro(mensagemErro(e)); setP(false) }
  }, [toasts])
  useEffect(() => { carregar() }, [carregar, versao])

  if (!p) return null
  const sobra = p.diferenca >= 0

  return (
    <>
      <div className="cards posicao-contas">
        <button className="card clicavel cartao-receber" onClick={() => irPara('receber')}>
          <small>Contas a receber</small>
          <strong>{moeda(p.totalReceber)}</strong>
          <span>{plural(p.receber.length, 'conta em aberto', 'contas em aberto')}
            {p.receberVencido > 0 && <> · <b className="txt-erro">{moeda(p.receberVencido)} vencido</b></>}</span>
        </button>
        <button className="card clicavel cartao-pagar" onClick={() => setVendoPagar(true)}>
          <small>Contas a pagar</small>
          <strong>{moeda(p.totalPagar)}</strong>
          <span>despesas {moeda(p.totalDespesas)} · fornecedores {moeda(p.totalPedidos)}
            {p.pagarVencido > 0 && <> · <b className="txt-erro">{moeda(p.pagarVencido)} atrasado</b></>}</span>
        </button>
        <div className={'card ' + (sobra ? 'alerta-ok' : 'alerta-ruim')}>
          <small>Diferença (receber − pagar)</small>
          <strong>{sobra ? '' : '− '}{moeda(Math.abs(p.diferenca))}</strong>
          <span>{sobra ? 'o que vai entrar cobre o que falta pagar' : 'falta dinheiro: o que vai entrar não cobre as contas'}</span>
        </div>
      </div>
      {vendoPagar && <ContasPagar p={p} toasts={toasts} irPara={irPara} aoFechar={() => setVendoPagar(false)} aoMudar={carregar} />}
    </>
  )
}

function ContasPagar({ p, toasts, irPara, aoFechar, aoMudar }) {
  // "Paguei": hoje, saindo do banco padrão (para escolher banco, data ou juros: Financeiro › Pagar…)
  async function pagar(d) {
    try {
      const banco = await pagarDespesaHoje(d)
      toasts.ok(`${d.descricao}: paga hoje${banco ? ` · saiu do ${banco}` : ''}.`)
      aoMudar()
    } catch (e) { toasts.erro(mensagemErro(e)) }
  }

  return (
    <Modal titulo={`Contas a pagar — ${moeda(p.totalPagar)}`} aoFechar={aoFechar} largo>
      <h3>Despesas da loja ({moeda(p.totalDespesas)})</h3>
      {p.despesas.length === 0 ? <p className="dica">Nenhuma despesa em aberto. 👍</p> : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Vencimento</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th></th></tr></thead>
            <tbody>
              {p.despesas.map((d) => (
                <tr key={d.id}>
                  <td data-r="Vencimento" className={d.vencida ? 'txt-erro' : ''}>{dataCurta(d.data)}{d.vencida && <small className="sub">atrasada</small>}</td>
                  <td data-r="Descrição">{d.descricao}</td>
                  <td data-r="Categoria" className="txt-sub">{d.categoria}</td>
                  <td data-r="Valor" className="num"><b>{moeda(d.valor)}</b></td>
                  <td className="acoes"><button className="btn mini" onClick={() => pagar(d)}>Paguei</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="mt">Fornecedores — pedidos de compra ({moeda(p.totalPedidos)})</h3>
      {p.pedidos.length === 0 ? <p className="dica">Nenhum pedido a pagar. 👍</p> : (
        <>
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead><tr><th>Pedido</th><th>Fornecedor</th><th>Situação</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {p.pedidos.map((x) => (
                  <tr key={x.id}>
                    <td data-r="Pedido" className="mono">#{x.id}</td>
                    <td data-r="Fornecedor">{x.fornecedores?.nome || '—'}</td>
                    <td data-r="Situação">{x.status === 'recebido' ? `recebido ${dataCurta(x.recebido_em)}` : 'enviado, ainda não chegou'}
                      {x.proximoVencimento && <small className={'sub' + (x.atrasado > 0 ? ' txt-erro' : '')}>próximo boleto {dataCurta(x.proximoVencimento)}{x.atrasado > 0 ? ' · atrasado' : ''}</small>}</td>
                    <td data-r="Valor" className="num"><b>{moeda(x.valor)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="dica">Para pagar, abra o pedido em <b>Pedidos de compra</b> e use <b>Pagar pedido</b> (ou <b>Pagar</b> no boleto, se lançou os boletos da nota).
            Pedido antigo que já foi pago antes do sistema? Pague com uma data <b>anterior ao saldo inicial</b> do banco — assim sai da lista sem mexer no saldo.</p>
          <button className="btn" onClick={() => { aoFechar(); irPara('pedidos') }}>Ir para Pedidos de compra →</button>
        </>
      )}
    </Modal>
  )
}
