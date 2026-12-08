/*
 * Financeiro.jsx
 * ==============
 * FINANCEIRO (só admin): lucro de verdade = vendas − custo das peças − despesas da loja.
 * - Escolha o mês pelas setas; os gráficos mostram os 12 meses terminando nele.
 * - Despesas (tabela despesas), DESPESAS FIXAS (despesas_fixas, lançadas todo mês pelo botão
 *   "Lançar fixas do mês" → função lancar_despesas_fixas() no v5 .sql) e CATEGORIAS (despesa_categorias).
 * - Ponto de equilíbrio = despesas ÷ margem bruta.
 * - Cartões CONTAS A RECEBER / A PAGAR / DIFERENÇA (components/PosicaoContas.jsx).
 * - Botão RELATÓRIO PDF: semana, mês ou período livre (components/RelatorioPDF.jsx).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../supabase.js'
import Modal from '../components/Modal.jsx'
import PosicaoContas from '../components/PosicaoContas.jsx'
import RelatorioPDF from '../components/RelatorioPDF.jsx'
import { BarrasAgrupadas, BarrasComSinal, BarrasHorizontais, COR } from '../components/Graficos.jsx'
import { moeda, lerNumero, plural, gerarCSV, baixarArquivo } from '../util.js'

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

const chaveMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const somaMes = (chave, n) => { const [a, m] = chave.split('-').map(Number); return chaveMes(new Date(a, m - 1 + n, 1)) }
const nomeMes = (chave) => { const [a, m] = chave.split('-').map(Number); return `${MESES_LONGOS[m - 1]} de ${a}` }
const rotuloMes = (chave) => { const [a, m] = chave.split('-').map(Number); return `${MESES[m - 1]}/${String(a).slice(2)}` }
const dataLocal = (iso) => { const x = new Date(iso); return chaveMes(x) }
const dataBR = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '')
const inteiro = (v) => (v < 0 ? '−' : '') + 'R$ ' + Math.round(Math.abs(v)).toLocaleString('pt-BR')
const pct = (v) => (Number.isFinite(v) ? (v * 100).toFixed(1).replace('.', ',') + '%' : '—')

export default function Financeiro({ toasts, irPara }) {
  const [mes, setMes] = useState(() => chaveMes(new Date()))
  const [vendas, setVendas] = useState(null)
  const [despesas, setDespesas] = useState(null)
  const [categorias, setCategorias] = useState([])
  const [fixas, setFixas] = useState([])
  const [editando, setEditando] = useState(null)    // despesa | 'nova'
  const [gerenciar, setGerenciar] = useState(null)  // 'fixas' | 'categorias'
  const [relatorio, setRelatorio] = useState(false)

  const inicio12 = somaMes(mes, -11)
  const fimExcl = somaMes(mes, 1)

  const carregar = useCallback(async () => {
    try {
      const [v, d, c, f] = await Promise.all([
        buscarTudo(() => supabase.from('vendas').select('criado_em, total, venda_itens(quantidade, custo_unitario)')
          .eq('status', 'concluida').gte('criado_em', new Date(inicio12 + '-01T00:00:00').toISOString())
          .lt('criado_em', new Date(fimExcl + '-01T00:00:00').toISOString())),
        buscarTudo(() => supabase.from('despesas').select('*').gte('data', inicio12 + '-01').lt('data', fimExcl + '-01').order('data')),
        supabase.from('despesa_categorias').select('*').order('ordem').order('nome'),
        supabase.from('despesas_fixas').select('*').order('descricao'),
      ])
      if (c.error) throw c.error
      setVendas(v); setDespesas(d); setCategorias(c.data || []); setFixas(f.data || [])
    } catch (e) { toasts.erro(mensagemErro(e)); setVendas([]); setDespesas([]) }
  }, [inicio12, fimExcl, toasts])
  useEffect(() => { carregar() }, [carregar])

  // ---- números por mês (12 meses terminando no mês escolhido)
  const meses = useMemo(() => {
    const m = {}
    for (let i = 0; i < 12; i++) {
      const k = somaMes(inicio12, i)
      m[k] = { chave: k, rotulo: rotuloMes(k), rotuloLongo: nomeMes(k), atual: k === mes, vendas: 0, cmv: 0, despesas: 0, nVendas: 0 }
    }
    ;(vendas || []).forEach((v) => {
      const k = dataLocal(v.criado_em)
      if (!m[k]) return
      m[k].vendas += Number(v.total); m[k].nVendas++
      v.venda_itens.forEach((i) => { m[k].cmv += Number(i.quantidade) * Number(i.custo_unitario) })
    })
    ;(despesas || []).forEach((d) => { const k = d.data.slice(0, 7); if (m[k]) m[k].despesas += Number(d.valor) })
    return Object.values(m).map((x) => ({
      ...x, lucroBruto: x.vendas - x.cmv, gastos: x.cmv + x.despesas, lucroLiquido: x.vendas - x.cmv - x.despesas,
    }))
  }, [vendas, despesas, inicio12, mes])

  const atual = meses[meses.length - 1]
  const anterior = meses[meses.length - 2]
  const despesasMes = (despesas || []).filter((d) => d.data.slice(0, 7) === mes)
  const aPagar = despesasMes.filter((d) => !d.pago).reduce((s, d) => s + Number(d.valor), 0)
  const margemBruta = atual && atual.vendas ? atual.lucroBruto / atual.vendas : NaN
  const pontoEquilibrio = atual && margemBruta > 0 ? atual.despesas / margemBruta : NaN
  const porCategoria = useMemo(() => {
    const m = {}
    despesasMes.forEach((d) => { m[d.categoria] = (m[d.categoria] || 0) + Number(d.valor) })
    return Object.entries(m).map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor)
  }, [despesasMes])
  const fixasFaltando = fixas.filter((f) => f.ativo && !despesasMes.some((d) => d.fixa_id === f.id))

  async function lancarFixas() {
    const { data, error } = await supabase.rpc('lancar_despesas_fixas', { p_mes: mes + '-01' })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(data ? `${plural(data, 'despesa fixa lançada', 'despesas fixas lançadas')} em ${nomeMes(mes)}.` : 'As despesas fixas deste mês já estavam lançadas.')
    carregar()
  }
  async function marcarPago(d) {
    const pago = !d.pago
    const hoje = new Date(); hoje.setMinutes(hoje.getMinutes() - hoje.getTimezoneOffset())
    const { error } = await supabase.from('despesas').update({ pago, pago_em: pago ? hoje.toISOString().slice(0, 10) : null }).eq('id', d.id)
    if (error) return toasts.erro(mensagemErro(error))
    carregar()
  }
  function exportar() {
    baixarArquivo(gerarCSV(meses, [
      { titulo: 'mes', valor: (x) => x.rotuloLongo },
      { titulo: 'vendas', valor: (x) => x.vendas.toFixed(2).replace('.', ',') },
      { titulo: 'custo das pecas', valor: (x) => x.cmv.toFixed(2).replace('.', ',') },
      { titulo: 'lucro bruto', valor: (x) => x.lucroBruto.toFixed(2).replace('.', ',') },
      { titulo: 'despesas', valor: (x) => x.despesas.toFixed(2).replace('.', ',') },
      { titulo: 'lucro liquido', valor: (x) => x.lucroLiquido.toFixed(2).replace('.', ',') },
    ]), `financeiro-${inicio12}-a-${mes}.csv`)
  }

  const variacao = (a, b) => (b ? (a - b) / Math.abs(b) : null)
  const Var = ({ a, b, inverso }) => {
    const v = variacao(a, b)
    // não mostra % quando a comparação não faz sentido (lucro virou prejuízo, ou base muito pequena)
    if (v === null || !Number.isFinite(v) || Math.sign(a) !== Math.sign(b) || Math.abs(v) > 5) return null
    const bom = inverso ? v <= 0 : v >= 0
    return <small className={'variacao ' + (bom ? 'bom' : 'ruim')}>{v >= 0 ? '▲' : '▼'} {Math.abs(v * 100).toFixed(0)}% vs mês anterior</small>
  }

  return (
    <section>
      <header className="topo-pagina">
        <div><h1>Financeiro</h1><p className="sub-titulo">Vendas, custos, despesas da loja e lucro de verdade</p></div>
        <div className="botoes-topo seletor-mes">
          <button className="btn primario" onClick={() => setRelatorio(true)}>Relatório PDF</button>
          <button className="btn" onClick={() => setMes(somaMes(mes, -1))} aria-label="Mês anterior">‹</button>
          <strong>{nomeMes(mes)}</strong>
          <button className="btn" onClick={() => setMes(somaMes(mes, 1))} aria-label="Próximo mês">›</button>
        </div>
      </header>

      <PosicaoContas toasts={toasts} irPara={irPara} versao={despesas} />

      {!vendas || !despesas ? <p>Carregando…</p> : (
        <>
          <div className="cards">
            <div className="card"><small>Vendas</small><strong>{moeda(atual.vendas)}</strong>
              <span>{plural(atual.nVendas, 'venda', 'vendas')}</span><Var a={atual.vendas} b={anterior.vendas} /></div>
            <div className="card"><small>Lucro bruto</small><strong>{moeda(atual.lucroBruto)}</strong>
              <span>vendas − custo das peças ({moeda(atual.cmv)}) · margem {pct(margemBruta)}</span></div>
            <div className="card"><small>Despesas da loja</small><strong>{moeda(atual.despesas)}</strong>
              <span>{aPagar > 0 ? `${moeda(aPagar)} ainda a pagar` : 'tudo pago'}</span><Var a={atual.despesas} b={anterior.despesas} inverso /></div>
            <div className={'card ' + (atual.lucroLiquido >= 0 ? 'alerta-ok' : 'alerta-ruim')}><small>Lucro líquido</small>
              <strong>{atual.lucroLiquido < 0 ? '− ' : ''}{moeda(Math.abs(atual.lucroLiquido))}</strong>
              <span>{atual.lucroLiquido >= 0 ? 'sobrou' : 'prejuízo'} · margem {pct(atual.vendas ? atual.lucroLiquido / atual.vendas : NaN)}</span>
              <Var a={atual.lucroLiquido} b={anterior.lucroLiquido} /></div>
          </div>

          {Number.isFinite(pontoEquilibrio) && atual.despesas > 0 && (
            <p className="caixa-info">
              <b>Ponto de equilíbrio:</b> com a margem atual ({pct(margemBruta)}), a loja precisa vender
              <b> {moeda(pontoEquilibrio)}</b> no mês só para pagar as despesas.{' '}
              {atual.vendas >= pontoEquilibrio
                ? <>Neste mês já passou do ponto em <b>{moeda(atual.vendas - pontoEquilibrio)}</b>.</>
                : <>Faltam <b>{moeda(pontoEquilibrio - atual.vendas)}</b> em vendas.</>}
            </p>
          )}

          <div className="duas-colunas">
            <div className="bloco">
              <h2>Vendas × gastos (12 meses)</h2>
              <p className="dica">Gastos = custo das peças vendidas + despesas da loja.</p>
              <BarrasAgrupadas dados={meses} series={[
                { chave: 'vendas', nome: 'Vendas', cor: COR.vendas },
                { chave: 'gastos', nome: 'Gastos', cor: COR.gastos },
              ]} />
            </div>
            <div className="bloco">
              <h2>Lucro líquido por mês</h2>
              <p className="dica">O que sobrou depois de pagar as peças e as despesas.</p>
              <BarrasComSinal dados={meses} chave="lucroLiquido" nome="Lucro líquido" />
            </div>
          </div>

          <div className="duas-colunas colunas-fin">
            <div className="bloco">
              <h2>Despesas de {MESES_LONGOS[Number(mes.slice(5)) - 1].toLowerCase()} por categoria</h2>
              <BarrasHorizontais itens={porCategoria} total={atual.despesas} />
            </div>
            <div className="bloco">
              <h2>Mês a mês</h2>
              <div className="tabela-rolagem">
                <table className="tabela compacta">
                  <thead><tr><th>Mês</th><th className="num">Vendas</th><th className="num">Custo peças</th><th className="num">Despesas</th><th className="num">Lucro</th></tr></thead>
                  <tbody>
                    {[...meses].reverse().map((x) => (
                      <tr key={x.chave} className={x.atual ? 'linha-atual' : ''}>
                        <td>{x.rotulo}</td><td className="num">{inteiro(x.vendas)}</td><td className="num">{inteiro(x.cmv)}</td>
                        <td className="num">{inteiro(x.despesas)}</td>
                        <td className={'num ' + (x.lucroLiquido < 0 ? 'txt-erro' : '')}><b>{inteiro(x.lucroLiquido)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="btn mini mt" onClick={exportar}>Exportar CSV</button>
            </div>
          </div>

          <div className="bloco">
            <div className="titulo-com-botoes">
              <h2>Despesas de {nomeMes(mes).toLowerCase()}</h2>
              <div className="botoes-topo">
                <button className="btn" onClick={() => setGerenciar('categorias')}>Categorias</button>
                <button className="btn" onClick={() => setGerenciar('fixas')}>Despesas fixas ({fixas.filter((f) => f.ativo).length})</button>
                {fixasFaltando.length > 0 && (
                  <button className="btn" onClick={lancarFixas}>Lançar {plural(fixasFaltando.length, 'fixa', 'fixas')} do mês</button>
                )}
                <button className="btn primario" onClick={() => setEditando('nova')}>+ Despesa</button>
              </div>
            </div>
            {despesasMes.length === 0 ? (
              <div className="vazio">
                Nenhuma despesa neste mês.{' '}
                {fixas.length ? 'Use “Lançar fixas do mês” ou ' : 'Cadastre suas despesas fixas (salários, aluguel, luz…) em “Despesas fixas” ou '}
                clique em <b>+ Despesa</b>.
              </div>
            ) : (
              <div className="tabela-rolagem">
                <table className="tabela">
                  <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th>Pago</th><th></th></tr></thead>
                  <tbody>
                    {despesasMes.map((d) => (
                      <tr key={d.id}>
                        <td data-r="Data">{dataBR(d.data)}</td>
                        <td data-r="Descrição" className="col-desc">{d.descricao}{d.fixa_id && <span className="cat">fixa</span>}{d.observacao && <small className="sub">{d.observacao}</small>}</td>
                        <td data-r="Categoria">{d.categoria}</td>
                        <td data-r="Valor" className="num"><b>{moeda(d.valor)}</b></td>
                        <td data-r="Pago">
                          <label className="check"><input type="checkbox" checked={d.pago} onChange={() => marcarPago(d)} /> {d.pago ? `pago${d.pago_em ? ' ' + dataBR(d.pago_em) : ''}` : 'a pagar'}</label>
                        </td>
                        <td className="acoes"><button className="btn mini" onClick={() => setEditando(d)}>Editar</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {editando && (
        <DespesaForm despesa={editando === 'nova' ? null : editando} mes={mes} categorias={categorias} toasts={toasts}
          aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar() }} />
      )}
      {gerenciar === 'fixas' && <DespesasFixas fixas={fixas} categorias={categorias} toasts={toasts} aoFechar={() => setGerenciar(null)} recarregar={carregar} />}
      {relatorio && <RelatorioPDF toasts={toasts} mes={mes} aoFechar={() => setRelatorio(false)} />}
      {gerenciar === 'categorias' && <Categorias categorias={categorias} toasts={toasts} aoFechar={() => setGerenciar(null)} recarregar={carregar} />}
    </section>
  )
}

function SeletorCategoria({ valor, aoMudar, categorias }) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} required>
      <option value="">Escolha…</option>
      {categorias.filter((c) => c.ativo || c.nome === valor).map((c) => <option key={c.id} value={c.nome}>{c.nome}</option>)}
      {valor && !categorias.some((c) => c.nome === valor) && <option value={valor}>{valor}</option>}
    </select>
  )
}

function DespesaForm({ despesa, mes, categorias, toasts, aoFechar, aoSalvar }) {
  const hoje = (() => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) })()
  const [f, setF] = useState(() => ({
    descricao: despesa?.descricao || '', categoria: despesa?.categoria || '',
    valor: despesa ? Number(despesa.valor).toFixed(2).replace('.', ',') : '',
    data: despesa?.data || (hoje.slice(0, 7) === mes ? hoje : mes + '-01'),
    pago: despesa?.pago ?? false, observacao: despesa?.observacao || '',
  }))
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(e) {
    e.preventDefault()
    const valor = lerNumero(f.valor)
    if (!(valor >= 0)) return toasts.erro('Valor inválido.')
    setSalvando(true)
    const dados = {
      descricao: f.descricao.trim(), categoria: f.categoria, valor, data: f.data, pago: f.pago,
      pago_em: f.pago ? (despesa?.pago_em || hoje) : null, observacao: f.observacao.trim() || null,
    }
    const { error } = despesa
      ? await supabase.from('despesas').update(dados).eq('id', despesa.id)
      : await supabase.from('despesas').insert(dados)
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(despesa ? 'Despesa atualizada.' : 'Despesa lançada.')
    aoSalvar()
  }
  async function excluir() {
    if (!confirm(`Excluir a despesa “${despesa.descricao}”?`)) return
    const { error } = await supabase.from('despesas').delete().eq('id', despesa.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Despesa excluída.'); aoSalvar()
  }

  return (
    <Modal titulo={despesa ? 'Editar despesa' : 'Nova despesa'} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>Descrição *<input value={f.descricao} onChange={set('descricao')} required autoFocus placeholder="ex.: Conta de luz de novembro" /></label>
        <div className="linha-form">
          <label>Categoria *<SeletorCategoria valor={f.categoria} aoMudar={(v) => setF({ ...f, categoria: v })} categorias={categorias} /></label>
          <label>Valor (R$) *<input inputMode="decimal" value={f.valor} onChange={set('valor')} required placeholder="0,00" /></label>
        </div>
        <div className="linha-form">
          <label>Data / vencimento *<input type="date" value={f.data} onChange={set('data')} required /></label>
          <label className="check alinhado"><input type="checkbox" checked={f.pago} onChange={set('pago')} /> Já está pago</label>
        </div>
        <label>Observação<input value={f.observacao} onChange={set('observacao')} /></label>
        <div className="acoes-form">
          {despesa && <button type="button" className="btn perigo" onClick={excluir}>Excluir</button>}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}

function DespesasFixas({ fixas, categorias, toasts, aoFechar, recarregar }) {
  const vazio = { descricao: '', categoria: '', valor: '', dia: '5' }
  const [nova, setNova] = useState(vazio)
  const total = fixas.filter((f) => f.ativo).reduce((s, f) => s + Number(f.valor), 0)

  async function adicionar(e) {
    e.preventDefault()
    const valor = lerNumero(nova.valor), dia = parseInt(nova.dia, 10)
    if (!(valor >= 0) || !(dia >= 1 && dia <= 31)) return toasts.erro('Confira o valor e o dia (1 a 31).')
    const { error } = await supabase.from('despesas_fixas').insert({ descricao: nova.descricao.trim(), categoria: nova.categoria, valor, dia })
    if (error) return toasts.erro(mensagemErro(error))
    setNova(vazio); recarregar()
  }
  async function alterar(f, mud) {
    const { error } = await supabase.from('despesas_fixas').update(mud).eq('id', f.id)
    if (error) return toasts.erro(mensagemErro(error))
    recarregar()
  }
  async function excluir(f) {
    if (!confirm(`Excluir a despesa fixa “${f.descricao}”? As despesas já lançadas continuam.`)) return
    const { error } = await supabase.from('despesas_fixas').delete().eq('id', f.id)
    if (error) return toasts.erro(mensagemErro(error))
    recarregar()
  }

  return (
    <Modal titulo="Despesas fixas (todo mês)" aoFechar={aoFechar} largo>
      <p className="dica">
        Cadastre aqui o que se repete todo mês: salários, aluguel, luz, água, internet, contador… Depois, em cada mês,
        clique em <b>Lançar fixas do mês</b> e elas entram de uma vez. Para contas que mudam de valor (luz, água),
        coloque uma média e ajuste o valor quando a conta chegar.
      </p>
      {fixas.length > 0 && (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th className="num">Dia</th><th>Ativa</th><th></th></tr></thead>
            <tbody>
              {fixas.map((f) => (
                <tr key={f.id} className={!f.ativo ? 'inativo' : ''}>
                  <td>{f.descricao}</td><td>{f.categoria}</td>
                  <td className="num"><input className="inline num-input" defaultValue={Number(f.valor).toFixed(2).replace('.', ',')}
                    onBlur={(e) => { const v = lerNumero(e.target.value); if (v >= 0 && v !== Number(f.valor)) alterar(f, { valor: v }) }} /></td>
                  <td className="num">{f.dia}</td>
                  <td><input type="checkbox" checked={f.ativo} onChange={() => alterar(f, { ativo: !f.ativo })} /></td>
                  <td className="acoes"><button className="btn mini perigo" onClick={() => excluir(f)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="dica">Total das fixas ativas: <b>{moeda(total)}</b> por mês.</p>
      <form className="linha-form quatro add-fixa" onSubmit={adicionar}>
        <input placeholder="Descrição (ex.: Salário João)" value={nova.descricao} onChange={(e) => setNova({ ...nova, descricao: e.target.value })} required />
        <SeletorCategoria valor={nova.categoria} aoMudar={(v) => setNova({ ...nova, categoria: v })} categorias={categorias} />
        <input placeholder="Valor" inputMode="decimal" value={nova.valor} onChange={(e) => setNova({ ...nova, valor: e.target.value })} required />
        <div className="campo-com-botao">
          <input placeholder="Dia" inputMode="numeric" value={nova.dia} onChange={(e) => setNova({ ...nova, dia: e.target.value.replace(/\D/g, '') })} />
          <button className="btn primario">Adicionar</button>
        </div>
      </form>
    </Modal>
  )
}

function Categorias({ categorias, toasts, aoFechar, recarregar }) {
  const [nome, setNome] = useState('')
  async function adicionar(e) {
    e.preventDefault()
    const { error } = await supabase.from('despesa_categorias').insert({ nome: nome.trim() })
    if (error) return toasts.erro(error.code === '23505' ? 'Essa categoria já existe.' : mensagemErro(error))
    setNome(''); recarregar()
  }
  async function alternar(c) {
    const { error } = await supabase.from('despesa_categorias').update({ ativo: !c.ativo }).eq('id', c.id)
    if (error) return toasts.erro(mensagemErro(error))
    recarregar()
  }
  return (
    <Modal titulo="Categorias de despesa" aoFechar={aoFechar}>
      <p className="dica">Crie as categorias do seu jeito. Desativar uma categoria só tira ela da lista de escolha — as despesas antigas continuam.</p>
      <ul className="lista">
        {categorias.map((c) => (
          <li key={c.id} className={!c.ativo ? 'inativo' : ''}>
            <div>{c.nome}</div>
            <button className="btn mini" onClick={() => alternar(c)}>{c.ativo ? 'Desativar' : 'Ativar'}</button>
          </li>
        ))}
      </ul>
      <form className="campo-com-botao mt" onSubmit={adicionar}>
        <input className="inline" placeholder="Nova categoria (ex.: Marketing)" value={nome} onChange={(e) => setNome(e.target.value)} required />
        <button className="btn primario">Adicionar</button>
      </form>
    </Modal>
  )
}
