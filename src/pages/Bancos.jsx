/*
 * Bancos.jsx
 * ==========
 * BANCOS / CONTAS que recebem o dinheiro (Bradesco, Mercado Pago, Nubank...). Só administrador.
 * - No Balcão e em Contas a receber, quando o pagamento é PIX, escolhe-se o banco que recebeu.
 * - "Padrão": já vem escolhido no Pix (só um banco pode ser o padrão).
 * - Banco que já recebeu dinheiro não pode ser excluído (para não perder o histórico): desative.
 * - SALDO (v12): saldo inicial + tudo que entrou e saiu depois da data do saldo inicial.
 *   Entradas: Pix das vendas e de contas a receber. Saídas: pedidos de compra pagos.
 *   Lançamentos avulsos (tarifa, depósito, transferência…) no botão "Extrato".
 *   O extrato vem da view extrato_bancario (supabase/v12-saldo-bancos.sql).
 * - Tabela contas_bancarias, criada em supabase/v11-bancos.sql.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../supabase.js'
import { comCache } from '../lib/offline.js'
import Modal from '../components/Modal.jsx'
import { moeda, hojeISO, dataCurta, lerNumero } from '../util.js'

export const TIPOS_BANCO = { banco: 'Banco', carteira: 'Carteira digital', maquininha: 'Maquininha', outro: 'Outro' }

// Lista de bancos ativos para escolher no Pix (padrão primeiro). Usado no Balcão e em Contas a receber.
export function useBancos() {
  const [bancos, setBancos] = useState([])
  useEffect(() => {
    // com cópia guardada: no Pix sem internet ainda dá para escolher o banco
    comCache('bancos', async () => {
      const r = await supabase.from('contas_bancarias').select('id, nome, tipo, padrao').eq('ativo', true)
        .order('padrao', { ascending: false }).order('nome')
      if (r.error) throw r.error
      return r.data || []
    }).then(setBancos).catch(() => setBancos([]))
  }, [])
  return bancos
}

// Saldo atual de cada banco: { banco_id: valor }
export async function carregarSaldos() {
  const [b, e] = await Promise.all([
    supabase.from('contas_bancarias').select('id, saldo_inicial, saldo_inicial_em'),
    buscarTudo(() => supabase.from('extrato_bancario').select('conta_bancaria_id, data, valor')),
  ])
  if (b.error) throw b.error
  const m = {}
  for (const x of b.data || []) m[x.id] = Number(x.saldo_inicial || 0)
  const inicio = Object.fromEntries((b.data || []).map((x) => [x.id, x.saldo_inicial_em]))
  for (const l of e) if (l.data >= (inicio[l.conta_bancaria_id] || '')) m[l.conta_bancaria_id] = (m[l.conta_bancaria_id] || 0) + Number(l.valor)
  return m
}

export default function Bancos({ toasts }) {
  const [lista, setLista] = useState(null)
  const [editando, setEditando] = useState(null) // banco | 'novo'
  const [saldos, setSaldos] = useState({})       // { banco_id: saldo atual }
  const [extrato, setExtrato] = useState(null)   // banco aberto no extrato

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('contas_bancarias').select('*').order('ativo', { ascending: false }).order('nome')
    if (error) { toasts.erro(mensagemErro(error)); setLista([]); return }
    setLista(data || [])
    try { setSaldos(await carregarSaldos()) } catch (e) { toasts.erro(mensagemErro(e)) }
  }, [toasts])
  useEffect(() => { carregar() }, [carregar])

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Bancos</h1>
          <p className="sub-titulo">Saldo de cada conta: entra o Pix das vendas, sai o pagamento dos pedidos de compra</p>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setEditando('novo')}>+ Novo banco</button>
        </div>
      </header>

      {!lista ? <p>Carregando…</p> : lista.length === 0 ? (
        <div className="vazio">Nenhum banco cadastrado. Clique em <b>+ Novo banco</b> (ex.: Bradesco, Mercado Pago).</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Banco / conta</th><th>Tipo</th><th>Detalhes</th><th className="num">Saldo atual</th><th></th></tr></thead>
            <tbody>
              {lista.map((b) => (
                <tr key={b.id} className={!b.ativo ? 'inativo' : ''}>
                  <td data-r="Banco" className="col-desc"><strong>{b.nome}</strong>
                    {b.padrao && <span className="tag entrada">padrão</span>}
                    {!b.ativo && <span className="tag ajuste">desativado</span>}</td>
                  <td data-r="Tipo">{TIPOS_BANCO[b.tipo] || b.tipo}</td>
                  <td data-r="Detalhes" className="txt-sub">{b.detalhes}</td>
                  <td data-r="Saldo" className={'num' + ((saldos[b.id] || 0) < 0 ? ' txt-erro' : '')}><b>{moeda(saldos[b.id] || 0)}</b></td>
                  <td className="acoes">
                    <button className="btn mini primario" onClick={() => setExtrato(b)}>Extrato</button>
                    <button className="btn mini" onClick={() => setEditando(b)}>Editar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lista && lista.length > 0 && (
        <p className="dica">Saldo total: <b>{moeda(lista.filter((b) => b.ativo).reduce((s, b) => s + (saldos[b.id] || 0), 0))}</b>.
          O saldo só bate com o do banco se tudo for lançado aqui — confira de vez em quando e use “Extrato › + Lançamento” para acertar.</p>
      )}

      {extrato && <Extrato banco={extrato} toasts={toasts} aoFechar={() => setExtrato(null)} aoMudar={carregar} />}

      {editando && (
        <BancoForm banco={editando === 'novo' ? null : editando} toasts={toasts}
          aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar() }} />
      )}
    </section>
  )
}

function BancoForm({ banco, toasts, aoFechar, aoSalvar }) {
  const novo = !banco
  const [f, setF] = useState({
    nome: banco?.nome ?? '', tipo: banco?.tipo ?? 'banco', detalhes: banco?.detalhes ?? '',
    padrao: banco?.padrao ?? false, ativo: banco?.ativo ?? true,
    saldo_inicial: banco ? String(banco.saldo_inicial ?? 0).replace('.', ',') : '',
    saldo_inicial_em: banco?.saldo_inicial_em ?? hojeISO(),
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(e) {
    e.preventDefault()
    if (!f.nome.trim()) return toasts.erro('Informe o nome do banco.')
    const saldoIni = String(f.saldo_inicial).trim() === '' ? 0 : lerNumero(f.saldo_inicial)
    if (!Number.isFinite(saldoIni)) return toasts.erro('Saldo inicial inválido.')
    if (!f.saldo_inicial_em) return toasts.erro('Informe a data do saldo inicial.')
    setSalvando(true)
    // Só um banco pode ser o padrão: tira o padrão dos outros antes
    if (f.padrao && f.ativo) {
      const r = await supabase.from('contas_bancarias').update({ padrao: false }).eq('padrao', true).neq('id', banco?.id ?? 0)
      if (r.error) { setSalvando(false); return toasts.erro(mensagemErro(r.error)) }
    }
    const dados = {
      nome: f.nome.trim(), tipo: f.tipo, detalhes: f.detalhes.trim() || null,
      padrao: f.padrao && f.ativo, ativo: f.ativo,
      saldo_inicial: Math.round(saldoIni * 100) / 100, saldo_inicial_em: f.saldo_inicial_em,
    }
    const r = novo
      ? await supabase.from('contas_bancarias').insert(dados)
      : await supabase.from('contas_bancarias').update(dados).eq('id', banco.id)
    setSalvando(false)
    if (r.error) return toasts.erro(r.error.code === '23505' ? 'Já existe um banco com esse nome.' : mensagemErro(r.error))
    toasts.ok(novo ? 'Banco cadastrado.' : 'Banco atualizado.')
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir o banco ${banco.nome}?`)) return
    const { error } = await supabase.from('contas_bancarias').delete().eq('id', banco.id)
    if (error) {
      return toasts.erro(error.code === '23503'
        ? 'Este banco já recebeu pagamentos e não pode ser excluído. Desmarque "Ativo" para escondê-lo.'
        : mensagemErro(error))
    }
    toasts.ok('Banco excluído.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Novo banco' : `Editar ${banco.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>Nome *<input value={f.nome} onChange={set('nome')} autoFocus required placeholder="ex.: Bradesco, Mercado Pago" /></label>
          <label>Tipo
            <select value={f.tipo} onChange={set('tipo')}>
              {Object.entries(TIPOS_BANCO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </label>
        </div>
        <label>Detalhes<input value={f.detalhes} onChange={set('detalhes')} placeholder="agência/conta, chave Pix… (opcional)" /></label>
        <div className="linha-form">
          <label>Saldo inicial (R$)<input inputMode="decimal" value={f.saldo_inicial} onChange={set('saldo_inicial')} placeholder="o que tem hoje na conta" /></label>
          <label>Data do saldo inicial<input type="date" value={f.saldo_inicial_em} onChange={set('saldo_inicial_em')} /></label>
        </div>
        <p className="dica">O saldo atual = saldo inicial + tudo que entrou e saiu <b>a partir dessa data</b>.</p>
        <label className="check"><input type="checkbox" checked={f.padrao} onChange={set('padrao')} disabled={!f.ativo} /> Padrão (já vem escolhido no Pix)</label>
        {!novo && <label className="check"><input type="checkbox" checked={f.ativo} onChange={set('ativo')} /> Ativo</label>}
        <div className="acoes-form">
          {!novo && <button type="button" className="btn perigo" onClick={excluir}>Excluir</button>}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}

// Extrato do banco: movimentos desde o saldo inicial, com saldo linha a linha, e lançamentos avulsos.
const ORIGENS = { venda: 'Venda (Pix)', recebimento: 'Conta a receber (Pix)', pedido: 'Pedido de compra', lancamento: 'Lançamento' }

function Extrato({ banco, toasts, aoFechar, aoMudar }) {
  const [movs, setMovs] = useState(null)
  const [lancando, setLancando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const l = await buscarTudo(() => supabase.from('extrato_bancario').select('*')
        .eq('conta_bancaria_id', banco.id).gte('data', banco.saldo_inicial_em).order('data').order('origem'))
      setMovs(l)
    } catch (e) { toasts.erro(mensagemErro(e)); setMovs([]) }
  }, [banco.id, banco.saldo_inicial_em, toasts])
  useEffect(() => { carregar() }, [carregar])

  // saldo linha a linha (do mais antigo ao mais novo); mostra o mais novo em cima
  let saldo = Number(banco.saldo_inicial || 0)
  const linhas = (movs || []).map((m) => ({ ...m, saldo: (saldo += Number(m.valor)) })).reverse()

  async function excluir(m) {
    if (!confirm(`Excluir o lançamento "${m.descricao}" de ${moeda(Math.abs(m.valor))}?`)) return
    const { error } = await supabase.from('lancamentos_bancarios').delete().eq('id', m.origem_id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Lançamento excluído.'); carregar(); aoMudar()
  }

  return (
    <Modal titulo={`Extrato — ${banco.nome}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div><small>Saldo inicial ({dataCurta(banco.saldo_inicial_em)})</small><b>{moeda(banco.saldo_inicial)}</b></div>
        <div><small>Entradas</small><b className="txt-ok-escuro">{moeda((movs || []).filter((m) => m.valor > 0).reduce((s, m) => s + Number(m.valor), 0))}</b></div>
        <div><small>Saídas</small><b className="txt-erro">{moeda(-(movs || []).filter((m) => m.valor < 0).reduce((s, m) => s + Number(m.valor), 0))}</b></div>
        <div><small>Saldo atual</small><b>{moeda(saldo)}</b></div>
        <div><button className="btn mini primario" onClick={() => setLancando(true)}>+ Lançamento</button></div>
      </div>
      {!movs ? <p>Carregando…</p> : linhas.length === 0 ? <p className="dica">Nada lançado desde {dataCurta(banco.saldo_inicial_em)}.</p> : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Data</th><th>Descrição</th><th>Origem</th><th className="num">Valor</th><th className="num">Saldo</th><th></th></tr></thead>
            <tbody>
              {linhas.map((m) => (
                <tr key={m.origem + m.origem_id}>
                  <td data-r="Data">{dataCurta(m.data)}</td>
                  <td data-r="Descrição">{m.descricao}</td>
                  <td data-r="Origem" className="txt-sub">{ORIGENS[m.origem] || m.origem}</td>
                  <td data-r="Valor" className={'num ' + (m.valor < 0 ? 'txt-erro' : 'txt-ok-escuro')}>{m.valor < 0 ? '− ' : '+ '}{moeda(Math.abs(m.valor))}</td>
                  <td data-r="Saldo" className="num">{moeda(m.saldo)}</td>
                  <td className="acoes">{m.origem === 'lancamento' && <button className="btn mini perigo" onClick={() => excluir(m)}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lancando && <Lancamento banco={banco} toasts={toasts} aoFechar={() => setLancando(false)}
        aoSalvar={() => { setLancando(false); carregar(); aoMudar() }} />}
    </Modal>
  )
}

function Lancamento({ banco, toasts, aoFechar, aoSalvar }) {
  const [f, setF] = useState({ tipo: 'saida', valor: '', descricao: '', data: hojeISO() })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function salvar(e) {
    e.preventDefault()
    const valor = Math.round(lerNumero(f.valor) * 100) / 100
    if (!(valor > 0)) return toasts.erro('Informe o valor.')
    if (!f.descricao.trim()) return toasts.erro('Descreva o lançamento (ex.: tarifa, depósito).')
    setSalvando(true)
    const { error } = await supabase.from('lancamentos_bancarios').insert({
      conta_bancaria_id: banco.id, tipo: f.tipo, valor, descricao: f.descricao.trim(), data: f.data,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Lançamento salvo.')
    aoSalvar()
  }

  return (
    <Modal titulo={`Lançamento — ${banco.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form tres">
          <label>Tipo
            <select value={f.tipo} onChange={set('tipo')}>
              <option value="saida">Saída (sai do banco)</option>
              <option value="entrada">Entrada (entra no banco)</option>
            </select>
          </label>
          <label>Valor (R$)<input inputMode="decimal" value={f.valor} onChange={set('valor')} autoFocus placeholder="0,00" /></label>
          <label>Data<input type="date" value={f.data} onChange={set('data')} /></label>
        </div>
        <label>Descrição<input value={f.descricao} onChange={set('descricao')} placeholder="ex.: tarifa do banco, depósito do caixa, transferência para o Mercado Pago" /></label>
        <p className="dica">Use para o que não passa pelo sistema: tarifas, depósitos do dinheiro do caixa, transferências entre contas, outros pagamentos.</p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}
