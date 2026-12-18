/*
 * DespesasFixas.jsx
 * =================
 * DESPESAS FIXAS (aluguel, salários, internet...): cadastradas uma vez e lançadas todo mês
 * pelo botão "Lançar fixas do mês" (tabela despesas_fixas).
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { moeda, lerNumero } from '../../lib/formatos.js'
import { SeletorCategoria } from './DespesaForm.jsx'

export function DespesasFixas({ fixas, categorias, toasts, aoFechar, recarregar }) {
  const vazio = { descricao: '', categoria: '', valor: '', dia: '5' }
  const [nova, setNova] = useState(vazio)
  const total = fixas.filter((f) => f.ativo).reduce((s, f) => s + Number(f.valor), 0)

  async function adicionar(evento) {
    evento.preventDefault()
    const valor = lerNumero(nova.valor),
      dia = parseInt(nova.dia, 10)
    if (!(valor >= 0) || !(dia >= 1 && dia <= 31)) return toasts.erro('Confira o valor e o dia (1 a 31).')
    const { error } = await supabase
      .from('despesas_fixas')
      .insert({ descricao: nova.descricao.trim(), categoria: nova.categoria, valor, dia })
    if (error) return toasts.erro(mensagemErro(error))
    setNova(vazio)
    recarregar()
  }
  async function alterar(fixa, mudanca) {
    const { error } = await supabase.from('despesas_fixas').update(mudanca).eq('id', fixa.id)
    if (error) return toasts.erro(mensagemErro(error))
    recarregar()
  }
  async function excluir(fixa) {
    if (!confirm(`Excluir a despesa fixa “${fixa.descricao}”? As despesas já lançadas continuam.`)) return
    const { error } = await supabase.from('despesas_fixas').delete().eq('id', fixa.id)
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
            <thead>
              <tr>
                <th>Descrição</th>
                <th>Categoria</th>
                <th className="num">Valor</th>
                <th className="num">Dia</th>
                <th>Ativa</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {fixas.map((fixa) => (
                <tr key={fixa.id} className={!fixa.ativo ? 'inativo' : ''}>
                  <td>{fixa.descricao}</td>
                  <td>{fixa.categoria}</td>
                  <td className="num">
                    <input
                      className="inline num-input"
                      defaultValue={Number(fixa.valor).toFixed(2).replace('.', ',')}
                      onBlur={(e) => {
                        const valor = lerNumero(e.target.value)
                        if (valor >= 0 && valor !== Number(fixa.valor)) alterar(fixa, { valor })
                      }}
                    />
                  </td>
                  <td className="num">{fixa.dia}</td>
                  <td>
                    <input
                      type="checkbox"
                      checked={fixa.ativo}
                      onChange={() => alterar(fixa, { ativo: !fixa.ativo })}
                    />
                  </td>
                  <td className="acoes">
                    <button className="btn mini perigo" onClick={() => excluir(fixa)}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="dica">
        Total das fixas ativas: <b>{moeda(total)}</b> por mês.
      </p>
      <form className="linha-form quatro add-fixa" onSubmit={adicionar}>
        <input
          placeholder="Descrição (ex.: Salário João)"
          value={nova.descricao}
          onChange={(e) => setNova({ ...nova, descricao: e.target.value })}
          required
        />
        <SeletorCategoria
          valor={nova.categoria}
          aoMudar={(v) => setNova({ ...nova, categoria: v })}
          categorias={categorias}
        />
        <input
          placeholder="Valor"
          inputMode="decimal"
          value={nova.valor}
          onChange={(e) => setNova({ ...nova, valor: e.target.value })}
          required
        />
        <div className="campo-com-botao">
          <input
            placeholder="Dia"
            inputMode="numeric"
            value={nova.dia}
            onChange={(e) => setNova({ ...nova, dia: e.target.value.replace(/\D/g, '') })}
          />
          <button className="btn primario">Adicionar</button>
        </div>
      </form>
    </Modal>
  )
}
