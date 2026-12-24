/*
 * DetalheConta.jsx
 * ================
 * DETALHES de uma conta a receber: pagamentos já lançados, desfazer um pagamento (admin)
 * e mudar o vencimento (admin).
 */
import { useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import OpcoesBancos from '../../components/OpcoesBancos.jsx'
import { LOJA } from '../../lib/config.js'

import { moeda } from '../../lib/formatos.js'

import { dataCurta } from '../../lib/datas.js'

import { alterarVencimento, estornarRecebimento } from '../../lib/api/financeiro.js'
import { FORMAS_RECEBIMENTO, saldo, situacao } from './comum.js'

// Detalhes: pagamentos já lançados, desfazer (admin) e mudar vencimento (admin)
export default function DetalheConta({ conta, admin, toasts, hoje, aoFechar, recarregar, aoReceber }) {
  const [novoVenc, setNovoVenc] = useState(conta.vencimento)
  const situacaoConta = situacao(conta, hoje)
  const recebimentos = [...(conta.recebimentos || [])].sort((a, b) => a.recebido_em.localeCompare(b.recebido_em))

  async function estornar(recebimento) {
    if (!confirm(`Desfazer o recebimento de ${moeda(recebimento.valor)} de ${dataCurta(recebimento.recebido_em)}?`))
      return
    const { error } = await estornarRecebimento(recebimento.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Recebimento desfeito.')
    recarregar()
  }

  async function mudarVencimento() {
    const { error } = await alterarVencimento(conta.id, novoVenc)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Vencimento alterado.')
    recarregar()
  }

  return (
    <Modal titulo={`Conta da venda #${conta.venda_id}`} aoFechar={aoFechar}>
      <div className="detalhe-cab">
        <div>
          <small>Cliente</small>
          <b>{conta.clientes?.nome || '—'}</b>
        </div>
        <div>
          <small>Valor</small>
          <b>{moeda(conta.valor)}</b>
        </div>
        <div>
          <small>Pago</small>
          <b>{moeda(conta.valor_pago)}</b>
        </div>
        <div>
          <small>Saldo</small>
          <b>{moeda(saldo(conta))}</b>
        </div>
        <div>
          <small>Vencimento</small>
          <b>{dataCurta(conta.vencimento)}</b>
        </div>
        <div>
          <span className={'tag ' + situacaoConta.classe}>{situacaoConta.texto}</span>
        </div>
      </div>

      <h3 className="titulo-secao">Pagamentos</h3>
      {recebimentos.length === 0 ? (
        <p className="dica">Nenhum pagamento lançado.</p>
      ) : (
        <table className="tabela">
          <thead>
            <tr>
              <th>Data</th>
              <th>Forma</th>
              <th className="num">Valor</th>
              <th>Quem lançou</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {recebimentos.map((recebimento) => (
              <tr key={recebimento.id}>
                <td data-r="Data">{dataCurta(recebimento.recebido_em)}</td>
                <td data-r="Forma">
                  {FORMAS_RECEBIMENTO[recebimento.forma] || recebimento.forma}
                  {recebimento.banco?.nome && ` · ${recebimento.banco.nome}`}
                  {recebimento.observacao && <small className="sub">{recebimento.observacao}</small>}
                </td>
                <td data-r="Valor" className="num">
                  {moeda(recebimento.valor)}
                </td>
                <td data-r="Quem lançou">{recebimento.usuario?.nome || '—'}</td>
                <td className="acoes">
                  {admin && conta.status !== 'cancelada' && (
                    <button className="btn mini perigo" onClick={() => estornar(recebimento)}>
                      Desfazer
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {conta.status === 'cancelada' && Number(conta.valor_pago) > 0 && (
        <p className="dica">
          A venda foi cancelada depois de {moeda(conta.valor_pago)} já pagos. Combine a devolução com o cliente.
        </p>
      )}

      {admin && conta.status === 'aberta' && (
        <div className="linha-form" style={{ alignItems: 'end', marginTop: 12 }}>
          <label>
            Mudar vencimento
            <input type="date" value={novoVenc} onChange={(e) => setNovoVenc(e.target.value)} />
          </label>
          <div>
            <button className="btn" disabled={!novoVenc || novoVenc === conta.vencimento} onClick={mudarVencimento}>
              Salvar novo vencimento
            </button>
          </div>
        </div>
      )}

      <div className="acoes-form">
        <span className="espaco" />
        <button type="button" className="btn" onClick={aoFechar}>
          Fechar
        </button>
        {conta.status === 'aberta' && (
          <button className="btn primario" onClick={() => aoReceber(conta)}>
            Receber
          </button>
        )}
      </div>
    </Modal>
  )
}
