/*
 * Lancamento.jsx
 * ==============
 * LANÇAMENTO AVULSO no extrato do banco (tarifa, depósito do caixa, transferência, outros pagamentos).
 */
import { useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'

import { lerDinheiro } from '../../lib/formatos.js'
import { hojeISO } from '../../lib/datas.js'
import { criarLancamento } from '../../lib/api/bancos.js'

export default function Lancamento({ banco, toasts, aoFechar, aoSalvar }) {
  const [formulario, setFormulario] = useState({ tipo: 'saida', valor: '', descricao: '', data: hojeISO() })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setFormulario({ ...formulario, [k]: e.target.value })

  async function salvar(evento) {
    evento.preventDefault()
    const valor = lerDinheiro(formulario.valor)
    if (!(valor > 0)) return toasts.erro('Informe o valor.')
    if (!formulario.descricao.trim()) return toasts.erro('Descreva o lançamento (ex.: tarifa, depósito).')
    setSalvando(true)
    const { error } = await criarLancamento({
      conta_bancaria_id: banco.id,
      tipo: formulario.tipo,
      valor,
      descricao: formulario.descricao.trim(),
      data: formulario.data,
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
          <label>
            Tipo
            <select value={formulario.tipo} onChange={set('tipo')}>
              <option value="saida">Saída (sai do banco)</option>
              <option value="entrada">Entrada (entra no banco)</option>
            </select>
          </label>
          <label>
            Valor (R$)
            <input inputMode="decimal" value={formulario.valor} onChange={set('valor')} autoFocus placeholder="0,00" />
          </label>
          <label>
            Data
            <input type="date" value={formulario.data} onChange={set('data')} />
          </label>
        </div>
        <label>
          Descrição
          <input
            value={formulario.descricao}
            onChange={set('descricao')}
            placeholder="ex.: tarifa do banco, depósito do caixa, transferência para o Mercado Pago"
          />
        </label>
        <p className="dica">
          Use para o que não passa pelo sistema: tarifas, depósitos do dinheiro do caixa, transferências entre contas,
          outros pagamentos.
        </p>
        <div className="acoes-form">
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
