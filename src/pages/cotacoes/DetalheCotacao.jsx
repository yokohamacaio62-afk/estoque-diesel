/*
 * DetalheCotacao.jsx
 * ==================
 * DETALHE DO ORÇAMENTO: imprimir, WhatsApp, editar, "Virou venda" (abre o Balcão) e
 * "Não virou venda" (MotivoPerda pede o motivo).
 */
import { useMemo, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import { numeroProvisorio } from '../../lib/offline.js'
import { moeda, qtd, plural } from '../../lib/formatos.js'
import { quando } from '../../lib/datas.js'
import { linkWhatsApp } from '../../lib/documentos.js'
import { MOTIVOS_PERDA, nomeCliente, Situacao, Margem, paraMostrar, textoCotacao, imprimirCotacao } from './comum.jsx'
import { alterarCotacao, excluirCotacao } from '../../lib/api/cotacoes.js'

export function DetalheCotacao({ cotacao, admin, produtos, toasts, aoFechar, aoEditar, aoVender, aoMudar }) {
  const [perdendo, setPerdendo] = useState(false)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const semCadastro = cotacao.cotacao_itens.filter((i) => !i.produto_id)
  const faltaEstoque = cotacao.cotacao_itens.filter(
    (i) => i.produto_id && Number(porId[i.produto_id]?.estoque ?? 0) < Number(i.quantidade),
  )
  const telefone = cotacao.contato_telefone || cotacao.clientes?.telefone

  async function mudar(dados, mensagemOk) {
    const { error } = await alterarCotacao(cotacao.id, dados)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(mensagemOk)
    aoMudar()
  }

  async function excluir() {
    if (!confirm(`Excluir o orçamento #${cotacao.id}?`)) return
    const { error } = await excluirCotacao(cotacao.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Orçamento excluído.')
    aoFechar()
    aoMudar()
  }

  return (
    <Modal
      titulo={cotacao.offline ? `Orçamento ${numeroProvisorio(cotacao.id)} (sem internet)` : `Orçamento #${cotacao.id}`}
      aoFechar={aoFechar}
      largo
    >
      {cotacao.offline && (
        <p className="faixa-offline pequena">
          Feito sem internet: guardado neste computador e sobe quando a internet voltar. Até lá dá para imprimir, mandar
          por WhatsApp e vender.
        </p>
      )}
      <div className="detalhe-cab">
        <div>
          <small>Situação</small>
          <b>
            <Situacao cotacao={cotacao} />
          </b>
        </div>
        <div>
          <small>Cliente</small>
          <b>{nomeCliente(cotacao)}</b>
        </div>
        {telefone && (
          <div>
            <small>Telefone</small>
            <b>{telefone}</b>
          </div>
        )}
        {cotacao.veiculos && (
          <div>
            <small>Veículo</small>
            <b>
              {cotacao.veiculos.placa} {[cotacao.veiculos.marca, cotacao.veiculos.modelo].filter(Boolean).join(' ')}
            </b>
          </div>
        )}
        <div>
          <small>Criado</small>
          <b>{quando(cotacao.criado_em)}</b>
        </div>
        <div>
          <small>Atendente</small>
          <b>{cotacao.vendedor?.nome || '—'}</b>
        </div>
      </div>
      {cotacao.status === 'perdida' && (
        <p className="caixa-erro">
          Não virou venda{cotacao.motivo_perda ? `: ${cotacao.motivo_perda}` : ''}
          {cotacao.fechada_em ? ` — ${quando(cotacao.fechada_em)}` : ''}
        </p>
      )}
      {cotacao.status === 'vendida' && (
        <p className="caixa-ok">
          Virou a venda #{cotacao.venda_id ?? '—'}
          {cotacao.fechada_em ? ` em ${quando(cotacao.fechada_em)}` : ''}
        </p>
      )}

      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead>
            <tr>
              <th>Peça</th>
              <th className="num">Qtd</th>
              <th className="num">Preço</th>
              {admin && <th className="num">Margem</th>}
              <th className="num">Total</th>
              <th className="num">Estoque hoje</th>
            </tr>
          </thead>
          <tbody>
            {cotacao.cotacao_itens.map((i) => {
              const produto = i.produto_id ? porId[i.produto_id] : null
              return (
                <tr key={i.id}>
                  <td>
                    {i.codigo && <span className="codigo">{i.codigo}</span>} {i.descricao}{' '}
                    {!i.produto_id && <span className="tag pedido-aberto">sem cadastro</span>}
                  </td>
                  <td className="num">{qtd(i.quantidade)}</td>
                  <td className="num">{moeda(i.preco_unitario)}</td>
                  {admin && (
                    <td className="num">
                      <Margem preco={Number(i.preco_unitario)} custo={produto ? Number(produto.custo || 0) : null} />
                    </td>
                  )}
                  <td className="num">{moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td>
                  <td className="num">
                    {produto ? (
                      <span className={'saldo' + (Number(produto.estoque) < Number(i.quantidade) ? ' zerado' : '')}>
                        {qtd(produto.estoque)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="totais-venda">
        <span>Subtotal {moeda(cotacao.subtotal)}</span>
        {Number(cotacao.desconto) > 0 && <span>Desconto − {moeda(cotacao.desconto)}</span>}
        <b>Total {moeda(cotacao.total)}</b>
      </div>
      {cotacao.observacao && <p className="dica">Obs.: {cotacao.observacao}</p>}

      {cotacao.status === 'aberta' && (semCadastro.length > 0 || faltaEstoque.length > 0) && (
        <p className="dica aviso-cotacao">
          {semCadastro.length > 0 && (
            <>
              ⚠ {plural(semCadastro.length, 'item sem cadastro', 'itens sem cadastro')}: cadastre a peça e dê entrada no
              estoque antes de vender.{' '}
            </>
          )}
          {faltaEstoque.length > 0 && (
            <>⚠ Sem estoque suficiente hoje: {faltaEstoque.map((i) => i.codigo || i.descricao).join(', ')}.</>
          )}
        </p>
      )}

      <div className="acoes-form quebra">
        {admin && !cotacao.offline && (
          <button className="btn perigo" onClick={excluir}>
            Excluir
          </button>
        )}
        <span className="espaco" />
        <button className="btn" onClick={() => imprimirCotacao(paraMostrar(cotacao))}>
          Imprimir
        </button>
        {telefone && (
          <a
            className="btn"
            href={linkWhatsApp(telefone, textoCotacao(paraMostrar(cotacao)))}
            target="_blank"
            rel="noreferrer"
          >
            Enviar por WhatsApp
          </a>
        )}
        {cotacao.status === 'aberta' ? (
          <>
            {!cotacao.offline && (
              <button className="btn" onClick={aoEditar}>
                Editar
              </button>
            )}
            {!cotacao.offline && (
              <button className="btn perigo" onClick={() => setPerdendo(true)}>
                Não virou venda
              </button>
            )}
            <button
              className="btn primario entrada"
              onClick={() => {
                aoVender(cotacao)
              }}
            >
              Virou venda →
            </button>
          </>
        ) : (
          <button
            className="btn"
            onClick={() =>
              mudar({ status: 'aberta', motivo_perda: null, fechada_em: null, venda_id: null }, 'Orçamento reaberto.')
            }
            disabled={cotacao.status === 'vendida' && !!cotacao.venda_id}
            title={
              cotacao.status === 'vendida' && cotacao.venda_id
                ? 'Já gerou uma venda; para desfazer, cancele a venda.'
                : ''
            }
          >
            Reabrir
          </button>
        )}
      </div>
      {cotacao.status === 'aberta' && (
        <p className="dica direita">
          “Virou venda” abre o Balcão com as peças deste orçamento — é só conferir e finalizar.
        </p>
      )}

      {perdendo && (
        <MotivoPerda
          aoFechar={() => setPerdendo(false)}
          aoConfirmar={(motivo) => {
            setPerdendo(false)
            mudar(
              { status: 'perdida', motivo_perda: motivo, fechada_em: new Date().toISOString() },
              `Orçamento #${cotacao.id} marcado como não vendido.`,
            )
          }}
        />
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
          {MOTIVOS_PERDA.map((opcaoMotivo) => (
            <button
              key={opcaoMotivo}
              type="button"
              className={'forma' + (motivo === opcaoMotivo ? ' ativa' : '')}
              onClick={() => setMotivo(opcaoMotivo)}
            >
              {opcaoMotivo}
            </button>
          ))}
        </div>
        {motivo === 'Outro' && (
          <label>
            Qual?
            <input value={outro} onChange={(e) => setOutro(e.target.value)} autoFocus />
          </label>
        )}
        <p className="dica">
          Saber o motivo ajuda a ver onde a loja está perdendo vendas (preço, falta de peça, prazo…).
        </p>
        <div className="acoes-form">
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={!motivo} onClick={() => aoConfirmar(final)}>
            Confirmar
          </button>
        </div>
      </div>
    </Modal>
  )
}
