/*
 * BancoForm.jsx
 * =============
 * CADASTRO de um banco: nome, tipo, detalhes (agência/conta, chave Pix), padrão, ativo e saldo inicial.
 */
import { useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'

import { lerNumero } from '../../lib/formatos.js'
import { hojeISO } from '../../lib/datas.js'
import { alterarBanco, criarBanco, excluirBanco, tirarPadraoDosOutros } from '../../lib/api/bancos.js'
import { TIPOS_BANCO } from './comum.js'

export default function BancoForm({ banco, toasts, aoFechar, aoSalvar }) {
  const novo = !banco
  const [formulario, setFormulario] = useState({
    nome: banco?.nome ?? '',
    tipo: banco?.tipo ?? 'banco',
    detalhes: banco?.detalhes ?? '',
    padrao: banco?.padrao ?? false,
    ativo: banco?.ativo ?? true,
    saldo_inicial: banco ? String(banco.saldo_inicial ?? 0).replace('.', ',') : '',
    saldo_inicial_em: banco?.saldo_inicial_em ?? hojeISO(),
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) =>
    setFormulario({ ...formulario, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(evento) {
    evento.preventDefault()
    if (!formulario.nome.trim()) return toasts.erro('Informe o nome do banco.')
    const saldoIni = String(formulario.saldo_inicial).trim() === '' ? 0 : lerNumero(formulario.saldo_inicial)
    if (!Number.isFinite(saldoIni)) return toasts.erro('Saldo inicial inválido.')
    if (!formulario.saldo_inicial_em) return toasts.erro('Informe a data do saldo inicial.')
    setSalvando(true)
    // Só um banco pode ser o padrão: tira o padrão dos outros antes
    if (formulario.padrao && formulario.ativo) {
      const desmarcado = await tirarPadraoDosOutros(banco?.id ?? 0)
      if (desmarcado.error) {
        setSalvando(false)
        return toasts.erro(mensagemErro(desmarcado.error))
      }
    }
    const dados = {
      nome: formulario.nome.trim(),
      tipo: formulario.tipo,
      detalhes: formulario.detalhes.trim() || null,
      padrao: formulario.padrao && formulario.ativo,
      ativo: formulario.ativo,
      saldo_inicial: Math.round(saldoIni * 100) / 100,
      saldo_inicial_em: formulario.saldo_inicial_em,
    }
    const resposta = novo ? await criarBanco(dados) : await alterarBanco(banco.id, dados)
    setSalvando(false)
    if (resposta.error)
      return toasts.erro(
        resposta.error.code === '23505' ? 'Já existe um banco com esse nome.' : mensagemErro(resposta.error),
      )
    toasts.ok(novo ? 'Banco cadastrado.' : 'Banco atualizado.')
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir o banco ${banco.nome}?`)) return
    const { error } = await excluirBanco(banco.id)
    if (error) {
      return toasts.erro(
        error.code === '23503'
          ? 'Este banco já recebeu pagamentos e não pode ser excluído. Desmarque "Ativo" para escondê-lo.'
          : mensagemErro(error),
      )
    }
    toasts.ok('Banco excluído.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Novo banco' : `Editar ${banco.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>
            Nome *
            <input
              value={formulario.nome}
              onChange={set('nome')}
              autoFocus
              required
              placeholder="ex.: Bradesco, Mercado Pago"
            />
          </label>
          <label>
            Tipo
            <select value={formulario.tipo} onChange={set('tipo')}>
              {Object.entries(TIPOS_BANCO).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Detalhes
          <input
            value={formulario.detalhes}
            onChange={set('detalhes')}
            placeholder="agência/conta, chave Pix… (opcional)"
          />
        </label>
        <div className="linha-form">
          <label>
            Saldo inicial (R$)
            <input
              inputMode="decimal"
              value={formulario.saldo_inicial}
              onChange={set('saldo_inicial')}
              placeholder="o que tem hoje na conta"
            />
          </label>
          <label>
            Data do saldo inicial
            <input type="date" value={formulario.saldo_inicial_em} onChange={set('saldo_inicial_em')} />
          </label>
        </div>
        <p className="dica">
          O saldo atual = saldo inicial + tudo que entrou e saiu <b>a partir dessa data</b>.
        </p>
        <label className="check">
          <input type="checkbox" checked={formulario.padrao} onChange={set('padrao')} disabled={!formulario.ativo} />{' '}
          Padrão (já vem escolhido no Pix)
        </label>
        {!novo && (
          <label className="check">
            <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} /> Ativo
          </label>
        )}
        <div className="acoes-form">
          {!novo && (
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
