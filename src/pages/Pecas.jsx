/*
 * Pecas.jsx
 * =========
 * PEÇAS: lista, busca (inclui equivalentes), filtros, entrada/saída, histórico,
 * cadastro/edição (admin), importar/exportar CSV, etiquetas e consulta de placa.
 * - POR_PAGINA: quantas peças aparecem antes do botão "Mostrar mais".
 * - sugestaoCodigo: próximo código automático no formato P0001, P0002…
 */
import { useDeferredValue, useMemo, useState } from 'react'
import ProdutoForm from '../components/ProdutoForm.jsx'
import Historico from '../components/Historico.jsx'
import { linhaClicavel } from '../lib/linhaClicavel.js'
import Importar from '../components/Importar.jsx'
import Etiquetas from '../components/Etiquetas.jsx'
import ConsultaPlaca from '../components/ConsultaPlaca.jsx'
import Assistente from '../components/Assistente.jsx'
import { plural, moeda, qtd } from '../lib/formatos.js'
import { combinaBusca } from '../lib/busca.js'
import { estoqueBaixo } from '../lib/regras.js'
import { gerarCSV, baixarArquivo } from '../lib/arquivos.js'
import { hojeISO } from '../lib/datas.js'
import { formatarNCM } from '../lib/documentos.js'
import { urlFoto } from '../lib/api/pecas.js'

const POR_PAGINA = 100

export default function Pecas({ admin, produtos, carregarProdutos, abrirMov, toasts }) {
  const [busca, setBusca] = useState('')
  const termo = useDeferredValue(busca)
  const [categoria, setCategoria] = useState('')
  const [soBaixo, setSoBaixo] = useState(false)
  const [inativos, setInativos] = useState(false)
  const [limite, setLimite] = useState(POR_PAGINA)
  const [editando, setEditando] = useState(null) // produto | 'novo'
  const [historico, setHistorico] = useState(null)
  const [importando, setImportando] = useState(false)
  const [etiquetas, setEtiquetas] = useState(null)
  const [consultaPlaca, setConsultaPlaca] = useState(false)
  const [assistente, setAssistente] = useState(false)

  const categorias = useMemo(() => [...new Set(produtos.map((p) => p.categoria).filter(Boolean))].sort(), [produtos])

  // Quem busca por um código também vê as peças equivalentes (marcadas como "equivalente").
  const { filtrados, viaEquivalencia } = useMemo(() => {
    const base = produtos.filter(
      (produto) =>
        (inativos || produto.ativo) &&
        (!categoria || produto.categoria === categoria) &&
        (!soBaixo || estoqueBaixo(produto)),
    )
    const diretos = base.filter((p) => combinaBusca(p, termo))
    if (!termo.trim()) return { filtrados: diretos, viaEquivalencia: new Set() }
    const ids = new Set(diretos.map((p) => p.id))
    const grupos = new Set(diretos.map((p) => p.grupo_equivalencia).filter(Boolean))
    const extras = base.filter((p) => !ids.has(p.id) && p.grupo_equivalencia && grupos.has(p.grupo_equivalencia))
    return { filtrados: [...diretos, ...extras], viaEquivalencia: new Set(extras.map((p) => p.id)) }
  }, [produtos, termo, categoria, soBaixo, inativos])

  const qtdEquiv = useMemo(() => {
    const vendidasPorPeca = {}
    produtos.forEach((p) => {
      if (p.grupo_equivalencia) vendidasPorPeca[p.grupo_equivalencia] = (vendidasPorPeca[p.grupo_equivalencia] || 0) + 1
    })
    return vendidasPorPeca
  }, [produtos])

  const sugestaoCodigo = useMemo(() => {
    const numerosUsados = produtos
      .map((p) => /^P(\d+)$/.exec(p.codigo))
      .filter(Boolean)
      .map((m) => Number(m[1]))
    return 'P' + String((numerosUsados.length ? Math.max(...numerosUsados) : 0) + 1).padStart(4, '0')
  }, [produtos])

  function exportar() {
    const colunas = [
      { titulo: 'codigo', valor: (p) => p.codigo },
      { titulo: 'codigo original', valor: (p) => p.codigo_original },
      { titulo: 'codigo fabricante', valor: (p) => p.codigo_fabricante },
      { titulo: 'descricao', valor: (p) => p.descricao },
      { titulo: 'marca', valor: (p) => p.marca },
      { titulo: 'categoria', valor: (p) => p.categoria },
      { titulo: 'aplicacao', valor: (p) => p.aplicacao },
      { titulo: 'localizacao', valor: (p) => p.localizacao },
      { titulo: 'unidade', valor: (p) => p.unidade },
      ...(admin ? [{ titulo: 'custo', valor: (p) => String(p.custo).replace('.', ',') }] : []),
      { titulo: 'preco venda', valor: (p) => String(p.preco_venda).replace('.', ',') },
      { titulo: 'estoque minimo', valor: (p) => String(p.estoque_minimo).replace('.', ',') },
      { titulo: 'estoque', valor: (p) => String(p.estoque).replace('.', ',') },
      { titulo: 'ncm', valor: (p) => formatarNCM(p.ncm) },
      { titulo: 'altura cm', valor: (p) => ((p.altura_cm ?? '') === '' ? '' : String(p.altura_cm).replace('.', ',')) },
      {
        titulo: 'largura cm',
        valor: (p) => ((p.largura_cm ?? '') === '' ? '' : String(p.largura_cm).replace('.', ',')),
      },
      {
        titulo: 'comprimento cm',
        valor: (p) => ((p.comprimento_cm ?? '') === '' ? '' : String(p.comprimento_cm).replace('.', ',')),
      },
      { titulo: 'peso kg', valor: (p) => ((p.peso_kg ?? '') === '' ? '' : String(p.peso_kg).replace('.', ',')) },
    ]
    baixarArquivo(gerarCSV(filtrados, colunas), `estoque-${hojeISO()}.csv`)
  }

  const fechar = () => {
    setEditando(null)
    setImportando(false)
  }
  const salvo = async () => {
    fechar()
    await carregarProdutos()
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Peças</h1>
          <p className="sub-titulo">
            {filtrados.length} de {plural(produtos.filter((p) => inativos || p.ativo).length, 'peça', 'peças')}
          </p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={() => setConsultaPlaca(true)}>
            Consultar placa
          </button>
          <button className="btn" onClick={() => setAssistente(true)}>
            Perguntar à IA
          </button>
          <button
            className="btn"
            onClick={() => setEtiquetas(termo.trim() || categoria || soBaixo ? filtrados.slice(0, 30) : [])}
          >
            Etiquetas
          </button>
          <button className="btn" onClick={exportar}>
            Exportar CSV
          </button>
          {admin && (
            <button className="btn" onClick={() => setImportando(true)}>
              Importar
            </button>
          )}
          {admin && (
            <button className="btn primario" onClick={() => setEditando('novo')}>
              + Nova peça
            </button>
          )}
        </div>
      </header>

      <div className="filtros">
        <input
          className="busca"
          type="search"
          placeholder="Buscar por código, código original, descrição, marca ou veículo…"
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value)
            setLimite(POR_PAGINA)
          }}
          autoFocus
        />
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categorias.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={soBaixo} onChange={(e) => setSoBaixo(e.target.checked)} />
          Só estoque baixo
        </label>
        {admin && (
          <label className="check">
            <input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} />
            Mostrar inativas
          </label>
        )}
      </div>

      {filtrados.length === 0 ? (
        <div className="vazio">
          {produtos.length === 0 ? (
            admin ? (
              <>
                Nenhuma peça cadastrada ainda. Use <b>+ Nova peça</b> ou <b>Importar</b> uma planilha.
              </>
            ) : (
              'Nenhuma peça cadastrada ainda.'
            )
          ) : (
            'Nenhuma peça encontrada com esses filtros.'
          )}
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela pecas">
            <thead>
              <tr>
                <th>Código</th>
                <th>Peça / aplicação</th>
                <th>Marca</th>
                <th>Local</th>
                <th className="num">Estoque</th>
                {admin && <th className="num">Custo</th>}
                <th className="num">Preço</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.slice(0, limite).map((produto) => {
                const baixo = estoqueBaixo(produto)
                const zerado = Number(produto.estoque) === 0
                return (
                  <tr key={produto.id} {...linhaClicavel(() => setHistorico(produto), !produto.ativo ? 'inativo' : '')}>
                    <td data-r="Código" className="col-cod">
                      {produto.foto_path && (
                        <img
                          className="mini-foto lista"
                          src={urlFoto(produto.foto_path)}
                          alt=""
                          loading="lazy"
                          onClick={() => setHistorico(produto)}
                        />
                      )}
                      <span className="codigo">{produto.codigo}</span>
                      {produto.codigo_original && <small className="sub mono">OEM {produto.codigo_original}</small>}
                      {produto.codigo_fabricante && (
                        <small className="sub mono">Fab. {produto.codigo_fabricante}</small>
                      )}
                    </td>
                    <td data-r="Peça" className="col-desc">
                      <strong>{produto.descricao}</strong>
                      {produto.aplicacao && <small className="sub aplicacao-bloco">{produto.aplicacao}</small>}
                      {produto.categoria && <span className="cat">{produto.categoria}</span>}
                      {produto.grupo_equivalencia && qtdEquiv[produto.grupo_equivalencia] > 1 && (
                        <span className={'cat equiv' + (viaEquivalencia.has(produto.id) ? ' destaque' : '')}>
                          {viaEquivalencia.has(produto.id)
                            ? 'equivalente da busca'
                            : `≡ ${qtdEquiv[produto.grupo_equivalencia] - 1} equivalente${qtdEquiv[produto.grupo_equivalencia] > 2 ? 's' : ''}`}
                        </span>
                      )}
                    </td>
                    <td data-r="Marca">{produto.marca}</td>
                    <td data-r="Local" className="mono">
                      {produto.localizacao}
                    </td>
                    <td data-r="Estoque" className="num">
                      <span className={'saldo' + (zerado ? ' zerado' : baixo ? ' baixo' : '')}>
                        {qtd(produto.estoque)} <small>{produto.unidade}</small>
                      </span>
                      {Number(produto.estoque_minimo) > 0 && (
                        <small className="sub">mín. {qtd(produto.estoque_minimo)}</small>
                      )}
                    </td>
                    {admin && (
                      <td data-r="Custo" className="num">
                        {moeda(produto.custo)}
                      </td>
                    )}
                    <td data-r="Preço" className="num">
                      {moeda(produto.preco_venda)}
                    </td>
                    <td className="acoes">
                      <div className="acoes-grade">
                        <button
                          className="btn mini entrada"
                          title="Entrada"
                          onClick={() => abrirMov(produto, 'entrada')}
                        >
                          + Entrada
                        </button>
                        <button
                          className="btn mini saida"
                          title="Saída"
                          disabled={zerado}
                          onClick={() => abrirMov(produto, 'saida')}
                        >
                          − Saída
                        </button>
                        <button className="btn mini" title="Histórico" onClick={() => setHistorico(produto)}>
                          Histórico
                        </button>
                        {admin && (
                          <button className="btn mini" title="Editar" onClick={() => setEditando(produto)}>
                            Editar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {filtrados.length > limite && (
            <button className="btn mais" onClick={() => setLimite(limite + POR_PAGINA)}>
              Mostrar mais ({filtrados.length - limite} restantes)
            </button>
          )}
        </div>
      )}

      {editando && (
        <ProdutoForm
          produto={editando === 'novo' ? null : produtos.find((p) => p.id === editando.id) || editando}
          produtos={produtos}
          recarregar={carregarProdutos}
          sugestaoCodigo={sugestaoCodigo}
          toasts={toasts}
          aoFechar={fechar}
          aoSalvar={salvo}
        />
      )}
      {historico && (
        <Historico
          produto={produtos.find((p) => p.id === historico.id) || historico}
          produtos={produtos}
          toasts={toasts}
          aoFechar={() => setHistorico(null)}
          aoEditar={
            admin
              ? () => {
                  setEditando(historico)
                  setHistorico(null)
                }
              : null
          }
        />
      )}
      {assistente && <Assistente produtos={produtos} aoFechar={() => setAssistente(false)} />}
      {consultaPlaca && (
        <ConsultaPlaca
          toasts={toasts}
          aoFechar={() => setConsultaPlaca(false)}
          aoBuscarPecas={(t) => {
            setBusca(t)
            setLimite(POR_PAGINA)
            setConsultaPlaca(false)
          }}
        />
      )}
      {etiquetas && <Etiquetas produtos={produtos} iniciais={etiquetas} aoFechar={() => setEtiquetas(null)} />}
      {importando && <Importar produtos={produtos} toasts={toasts} aoFechar={fechar} aoSalvar={salvo} />}
    </section>
  )
}
