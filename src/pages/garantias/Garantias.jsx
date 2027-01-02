/*
 * Garantias.jsx
 * =============
 * GARANTIAS (só admin): peças com defeito que voltam para o fornecedor. Lista por situação
 * (abertas, enviadas, resolvidas, canceladas), com o total da nota de cada uma.
 * - GarantiaForm.jsx: registrar / editar (cabeçalho da nota, peças, baixa no estoque).
 * - DetalheGarantia.jsx: ver, baixar o PDF, marcar como enviada, resolver ou cancelar.
 * - comum.js: nomes das situações e a conta da nota (lib/notaGarantia.js).
 */
import { useCallback, useEffect, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import { moeda, plural } from '../../lib/formatos.js'
import { quando } from '../../lib/datas.js'
import { listarFornecedores } from '../../lib/api/fornecedores.js'
import { listarGarantias } from '../../lib/api/garantias.js'
import { RESULTADOS, SITUACOES, notaDaGarantia } from './comum.js'
import { GarantiaForm } from './GarantiaForm.jsx'
import { DetalheGarantia } from './DetalheGarantia.jsx'
import Carregando from '../../components/ui/Carregando.jsx'
import { linhaClicavel } from '../../lib/linhaClicavel.js'

const ABAS = [
  ['pendentes', 'Abertas e enviadas'],
  ['resolvida', 'Resolvidas'],
  ['cancelada', 'Canceladas'],
  ['todas', 'Todas'],
]

export default function Garantias({ produtos, carregarProdutos, toasts }) {
  const [garantias, setGarantias] = useState(null)
  const [fornecedores, setFornecedores] = useState([])
  const [aba, setAba] = useState('pendentes')
  const [editando, setEditando] = useState(null) // garantia | 'nova'
  const [aberta, setAberta] = useState(null)

  const carregar = useCallback(async () => {
    try {
      const [lista, fornecedoresLista] = await Promise.all([listarGarantias(), listarFornecedores({ soAtivos: true })])
      setGarantias(lista)
      setFornecedores(fornecedoresLista)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setGarantias([])
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  const lista = (garantias || []).filter((g) =>
    aba === 'todas' ? true : aba === 'pendentes' ? g.status === 'aberta' || g.status === 'enviada' : g.status === aba,
  )

  // recarrega a lista e, se mexeu no estoque, as peças
  async function depoisDeMudar(mexeuEstoque) {
    await carregar()
    if (mexeuEstoque) carregarProdutos()
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Garantias</h1>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setEditando('nova')}>
            + Nova garantia
          </button>
        </div>
      </header>

      <div className="filtros">
        <div className="abas">
          {ABAS.map(([chave, nome]) => (
            <button key={chave} className={'aba' + (aba === chave ? ' ativa' : '')} onClick={() => setAba(chave)}>
              {nome}
            </button>
          ))}
        </div>
      </div>

      {!garantias ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <div className="vazio">
          Nenhuma garantia aqui. Use <b>+ Nova garantia</b>.
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Fornecedor</th>
                <th>Peças</th>
                <th className="num">Total da nota</th>
                <th>Situação</th>
                <th>Registrada</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((g) => (
                <tr key={g.id} {...linhaClicavel(() => setAberta(g), g.status === 'cancelada' ? 'inativo' : '')}>
                  <td data-r="Nº" className="mono">
                    #{g.id}
                  </td>
                  <td data-r="Fornecedor">
                    <strong>{g.fornecedores?.nome || '—'}</strong>
                    {g.numero_nota && <small className="sub">nota {g.numero_nota}</small>}
                  </td>
                  <td data-r="Peças">{plural(g.garantia_itens.length, 'peça', 'peças')}</td>
                  <td data-r="Total da nota" className="num">
                    {moeda(notaDaGarantia(g).totalNota)}
                  </td>
                  <td data-r="Situação">
                    <span className={'tag garantia-' + g.status}>{SITUACOES[g.status]}</span>
                    {g.resultado && <small className="sub">{RESULTADOS[g.resultado]}</small>}
                  </td>
                  <td data-r="Registrada">{quando(g.criado_em)}</td>
                  <td className="acoes">
                    <button className="btn mini" onClick={() => setAberta(g)}>
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <GarantiaForm
          garantia={editando === 'nova' ? null : editando}
          produtos={produtos}
          fornecedores={fornecedores}
          toasts={toasts}
          aoFechar={() => setEditando(null)}
          aoSalvar={(mexeuEstoque) => {
            setEditando(null)
            setAberta(null)
            depoisDeMudar(mexeuEstoque)
          }}
        />
      )}
      {aberta && !editando && (
        <DetalheGarantia
          garantia={garantias.find((g) => g.id === aberta.id) || aberta}
          toasts={toasts}
          aoFechar={() => setAberta(null)}
          aoEditar={() => setEditando(garantias.find((g) => g.id === aberta.id) || aberta)}
          aoMudar={depoisDeMudar}
        />
      )}
    </section>
  )
}
