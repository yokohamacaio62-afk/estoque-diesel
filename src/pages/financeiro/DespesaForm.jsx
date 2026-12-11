/*
 * DespesaForm.jsx
 * ===============
 * LANÇAR / EDITAR UMA DESPESA da loja (tabela despesas).
 * SeletorCategoria: a lista de categorias (também usada nas despesas fixas).
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { lerNumero } from '../../lib/util.js'

export function SeletorCategoria({ valor, aoMudar, categorias }) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} required>
      <option value="">Escolha…</option>
      {categorias.filter((c) => c.ativo || c.nome === valor).map((c) => <option key={c.id} value={c.nome}>{c.nome}</option>)}
      {valor && !categorias.some((c) => c.nome === valor) && <option value={valor}>{valor}</option>}
    </select>
  )
}

export function DespesaForm({ despesa, mes, categorias, toasts, aoFechar, aoSalvar }) {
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
