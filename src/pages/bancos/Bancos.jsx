/*
 * Bancos.jsx
 * ==========
 * BANCOS / CONTAS que recebem o dinheiro (Bradesco, Mercado Pago, Nubank...). Só administrador.
 * - No Balcão e em Contas a receber, quando o pagamento é PIX, escolhe-se o banco que recebeu.
 * - "Padrão": já vem escolhido no Pix (só um banco pode ser o padrão).
 * - Banco que já recebeu dinheiro não pode ser excluído (para não perder o histórico): desative.
 * - SALDO (v12): saldo inicial + tudo que entrou e saiu depois da data do saldo inicial.
 *   Entradas: Pix das vendas e de contas a receber. Saídas: pedidos de compra pagos.
 *   Lançamentos avulsos (tarifa, depósito, transferência…) no botão "Extrato".
 *   O extrato vem da view extrato_bancario (migração supabase/migrations/20261112000000_v12_saldo_bancos.sql).
 * - Tabela contas_bancarias, criada na migração supabase/migrations/20261111000000_v11_bancos.sql.
 */
import { useCallback, useEffect, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import { carregarSaldos } from '../../lib/bancos.js'
import { moeda } from '../../lib/formatos.js'

import { listarBancos } from '../../lib/api/bancos.js'
import BancoForm from './BancoForm.jsx'
import Extrato from './Extrato.jsx'
import { TIPOS_BANCO } from './comum.js'

export default function Bancos({ toasts }) {
  const [lista, setLista] = useState(null)
  const [editando, setEditando] = useState(null) // banco | 'novo'
  const [saldos, setSaldos] = useState({}) // { banco_id: saldo atual }
  const [extrato, setExtrato] = useState(null) // banco aberto no extrato

  const carregar = useCallback(async () => {
    const { data, error } = await listarBancos()
    if (error) {
      toasts.erro(mensagemErro(error))
      setLista([])
      return
    }
    setLista(data || [])
    try {
      setSaldos(await carregarSaldos())
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Bancos</h1>
          <p className="sub-titulo">
            Saldo de cada conta: entra o Pix das vendas, sai o pagamento dos pedidos de compra
          </p>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setEditando('novo')}>
            + Novo banco
          </button>
        </div>
      </header>

      {!lista ? (
        <p>Carregando…</p>
      ) : lista.length === 0 ? (
        <div className="vazio">
          Nenhum banco cadastrado. Clique em <b>+ Novo banco</b> (ex.: Bradesco, Mercado Pago).
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Banco / conta</th>
                <th>Tipo</th>
                <th>Detalhes</th>
                <th className="num">Saldo atual</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => (
                <tr key={item.id} className={!item.ativo ? 'inativo' : ''}>
                  <td data-r="Banco" className="col-desc">
                    <strong>{item.nome}</strong>
                    {item.padrao && <span className="tag entrada">padrão</span>}
                    {!item.ativo && <span className="tag ajuste">desativado</span>}
                  </td>
                  <td data-r="Tipo">{TIPOS_BANCO[item.tipo] || item.tipo}</td>
                  <td data-r="Detalhes" className="txt-sub">
                    {item.detalhes}
                  </td>
                  <td data-r="Saldo" className={'num' + ((saldos[item.id] || 0) < 0 ? ' txt-erro' : '')}>
                    <b>{moeda(saldos[item.id] || 0)}</b>
                  </td>
                  <td className="acoes">
                    <button className="btn mini primario" onClick={() => setExtrato(item)}>
                      Extrato
                    </button>
                    <button className="btn mini" onClick={() => setEditando(item)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lista && lista.length > 0 && (
        <p className="dica">
          Saldo total: <b>{moeda(lista.filter((b) => b.ativo).reduce((s, b) => s + (saldos[b.id] || 0), 0))}</b>. O
          saldo só bate com o do banco se tudo for lançado aqui — confira de vez em quando e use “Extrato › +
          Lançamento” para acertar.
        </p>
      )}

      {extrato && <Extrato banco={extrato} toasts={toasts} aoFechar={() => setExtrato(null)} aoMudar={carregar} />}

      {editando && (
        <BancoForm
          banco={editando === 'novo' ? null : editando}
          toasts={toasts}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null)
            carregar()
          }}
        />
      )}
    </section>
  )
}
