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
import Modal from './ui/Modal.jsx'
import { carregarPosicao } from '../lib/contas.js'
import { pagarDespesaHoje } from '../lib/despesas.js'
import { moeda, plural } from '../lib/formatos.js'
import { dataCurta } from '../lib/datas.js'

export default function PosicaoContas({ toasts, irPara, versao }) {
  const [posicao, setPosicao] = useState(null)
  const [vendoPagar, setVendoPagar] = useState(false)

  const carregar = useCallback(async () => {
    try {
      setPosicao(await carregarPosicao())
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setPosicao(false)
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar, versao])

  if (!posicao) return null
  const sobra = posicao.diferenca >= 0

  return (
    <>
      <div className="cards posicao-contas">
        <button className="card clicavel cartao-receber" onClick={() => irPara('receber')}>
          <small>Contas a receber</small>
          <strong>{moeda(posicao.totalReceber)}</strong>
          <span>
            {plural(posicao.receber.length, 'conta em aberto', 'contas em aberto')}
            {posicao.receberVencido > 0 && (
              <>
                {' '}
                · <b className="txt-erro">{moeda(posicao.receberVencido)} vencido</b>
              </>
            )}
          </span>
        </button>
        <button className="card clicavel cartao-pagar" onClick={() => setVendoPagar(true)}>
          <small>Contas a pagar</small>
          <strong>{moeda(posicao.totalPagar)}</strong>
          <span>
            despesas {moeda(posicao.totalDespesas)} · fornecedores {moeda(posicao.totalPedidos)}
            {posicao.pagarVencido > 0 && (
              <>
                {' '}
                · <b className="txt-erro">{moeda(posicao.pagarVencido)} atrasado</b>
              </>
            )}
          </span>
        </button>
        <div className={'card ' + (sobra ? 'alerta-ok' : 'alerta-ruim')}>
          <small>Diferença (receber − pagar)</small>
          <strong>
            {sobra ? '' : '− '}
            {moeda(Math.abs(posicao.diferenca))}
          </strong>
          <span>
            {sobra
              ? 'o que vai entrar cobre o que falta pagar'
              : 'falta dinheiro: o que vai entrar não cobre as contas'}
          </span>
        </div>
      </div>
      {vendoPagar && (
        <ContasPagar
          posicao={posicao}
          toasts={toasts}
          irPara={irPara}
          aoFechar={() => setVendoPagar(false)}
          aoMudar={carregar}
        />
      )}
    </>
  )
}

function ContasPagar({ posicao, toasts, irPara, aoFechar, aoMudar }) {
  // "Paguei": hoje, saindo do banco padrão (para escolher banco, data ou juros: Financeiro › Pagar…)
  async function pagar(despesa) {
    try {
      const banco = await pagarDespesaHoje(despesa)
      toasts.ok(`${despesa.descricao}: paga hoje${banco ? ` · saiu do ${banco}` : ''}.`)
      aoMudar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }

  return (
    <Modal titulo={`Contas a pagar — ${moeda(posicao.totalPagar)}`} aoFechar={aoFechar} largo>
      <h3>Despesas da loja ({moeda(posicao.totalDespesas)})</h3>
      {posicao.despesas.length === 0 ? (
        <p className="dica">Nenhuma despesa em aberto. 👍</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Vencimento</th>
                <th>Descrição</th>
                <th>Categoria</th>
                <th className="num">Valor</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {posicao.despesas.map((despesa) => (
                <tr key={despesa.id}>
                  <td data-r="Vencimento" className={despesa.vencida ? 'txt-erro' : ''}>
                    {dataCurta(despesa.data)}
                    {despesa.vencida && <small className="sub">atrasada</small>}
                  </td>
                  <td data-r="Descrição">{despesa.descricao}</td>
                  <td data-r="Categoria" className="txt-sub">
                    {despesa.categoria}
                  </td>
                  <td data-r="Valor" className="num">
                    <b>{moeda(despesa.valor)}</b>
                  </td>
                  <td className="acoes">
                    <button className="btn mini" onClick={() => pagar(despesa)}>
                      Paguei
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="mt">Fornecedores — pedidos de compra ({moeda(posicao.totalPedidos)})</h3>
      {posicao.pedidos.length === 0 ? (
        <p className="dica">Nenhum pedido a pagar. 👍</p>
      ) : (
        <>
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Fornecedor</th>
                  <th>Situação</th>
                  <th className="num">Valor</th>
                </tr>
              </thead>
              <tbody>
                {posicao.pedidos.map((pedido) => (
                  <tr key={pedido.id}>
                    <td data-r="Pedido" className="mono">
                      #{pedido.id}
                    </td>
                    <td data-r="Fornecedor">{pedido.fornecedores?.nome || '—'}</td>
                    <td data-r="Situação">
                      {pedido.status === 'recebido'
                        ? `recebido ${dataCurta(pedido.recebido_em)}`
                        : 'enviado, ainda não chegou'}
                      {pedido.proximoVencimento && (
                        <small className={'sub' + (pedido.atrasado > 0 ? ' txt-erro' : '')}>
                          próximo boleto {dataCurta(pedido.proximoVencimento)}
                          {pedido.atrasado > 0 ? ' · atrasado' : ''}
                        </small>
                      )}
                    </td>
                    <td data-r="Valor" className="num">
                      <b>{moeda(pedido.valor)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="dica">
            Para pagar, abra o pedido em <b>Pedidos de compra</b> e use <b>Pagar pedido</b> (ou <b>Pagar</b> no boleto,
            se lançou os boletos da nota). Pedido antigo que já foi pago antes do sistema? Pague com uma data{' '}
            <b>anterior ao saldo inicial</b> do banco — assim sai da lista sem mexer no saldo.
          </p>
          <button
            className="btn"
            onClick={() => {
              aoFechar()
              irPara('pedidos')
            }}
          >
            Ir para Pedidos de compra →
          </button>
        </>
      )}
    </Modal>
  )
}
