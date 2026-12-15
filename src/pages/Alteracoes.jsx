/*
 * Alteracoes.jsx
 * ==============
 * HISTÓRICO DE ALTERAÇÕES (só administrador): quem mudou preço, custo, limite de crédito,
 * liberação a prazo, saldo inicial de banco, papel da equipe… quando, e o valor antes → depois.
 * Também mostra peças, clientes e bancos excluídos.
 * Quem grava é o banco de dados (gatilhos em supabase/migrations/…_v16_historico_alteracoes.sql):
 * não dá para apagar nem editar o histórico pelo sistema.
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { quando, moeda, normalizar, gerarCSV, baixarArquivo, plural, diasAtrasISO, hojeISO, periodoISO, dataCurta } from '../lib/util.js'

export const TABELAS = { produtos: 'Peça', clientes: 'Cliente', contas_bancarias: 'Banco', perfis: 'Equipe', pedido_parcelas: 'Boleto', despesas: 'Despesa' }
export const CAMPOS = {
  codigo: 'Código', descricao: 'Descrição', custo: 'Custo', preco_venda: 'Preço de venda',
  estoque_minimo: 'Estoque mínimo', ativo: 'Ativo', prazo_liberado: 'Venda a prazo liberada',
  prazo_dias: 'Prazo (dias)', limite_credito: 'Limite de crédito', vendedor_id: 'Vendedor',
  nome: 'Nome', saldo_inicial: 'Saldo inicial', saldo_inicial_em: 'Data do saldo inicial',
  padrao: 'Banco padrão', papel: 'Papel', '(excluído)': 'Excluído',
  vencimento: 'Vencimento', valor: 'Valor', pago_em: 'Pago em', valor_pago: 'Valor pago', conta_bancaria_id: 'Banco do pagamento',
  data: 'Data / vencimento', juros: 'Juros', pago_conta_bancaria_id: 'Banco do pagamento',
}
const DINHEIRO = ['custo', 'preco_venda', 'limite_credito', 'saldo_inicial', 'valor', 'valor_pago', 'juros']
const PAPEIS = { admin: 'Administrador', funcionario: 'Funcionário' }

// Mostra o valor guardado (texto) do jeito que a pessoa entende
export function mostrarValor(campo, v, nomes = {}) {
  if (v === null || v === undefined || v === '') return '—'
  if (DINHEIRO.includes(campo)) return moeda(v)
  if (v === 'true') return 'Sim'
  if (v === 'false') return 'Não'
  if (campo === 'vendedor_id') return nomes[v] || 'outro usuário'
  if (campo === 'papel') return PAPEIS[v] || v
  if (['saldo_inicial_em', 'vencimento', 'pago_em', 'data'].includes(campo)) return dataCurta(v)
  if (campo === 'conta_bancaria_id' || campo === 'pago_conta_bancaria_id') return `banco nº ${v}`
  return v
}

export default function Alteracoes({ toasts }) {
  const [de, setDe] = useState(() => diasAtrasISO(30))
  const [ate, setAte] = useState(hojeISO)
  const [tabela, setTabela] = useState('')
  const [busca, setBusca] = useState('')
  const [linhas, setLinhas] = useState(null)
  const [nomes, setNomes] = useState({})     // id do usuário → nome (para "Vendedor")

  useEffect(() => {
    supabase.from('perfis').select('id, nome').then(({ data }) => setNomes(Object.fromEntries((data || []).map((p) => [p.id, p.nome]))))
  }, [])

  useEffect(() => {
    let ativo = true
    setLinhas(null)
    const [ini, fim] = periodoISO(de, ate)
    buscarTudo(() => {
      let q = supabase.from('auditoria').select('*, usuario:perfis(nome)')
        .gte('em', ini).lt('em', fim).order('em', { ascending: false })
      if (tabela) q = q.eq('tabela', tabela)
      return q
    })
      .then((d) => ativo && setLinhas(d))
      .catch((e) => { toasts.erro(mensagemErro(e)); ativo && setLinhas([]) })
    return () => { ativo = false }
  }, [de, ate, tabela, toasts])

  const filtradas = useMemo(() => {
    if (!linhas) return []
    const t = normalizar(busca).trim()
    if (!t) return linhas
    return linhas.filter((a) => normalizar([a.descricao, CAMPOS[a.campo] || a.campo, a.usuario?.nome, a.valor_antigo, a.valor_novo].join(' ')).includes(t))
  }, [linhas, busca])

  function exportar() {
    const cols = [
      { titulo: 'quando', valor: (a) => quando(a.em) },
      { titulo: 'quem', valor: (a) => a.usuario?.nome || 'sistema' },
      { titulo: 'tipo', valor: (a) => TABELAS[a.tabela] || a.tabela },
      { titulo: 'registro', valor: (a) => a.descricao },
      { titulo: 'campo', valor: (a) => CAMPOS[a.campo] || a.campo },
      { titulo: 'antes', valor: (a) => mostrarValor(a.campo, a.valor_antigo, nomes) },
      { titulo: 'depois', valor: (a) => mostrarValor(a.campo, a.valor_novo, nomes) },
    ]
    baixarArquivo(gerarCSV(filtradas, cols), `alteracoes-${de}-a-${ate}.csv`)
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Alterações</h1>
          <p className="sub-titulo">Quem mudou preço, custo, crédito, bancos e equipe — {plural(filtradas.length, 'alteração', 'alterações')}</p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!filtradas.length}>Exportar CSV</button>
        </div>
      </header>

      <div className="filtros">
        <label className="campo-data">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo-data">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <select value={tabela} onChange={(e) => setTabela(e.target.value)} aria-label="Tipo de cadastro">
          <option value="">Tudo</option>
          <option value="produtos">Peças</option>
          <option value="clientes">Clientes</option>
          <option value="contas_bancarias">Bancos</option>
          <option value="perfis">Equipe</option>
          <option value="pedido_parcelas">Boletos</option>
          <option value="despesas">Despesas</option>
        </select>
        <input className="busca" type="search" placeholder="Filtrar por peça, cliente, campo ou funcionário…"
          value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {!linhas ? <p>Carregando…</p> : filtradas.length === 0 ? (
        <div className="vazio">Nenhuma alteração nesse período.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Campo</th><th>Antes</th><th>Depois</th></tr>
            </thead>
            <tbody>
              {filtradas.map((a) => (
                <tr key={a.id}>
                  <td data-r="Quando">{quando(a.em)}</td>
                  <td data-r="Quem">{a.usuario?.nome || <span className="txt-sub">sistema</span>}</td>
                  <td data-r="O quê"><span className="tag">{TABELAS[a.tabela] || a.tabela}</span> {a.descricao}</td>
                  <td data-r="Campo">{a.campo === '(excluído)' ? <b className="txt-erro">Excluído</b> : CAMPOS[a.campo] || a.campo}</td>
                  <td data-r="Antes" className="txt-sub">{a.campo === '(excluído)' ? '' : mostrarValor(a.campo, a.valor_antigo, nomes)}</td>
                  <td data-r="Depois"><b>{a.campo === '(excluído)' ? '' : mostrarValor(a.campo, a.valor_novo, nomes)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
