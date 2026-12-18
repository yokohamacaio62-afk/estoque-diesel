/*
 * Movimentacoes.jsx
 * =================
 * MOVIMENTAÇÕES: histórico de todas as entradas, saídas e ajustes de estoque,
 * com filtros por data, tipo e texto, e exportação CSV. Não dá para editar nem apagar
 * movimentações (regra do banco) — para corrigir, faça uma movimentação contrária ou um ajuste.
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { qtd, moeda, plural } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'
import { normalizar } from '../lib/busca.js'
import { gerarCSV, baixarArquivo } from '../lib/arquivos.js'
import { NOME_TIPO } from '../lib/regras.js'

const diaISO = (dataHora) => {
  const data = new Date(dataHora)
  data.setMinutes(data.getMinutes() - data.getTimezoneOffset())
  return data.toISOString().slice(0, 10)
}

export default function Movimentacoes({ admin, toasts, versaoMov }) {
  const [de, setDe] = useState(() => diaISO(Date.now() - 30 * 864e5))
  const [ate, setAte] = useState(() => diaISO(Date.now()))
  const [tipo, setTipo] = useState('')
  const [busca, setBusca] = useState('')
  const [linhas, setLinhas] = useState(null)

  useEffect(() => {
    let ativo = true
    setLinhas(null)
    const inicio = new Date(de + 'T00:00:00')
    const fim = new Date(ate + 'T00:00:00')
    fim.setDate(fim.getDate() + 1)
    buscarTudo(() => {
      let resposta = supabase
        .from('movimentacoes')
        .select('*, produtos(codigo, descricao, unidade, preco_venda), perfis(nome)')
        .gte('criado_em', inicio.toISOString())
        .lt('criado_em', fim.toISOString())
        .order('criado_em', { ascending: false })
      if (tipo) resposta = resposta.eq('tipo', tipo)
      return resposta
    })
      .then((d) => ativo && setLinhas(d))
      .catch((e) => {
        toasts.erro(mensagemErro(e))
        ativo && setLinhas([])
      })
    return () => {
      ativo = false
    }
  }, [de, ate, tipo, toasts, versaoMov])

  const filtradas = useMemo(() => {
    if (!linhas) return []
    const termo = normalizar(busca).trim()
    if (!termo) return linhas
    return linhas.filter((linha) =>
      normalizar(
        [
          linha.produtos?.codigo,
          linha.produtos?.descricao,
          linha.documento,
          linha.cliente_fornecedor,
          linha.observacao,
          linha.perfis?.nome,
        ].join(' '),
      ).includes(termo),
    )
  }, [linhas, busca])

  const totais = useMemo(() => {
    const contagem = { entrada: 0, saida: 0, ajuste: 0, valorSaida: 0 }
    filtradas.forEach((movimento) => {
      contagem[movimento.tipo]++
      if (movimento.tipo === 'saida')
        contagem.valorSaida += Number(movimento.quantidade) * Number(movimento.produtos?.preco_venda || 0)
    })
    return contagem
  }, [filtradas])

  function exportar() {
    const colunas = [
      { titulo: 'data', valor: (m) => quando(m.criado_em) },
      { titulo: 'tipo', valor: (m) => NOME_TIPO[m.tipo] },
      { titulo: 'codigo', valor: (m) => m.produtos?.codigo },
      { titulo: 'descricao', valor: (m) => m.produtos?.descricao },
      { titulo: 'quantidade', valor: (m) => String(m.quantidade).replace('.', ',') },
      { titulo: 'estoque antes', valor: (m) => String(m.estoque_anterior).replace('.', ',') },
      { titulo: 'estoque depois', valor: (m) => String(m.estoque_posterior).replace('.', ',') },
      ...(admin
        ? [{ titulo: 'custo unitario', valor: (m) => (m.custo_unitario ?? '').toString().replace('.', ',') }]
        : []),
      { titulo: 'documento', valor: (m) => m.documento },
      { titulo: 'cliente/fornecedor', valor: (m) => m.cliente_fornecedor },
      { titulo: 'observacao', valor: (m) => m.observacao },
      { titulo: 'usuario', valor: (m) => m.perfis?.nome },
    ]
    baixarArquivo(gerarCSV(filtradas, colunas), `movimentacoes-${de}-a-${ate}.csv`)
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Movimentações</h1>
          <p className="sub-titulo">
            {plural(filtradas.length, 'registro', 'registros')} · {plural(totais.entrada, 'entrada', 'entradas')} ·{' '}
            {plural(totais.saida, 'saída', 'saídas')} · {plural(totais.ajuste, 'ajuste', 'ajustes')}
            {totais.saida > 0 && <> · saídas ≈ {moeda(totais.valorSaida)} (preço de venda)</>}
          </p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!filtradas.length}>
            Exportar CSV
          </button>
        </div>
      </header>

      <div className="filtros">
        <label className="campo-data">
          De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
        </label>
        <label className="campo-data">
          Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </label>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          <option value="entrada">Entradas</option>
          <option value="saida">Saídas</option>
          <option value="ajuste">Ajustes</option>
        </select>
        <input
          className="busca"
          type="search"
          placeholder="Filtrar por peça, NF, cliente, funcionário…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>

      {!linhas ? (
        <p>Carregando…</p>
      ) : filtradas.length === 0 ? (
        <div className="vazio">Nenhuma movimentação nesse período.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Data</th>
                <th>Tipo</th>
                <th>Peça</th>
                <th className="num">Qtd</th>
                <th className="num">Saldo</th>
                <th>Documento</th>
                <th>Cliente / fornecedor</th>
                <th>Usuário</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((movimento) => (
                <tr key={movimento.id}>
                  <td data-r="Data">{quando(movimento.criado_em)}</td>
                  <td data-r="Tipo">
                    <span className={'tag ' + movimento.tipo}>{NOME_TIPO[movimento.tipo]}</span>
                  </td>
                  <td data-r="Peça" className="col-desc">
                    <span className="codigo">{movimento.produtos?.codigo}</span> {movimento.produtos?.descricao}
                  </td>
                  <td data-r="Qtd" className="num mono">
                    {movimento.tipo === 'saida' ? '−' : movimento.tipo === 'entrada' ? '+' : '='}
                    {qtd(movimento.quantidade)}
                  </td>
                  <td data-r="Saldo" className="num">
                    {qtd(movimento.estoque_anterior)} → <b>{qtd(movimento.estoque_posterior)}</b>
                  </td>
                  <td data-r="Documento">{movimento.documento}</td>
                  <td data-r="Cliente">
                    {movimento.cliente_fornecedor}
                    {movimento.observacao && <small className="sub">{movimento.observacao}</small>}
                  </td>
                  <td data-r="Usuário">{movimento.perfis?.nome || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
