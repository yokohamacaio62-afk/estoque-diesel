/*
 * StatusConexao.jsx
 * =================
 * MODO OFFLINE na tela:
 * - <SeloConexao>: no menu lateral, mostra "Online", "Sem internet", "Enviando…" e quantos itens
 *   estão esperando/com erro. Clicar abre as PENDÊNCIAS.
 * - <FaixaOffline>: faixa amarela no topo da tela quando a internet cai.
 * - <PrecisaInternet>: aparece no lugar das telas que só funcionam com internet.
 * - Pendências: lista o que foi feito sem internet e ainda não subiu; itens com erro podem ser
 *   reenviados ou descartados.
 */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from './ui/Modal.jsx'
import { useConexao, sincronizar, tentarDeNovo, descartar, testarConexao } from '../lib/offline.js'
import { moeda } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'

const NOMES = { venda: 'Venda', cliente: 'Cliente novo', orcamento: 'Orçamento' }
export const TELAS_OFFLINE = ['balcao', 'cotacoes', 'pecas', 'clientes']

export function SeloConexao() {
  const conexao = useConexao()
  const [aberto, setAberto] = useState(false)
  const classe = !conexao.online
    ? 'offline'
    : conexao.erros
      ? 'erro'
      : conexao.enviando || conexao.pendentes
        ? 'enviando'
        : 'online'
  const texto = !conexao.online
    ? 'Sem internet'
    : conexao.enviando
      ? 'Enviando…'
      : conexao.erros
        ? 'Pendências com erro'
        : conexao.pendentes
          ? 'Aguardando envio'
          : 'Online'
  return (
    <>
      <button
        className={'selo-conexao ' + classe}
        onClick={() => setAberto(true)}
        title="Ver pendências do modo offline"
        aria-label={`${texto}${conexao.pendentes + conexao.erros ? ` — ${conexao.pendentes + conexao.erros} pendente(s)` : ''}. Ver pendências do modo offline`}
      >
        <span className="bolinha" />
        <span>{texto}</span>
        {(conexao.pendentes > 0 || conexao.erros > 0) && <b>{conexao.pendentes + conexao.erros}</b>}
      </button>
      {/* portal: a janela fica por cima de tudo (o menu lateral tem camada própria) */}
      {aberto && createPortal(<Pendencias aoFechar={() => setAberto(false)} />, document.body)}
    </>
  )
}

export function FaixaOffline() {
  const conexao = useConexao()
  if (conexao.online) return null
  return (
    <div className="faixa-offline" role="status">
      <b>Sem internet — modo offline.</b> Balcão, Orçamentos, Peças e Clientes continuam funcionando. Vendas, orçamentos
      e clientes novos ficam guardados <b>neste computador</b> e são enviados sozinhos quando a internet voltar.
      {conexao.pendentes > 0 && (
        <>
          {' '}
          Esperando envio: <b>{conexao.pendentes}</b>.
        </>
      )}
    </div>
  )
}

export function PrecisaInternet({ irPara }) {
  return (
    <div className="vazio precisa-internet">
      <h2>Esta tela precisa de internet</h2>
      <p>
        Sem internet funcionam: <b>Balcão</b>, <b>Orçamentos</b>, <b>Peças</b> e <b>Clientes</b>.
      </p>
      <div className="acoes-form centro">
        <button className="btn primario" onClick={() => irPara('balcao')}>
          Ir para o Balcão
        </button>
        <button className="btn" onClick={() => testarConexao()}>
          Testar a internet de novo
        </button>
      </div>
    </div>
  )
}

function Pendencias({ aoFechar }) {
  const conexao = useConexao()
  async function descartarItem(item) {
    const aviso =
      item.tipo === 'venda'
        ? `Descartar a ${item.resumo?.titulo || 'venda'}? Ela NÃO vai para o sistema e o estoque não será baixado. As peças já saíram da loja? Então acerte o estoque à mão.`
        : `Descartar ${NOMES[item.tipo]?.toLowerCase()} "${item.resumo?.titulo || ''}"? Ele não será enviado.`
    if (confirm(aviso)) await descartar(item.id)
  }
  return (
    <Modal titulo="Pendências do modo offline" aoFechar={aoFechar} largo>
      <p className="dica">
        {conexao.online ? 'Com internet.' : 'Sem internet agora.'} O que foi feito sem internet neste computador fica
        aqui até subir para o sistema.
        {conexao.enviando && <b> Enviando…</b>}
      </p>
      {conexao.fila.length === 0 ? (
        <p className="vazio">Nada pendente. Tudo enviado. 👍</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Quando</th>
                <th>O quê</th>
                <th>Detalhe</th>
                <th className="num">Valor</th>
                <th>Situação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {conexao.fila.map((pendente) => (
                <tr key={pendente.id} className={pendente.status === 'erro' ? 'pend-erro' : ''}>
                  <td data-r="Quando">{quando(pendente.criado_em)}</td>
                  <td data-r="O quê">
                    <b>{NOMES[pendente.tipo] || pendente.tipo}</b>
                  </td>
                  <td data-r="Detalhe">
                    {pendente.resumo?.titulo}
                    {pendente.resumo?.sub && <small className="sub">{pendente.resumo.sub}</small>}
                  </td>
                  <td data-r="Valor" className="num">
                    {pendente.resumo?.valor != null ? moeda(pendente.resumo.valor) : ''}
                  </td>
                  <td data-r="Situação">
                    {pendente.status === 'erro' ? (
                      <span className="txt-erro">
                        <b>Erro:</b> {pendente.erro}
                      </span>
                    ) : (
                      <span className="txt-sub">aguardando internet</span>
                    )}
                  </td>
                  <td className="acoes">
                    {pendente.status === 'erro' && (
                      <button className="btn mini" onClick={() => tentarDeNovo(pendente.id)}>
                        Tentar de novo
                      </button>
                    )}
                    <button className="btn mini perigo" onClick={() => descartarItem(pendente)}>
                      Descartar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {conexao.erros > 0 && (
        <p className="dica">
          <b>Por que dá erro?</b> O mais comum é <b>estoque insuficiente</b>: outro computador vendeu a mesma peça
          enquanto a internet estava fora. Confira a peça, faça uma <b>entrada/ajuste</b> se o estoque estiver errado e
          clique em
          <b> Tentar de novo</b>. Cliente sem liberação a prazo também é recusado.
        </p>
      )}
      <div className="acoes-form">
        <span className="espaco" />
        {conexao.online && conexao.pendentes > 0 && (
          <button className="btn primario" onClick={() => sincronizar()} disabled={conexao.enviando}>
            Enviar agora
          </button>
        )}
        {!conexao.online && (
          <button className="btn" onClick={() => testarConexao()}>
            Testar a internet
          </button>
        )}
        <button className="btn" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  )
}
