/*
 * Extrato.jsx
 * ===========
 * EXTRATO do banco: tudo que entrou e saiu desde o saldo inicial, com o saldo linha a linha,
 * e os lançamentos avulsos (Lancamento.jsx).
 */
import { useCallback, useEffect, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'

import { moeda } from '../../lib/formatos.js'
import { dataCurta } from '../../lib/datas.js'
import { excluirLancamento, extratoDoBanco } from '../../lib/api/bancos.js'
import Lancamento from './Lancamento.jsx'
import Carregando from '../../components/ui/Carregando.jsx'

// Extrato do banco: movimentos desde o saldo inicial, com saldo linha a linha, e lançamentos avulsos.
const ORIGENS = {
  venda: 'Venda (Pix)',
  recebimento: 'Conta a receber (Pix)',
  pedido: 'Pedido de compra',
  boleto: 'Boleto de fornecedor',
  despesa: 'Despesa',
  lancamento: 'Lançamento',
}

export default function Extrato({ banco, toasts, aoFechar, aoMudar }) {
  const [movimentos, setMovimentos] = useState(null)
  const [lancando, setLancando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const lancamentos = await extratoDoBanco(banco.id, banco.saldo_inicial_em)
      setMovimentos(lancamentos)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setMovimentos([])
    }
  }, [banco.id, banco.saldo_inicial_em, toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  // saldo linha a linha (do mais antigo ao mais novo); mostra o mais novo em cima
  let saldo = Number(banco.saldo_inicial || 0)
  const linhas = (movimentos || []).map((m) => ({ ...m, saldo: (saldo += Number(m.valor)) })).reverse()

  async function excluir(lancamento) {
    if (!confirm(`Excluir o lançamento "${lancamento.descricao}" de ${moeda(Math.abs(lancamento.valor))}?`)) return
    const { error } = await excluirLancamento(lancamento.origem_id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Lançamento excluído.')
    carregar()
    aoMudar()
  }

  return (
    <Modal titulo={`Extrato — ${banco.nome}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div>
          <small>Saldo inicial ({dataCurta(banco.saldo_inicial_em)})</small>
          <b>{moeda(banco.saldo_inicial)}</b>
        </div>
        <div>
          <small>Entradas</small>
          <b className="txt-ok-escuro">
            {moeda((movimentos || []).filter((m) => m.valor > 0).reduce((s, m) => s + Number(m.valor), 0))}
          </b>
        </div>
        <div>
          <small>Saídas</small>
          <b className="txt-erro">
            {moeda(-(movimentos || []).filter((m) => m.valor < 0).reduce((s, m) => s + Number(m.valor), 0))}
          </b>
        </div>
        <div>
          <small>Saldo atual</small>
          <b>{moeda(saldo)}</b>
        </div>
        <div>
          <button className="btn mini primario" onClick={() => setLancando(true)}>
            + Lançamento
          </button>
        </div>
      </div>
      {!movimentos ? (
        <Carregando />
      ) : linhas.length === 0 ? (
        <p className="dica">Nada lançado desde {dataCurta(banco.saldo_inicial_em)}.</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Origem</th>
                <th className="num">Valor</th>
                <th className="num">Saldo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha) => (
                <tr key={linha.origem + linha.origem_id}>
                  <td data-r="Data">{dataCurta(linha.data)}</td>
                  <td data-r="Descrição">{linha.descricao}</td>
                  <td data-r="Origem" className="txt-sub">
                    {ORIGENS[linha.origem] || linha.origem}
                  </td>
                  <td data-r="Valor" className={'num ' + (linha.valor < 0 ? 'txt-erro' : 'txt-ok-escuro')}>
                    {linha.valor < 0 ? '− ' : '+ '}
                    {moeda(Math.abs(linha.valor))}
                  </td>
                  <td data-r="Saldo" className="num">
                    {moeda(linha.saldo)}
                  </td>
                  <td className="acoes">
                    {linha.origem === 'lancamento' && (
                      <button className="btn mini perigo" onClick={() => excluir(linha)}>
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lancando && (
        <Lancamento
          banco={banco}
          toasts={toasts}
          aoFechar={() => setLancando(false)}
          aoSalvar={() => {
            setLancando(false)
            carregar()
            aoMudar()
          }}
        />
      )}
    </Modal>
  )
}
