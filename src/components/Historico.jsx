/*
 * Historico.jsx
 * =============
 * Janela "Histórico" de uma peça: foto, dados, equivalentes e as últimas 200 movimentações.
 */
import { useEffect, useState } from 'react'
import Modal from './ui/Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { qtd, moeda } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'
import { NOME_TIPO } from '../lib/regras.js'
import FotoPeca from './FotoPeca.jsx'
import { equivalentesDe } from './ProdutoExtras.jsx'
import { historicoDaPeca } from '../lib/api/movimentacoes.js'
import Carregando from './ui/Carregando.jsx'

export default function Historico({ produto, produtos = [], toasts, aoFechar, aoEditar = null }) {
  const equivalentes = equivalentesDe(produto, produtos)
  const [linhas, setLinhas] = useState(null)

  useEffect(() => {
    historicoDaPeca(produto.id).then(({ data, error }) => {
      if (error) toasts.erro(mensagemErro(error))
      setLinhas(data || [])
    })
  }, [produto.id, toasts])

  return (
    <Modal titulo={`Histórico · ${produto.codigo}`} aoFechar={aoFechar} largo>
      <div className="historico-cab">
        <FotoPeca produto={produto} />
        <div>
          <strong>{produto.descricao}</strong>
          <small className="sub">{[produto.marca, produto.aplicacao].filter(Boolean).join(' · ')}</small>
          <small className="sub">
            {[
              produto.codigo_original && 'OEM ' + produto.codigo_original,
              produto.codigo_fabricante && 'Fab. ' + produto.codigo_fabricante,
              produto.localizacao && 'Local ' + produto.localizacao,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          <p className="dica">
            Estoque atual{' '}
            <b>
              {qtd(produto.estoque)} {produto.unidade}
            </b>{' '}
            · preço {moeda(produto.preco_venda)}
          </p>
          {aoEditar && (
            <button type="button" className="btn mini mt-p" onClick={aoEditar}>
              Editar peça
            </button>
          )}
          {equivalentes.length > 0 && (
            <div className="equiv-lista">
              <small className="txt-sub">Equivalentes:</small>
              {equivalentes.map((equivalente) => (
                <span key={equivalente.id} className="equiv-chip">
                  <span className="codigo">{equivalente.codigo}</span> {equivalente.marca || equivalente.descricao} ·{' '}
                  <b>{qtd(equivalente.estoque)}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      {!linhas ? (
        <Carregando />
      ) : linhas.length === 0 ? (
        <p className="vazio">Nenhuma movimentação ainda.</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Data</th>
                <th>Tipo</th>
                <th className="num">Qtd</th>
                <th className="num">Saldo</th>
                <th>Doc.</th>
                <th>Cliente/Fornec.</th>
                <th>Quem</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha) => (
                <tr key={linha.id}>
                  <td>{quando(linha.criado_em)}</td>
                  <td>
                    <span className={'tag ' + linha.tipo}>{NOME_TIPO[linha.tipo]}</span>
                  </td>
                  <td className="num">
                    {linha.tipo === 'saida' ? '−' : linha.tipo === 'entrada' ? '+' : '='}
                    {qtd(linha.quantidade)}
                  </td>
                  <td className="num">
                    {qtd(linha.estoque_anterior)} → <b>{qtd(linha.estoque_posterior)}</b>
                  </td>
                  <td>{linha.documento}</td>
                  <td>
                    {linha.cliente_fornecedor}
                    {linha.observacao ? <small className="sub">{linha.observacao}</small> : null}
                  </td>
                  <td>{linha.perfis?.nome || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
