/*
 * VeiculoForm.jsx
 * ===============
 * Formulário de VEÍCULO de um cliente (placa, marca, modelo, chassi, série do motor…).
 * O botão "Consultar placa" preenche os dados do veículo (BotaoPlaca.jsx).
 */
import { useState } from 'react'
import Modal from './ui/Modal.jsx'
import { BotaoPlaca, mensagemPlaca } from './BotaoPlaca.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { limparChassi } from '../lib/documentos.js'
import { textoOuNulo } from '../lib/formatos.js'
import { alterarVeiculo, criarVeiculo, excluirVeiculo } from '../lib/api/clientes.js'

export default function VeiculoForm({ veiculo, clienteId, admin, toasts, aoFechar, aoSalvar }) {
  const novo = !veiculo
  const [formulario, setFormulario] = useState({
    placa: veiculo?.placa ?? '',
    marca: veiculo?.marca ?? '',
    modelo: veiculo?.modelo ?? '',
    ano: veiculo?.ano ?? '',
    versao: veiculo?.versao ?? '',
    cor: veiculo?.cor ?? '',
    combustivel: veiculo?.combustivel ?? '',
    chassi: veiculo?.chassi ?? '',
    serie_motor: veiculo?.serie_motor ?? '',
    observacoes: veiculo?.observacoes ?? '',
    ativo: veiculo?.ativo ?? true,
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) =>
    setFormulario({ ...formulario, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(evento) {
    evento.preventDefault()
    if (!formulario.placa.trim() && !formulario.modelo.trim()) return toasts.erro('Informe a placa ou o modelo.')
    setSalvando(true)
    const dados = {
      placa: textoOuNulo(formulario.placa)?.toUpperCase() ?? null,
      marca: textoOuNulo(formulario.marca),
      modelo: textoOuNulo(formulario.modelo),
      ano: textoOuNulo(formulario.ano),
      versao: textoOuNulo(formulario.versao),
      cor: textoOuNulo(formulario.cor),
      combustivel: textoOuNulo(formulario.combustivel),
      chassi: textoOuNulo(limparChassi(formulario.chassi)),
      serie_motor: textoOuNulo(formulario.serie_motor),
      observacoes: textoOuNulo(formulario.observacoes),
      ativo: formulario.ativo,
    }
    const resposta = novo
      ? await criarVeiculo({ ...dados, cliente_id: clienteId })
      : await alterarVeiculo(veiculo.id, dados)
    setSalvando(false)
    if (resposta.error) return toasts.erro(mensagemPlaca(resposta.error))
    toasts.ok(novo ? 'Veículo cadastrado.' : 'Veículo atualizado.')
    aoSalvar(resposta.data)
  }

  async function excluir() {
    if (!confirm('Excluir este veículo? As vendas continuam registradas.')) return
    const { error } = await excluirVeiculo(veiculo.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Veículo excluído.')
    aoSalvar(null)
  }

  return (
    <Modal titulo={novo ? 'Novo veículo' : `Editar ${veiculo.placa || veiculo.modelo}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>
            Placa
            <span className="campo-com-botao">
              <input
                value={formulario.placa}
                onChange={set('placa')}
                className="mono"
                autoFocus
                placeholder="ABC1D23"
              />
              <BotaoPlaca
                placa={formulario.placa}
                toasts={toasts}
                aoPreencher={(d) => setFormulario({ ...formulario, ...d })}
              />
            </span>
          </label>
          <label>
            Marca
            <input value={formulario.marca} onChange={set('marca')} placeholder="M.BENZ, RENAULT, VOLARE…" />
          </label>
        </div>
        <div className="linha-form">
          <label>
            Modelo
            <input value={formulario.modelo} onChange={set('modelo')} placeholder="Volare W9 / Sprinter 515…" />
          </label>
          <label>
            Versão
            <input value={formulario.versao} onChange={set('versao')} />
          </label>
        </div>
        <div className="linha-form">
          <label>
            Cor
            <input value={formulario.cor} onChange={set('cor')} />
          </label>
          <label>
            Combustível
            <input value={formulario.combustivel} onChange={set('combustivel')} />
          </label>
        </div>
        <div className="linha-form tres">
          <label>
            Ano
            <input value={formulario.ano} onChange={set('ano')} />
          </label>
          <label>
            Nº do chassi
            <input
              value={formulario.chassi}
              onChange={(e) => setFormulario({ ...formulario, chassi: limparChassi(e.target.value) })}
              className="mono"
              maxLength={22}
              placeholder="17 caracteres"
            />
          </label>
          <label>
            Série do motor
            <input value={formulario.serie_motor} onChange={set('serie_motor')} className="mono" />
          </label>
        </div>
        <label>
          Observações
          <input value={formulario.observacoes} onChange={set('observacoes')} />
        </label>
        {!novo && (
          <label className="check">
            <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} /> Veículo ativo
          </label>
        )}
        <div className="acoes-form">
          {!novo && admin && (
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
