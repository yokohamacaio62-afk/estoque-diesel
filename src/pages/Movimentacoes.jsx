/*
 * Movimentacoes.jsx
 * =================
 * MOVIMENTAÇÕES: histórico de todas as entradas, saídas e ajustes de estoque,
 * com filtros por data, tipo e texto, e exportação CSV. Não dá para editar nem apagar
 * movimentações (regra do banco) — para corrigir, faça uma movimentação contrária ou um ajuste.
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { qtd, quando, moeda, normalizar, gerarCSV, baixarArquivo, NOME_TIPO, plural } from '../lib/util.js'

const diaISO = (d) => {
  const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 10)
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
    const fim = new Date(ate + 'T00:00:00'); fim.setDate(fim.getDate() + 1)
    buscarTudo(() => {
      let q = supabase
        .from('movimentacoes')
        .select('*, produtos(codigo, descricao, unidade, preco_venda), perfis(nome)')
        .gte('criado_em', inicio.toISOString())
        .lt('criado_em', fim.toISOString())
        .order('criado_em', { ascending: false })
      if (tipo) q = q.eq('tipo', tipo)
      return q
    })
      .then((d) => ativo && setLinhas(d))
      .catch((e) => { toasts.erro(mensagemErro(e)); ativo && setLinhas([]) })
    return () => { ativo = false }
  }, [de, ate, tipo, toasts, versaoMov])

  const filtradas = useMemo(() => {
    if (!linhas) return []
    const t = normalizar(busca).trim()
    if (!t) return linhas
    return linhas.filter((m) =>
      normalizar([m.produtos?.codigo, m.produtos?.descricao, m.documento, m.cliente_fornecedor,
        m.observacao, m.perfis?.nome].join(' ')).includes(t))
  }, [linhas, busca])

  const totais = useMemo(() => {
    const r = { entrada: 0, saida: 0, ajuste: 0, valorSaida: 0 }
    filtradas.forEach((m) => {
      r[m.tipo]++
      if (m.tipo === 'saida') r.valorSaida += Number(m.quantidade) * Number(m.produtos?.preco_venda || 0)
    })
    return r
  }, [filtradas])

  function exportar() {
    const cols = [
      { titulo: 'data', valor: (m) => quando(m.criado_em) },
      { titulo: 'tipo', valor: (m) => NOME_TIPO[m.tipo] },
      { titulo: 'codigo', valor: (m) => m.produtos?.codigo },
      { titulo: 'descricao', valor: (m) => m.produtos?.descricao },
      { titulo: 'quantidade', valor: (m) => String(m.quantidade).replace('.', ',') },
      { titulo: 'estoque antes', valor: (m) => String(m.estoque_anterior).replace('.', ',') },
      { titulo: 'estoque depois', valor: (m) => String(m.estoque_posterior).replace('.', ',') },
      ...(admin ? [{ titulo: 'custo unitario', valor: (m) => (m.custo_unitario ?? '').toString().replace('.', ',') }] : []),
      { titulo: 'documento', valor: (m) => m.documento },
      { titulo: 'cliente/fornecedor', valor: (m) => m.cliente_fornecedor },
      { titulo: 'observacao', valor: (m) => m.observacao },
      { titulo: 'usuario', valor: (m) => m.perfis?.nome },
    ]
    baixarArquivo(gerarCSV(filtradas, cols), `movimentacoes-${de}-a-${ate}.csv`)
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Movimentações</h1>
          <p className="sub-titulo">
            {plural(filtradas.length, 'registro', 'registros')} · {plural(totais.entrada, 'entrada', 'entradas')} · {plural(totais.saida, 'saída', 'saídas')} · {plural(totais.ajuste, 'ajuste', 'ajustes')}
            {totais.saida > 0 && <> · saídas ≈ {moeda(totais.valorSaida)} (preço de venda)</>}
          </p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!filtradas.length}>Exportar CSV</button>
        </div>
      </header>

      <div className="filtros">
        <label className="campo-data">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo-data">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          <option value="entrada">Entradas</option>
          <option value="saida">Saídas</option>
          <option value="ajuste">Ajustes</option>
        </select>
        <input className="busca" type="search" placeholder="Filtrar por peça, NF, cliente, funcionário…"
          value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {!linhas ? <p>Carregando…</p> : filtradas.length === 0 ? (
        <div className="vazio">Nenhuma movimentação nesse período.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Data</th><th>Tipo</th><th>Peça</th><th className="num">Qtd</th>
                <th className="num">Saldo</th><th>Documento</th><th>Cliente / fornecedor</th><th>Usuário</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((m) => (
                <tr key={m.id}>
                  <td data-r="Data">{quando(m.criado_em)}</td>
                  <td data-r="Tipo"><span className={'tag ' + m.tipo}>{NOME_TIPO[m.tipo]}</span></td>
                  <td data-r="Peça" className="col-desc">
                    <span className="codigo">{m.produtos?.codigo}</span> {m.produtos?.descricao}
                  </td>
                  <td data-r="Qtd" className="num mono">
                    {m.tipo === 'saida' ? '−' : m.tipo === 'entrada' ? '+' : '='}{qtd(m.quantidade)}
                  </td>
                  <td data-r="Saldo" className="num">{qtd(m.estoque_anterior)} → <b>{qtd(m.estoque_posterior)}</b></td>
                  <td data-r="Documento">{m.documento}</td>
                  <td data-r="Cliente">
                    {m.cliente_fornecedor}
                    {m.observacao && <small className="sub">{m.observacao}</small>}
                  </td>
                  <td data-r="Usuário">{m.perfis?.nome || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
