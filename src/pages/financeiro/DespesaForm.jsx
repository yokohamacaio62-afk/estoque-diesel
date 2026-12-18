/*
 * DespesaForm.jsx
 * ===============
 * LANÇAR / EDITAR UMA DESPESA da loja (tabela despesas).
 * SeletorCategoria: a lista de categorias (também usada nas despesas fixas).
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { lerNumero } from '../../lib/formatos.js'

export function SeletorCategoria({ valor, aoMudar, categorias }) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} required>
      <option value="">Escolha…</option>
      {categorias
        .filter((c) => c.ativo || c.nome === valor)
        .map((c) => (
          <option key={c.id} value={c.nome}>
            {c.nome}
          </option>
        ))}
      {valor && !categorias.some((c) => c.nome === valor) && <option value={valor}>{valor}</option>}
    </select>
  )
}

export function DespesaForm({ despesa, mes, categorias, toasts, aoFechar, aoSalvar }) {
  const hoje = (() => {
    const data = new Date()
    data.setMinutes(data.getMinutes() - data.getTimezoneOffset())
    return data.toISOString().slice(0, 10)
  })()
  const [formulario, setFormulario] = useState(() => ({
    descricao: despesa?.descricao || '',
    categoria: despesa?.categoria || '',
    valor: despesa ? Number(despesa.valor).toFixed(2).replace('.', ',') : '',
    data: despesa?.data || (hoje.slice(0, 7) === mes ? hoje : mes + '-01'),
    observacao: despesa?.observacao || '',
  }))
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) =>
    setFormulario({ ...formulario, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(evento) {
    evento.preventDefault()
    const valor = lerNumero(formulario.valor)
    if (!(valor >= 0)) return toasts.erro('Valor inválido.')
    setSalvando(true)
    const dados = {
      descricao: formulario.descricao.trim(),
      categoria: formulario.categoria,
      valor,
      data: formulario.data,
      observacao: formulario.observacao.trim() || null,
      // o pagamento (banco, data e juros) é feito pelos botões "Paguei hoje" / "Pagar…" da lista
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
    toasts.ok('Despesa excluída.')
    aoSalvar()
  }

  return (
    <Modal titulo={despesa ? 'Editar despesa' : 'Nova despesa'} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>
          Descrição *
          <input
            value={formulario.descricao}
            onChange={set('descricao')}
            required
            autoFocus
            placeholder="ex.: Conta de luz de novembro"
          />
        </label>
        <div className="linha-form">
          <label>
            Categoria *
            <SeletorCategoria
              valor={formulario.categoria}
              aoMudar={(v) => setFormulario({ ...formulario, categoria: v })}
              categorias={categorias}
            />
          </label>
          <label>
            Valor (R$) *
            <input inputMode="decimal" value={formulario.valor} onChange={set('valor')} required placeholder="0,00" />
          </label>
        </div>
        <label>
          Data / vencimento *<input type="date" value={formulario.data} onChange={set('data')} required />
        </label>
        {!despesa && (
          <p className="dica">
            Já pagou? Depois de salvar, use <b>Paguei hoje</b> ou <b>Pagar…</b> na lista para escolher o banco.
          </p>
        )}
        <label>
          Observação
          <input value={formulario.observacao} onChange={set('observacao')} />
        </label>
        <div className="acoes-form">
          {despesa && (
            <button type="button" className="btn perigo" onClick={excluir}>
              Excluir
            </button>
          )}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
