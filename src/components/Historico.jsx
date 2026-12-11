/*
 * Historico.jsx
 * =============
 * Janela "Histórico" de uma peça: foto, dados, equivalentes e as últimas 200 movimentações.
 */
import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { supabase, mensagemErro } from '../lib/supabase.js'
import { qtd, quando, NOME_TIPO, moeda } from '../lib/util.js'
import FotoPeca from './FotoPeca.jsx'
import { equivalentesDe } from './ProdutoExtras.jsx'

export default function Historico({ produto, produtos = [], toasts, aoFechar }) {
  const equivalentes = equivalentesDe(produto, produtos)
  const [linhas, setLinhas] = useState(null)

  useEffect(() => {
    supabase
      .from('movimentacoes')
      .select('*, perfis(nome)')
      .eq('produto_id', produto.id)
      .order('criado_em', { ascending: false })
      .limit(200)
      .then(({ data, error }) => {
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
            {[produto.codigo_original && 'OEM ' + produto.codigo_original, produto.codigo_fabricante && 'Fab. ' + produto.codigo_fabricante,
              produto.localizacao && 'Local ' + produto.localizacao].filter(Boolean).join(' · ')}
          </small>
          <p className="dica">Estoque atual <b>{qtd(produto.estoque)} {produto.unidade}</b> · preço {moeda(produto.preco_venda)}</p>
          {equivalentes.length > 0 && (
            <div className="equiv-lista">
              <small className="txt-sub">Equivalentes:</small>
              {equivalentes.map((p) => (
                <span key={p.id} className="equiv-chip">
                  <span className="codigo">{p.codigo}</span> {p.marca || p.descricao} · <b>{qtd(p.estoque)}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      {!linhas ? <p>Carregando…</p> : linhas.length === 0 ? <p className="vazio">Nenhuma movimentação ainda.</p> : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr><th>Data</th><th>Tipo</th><th className="num">Qtd</th><th className="num">Saldo</th><th>Doc.</th><th>Cliente/Fornec.</th><th>Quem</th></tr>
            </thead>
            <tbody>
              {linhas.map((m) => (
                <tr key={m.id}>
                  <td>{quando(m.criado_em)}</td>
                  <td><span className={'tag ' + m.tipo}>{NOME_TIPO[m.tipo]}</span></td>
                  <td className="num">{m.tipo === 'saida' ? '−' : m.tipo === 'entrada' ? '+' : '='}{qtd(m.quantidade)}</td>
                  <td className="num">{qtd(m.estoque_anterior)} → <b>{qtd(m.estoque_posterior)}</b></td>
                  <td>{m.documento}</td>
                  <td>{m.cliente_fornecedor}{m.observacao ? <small className="sub">{m.observacao}</small> : null}</td>
                  <td>{m.perfis?.nome || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
