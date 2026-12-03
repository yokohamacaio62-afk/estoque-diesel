/*
 * ClienteForm.jsx
 * ===============
 * Formulários de CLIENTE (com o 1º veículo opcional) e de VEÍCULO.
 * O botão "Consultar placa" preenche marca, modelo, versão, ano, cor e combustível
 * usando a função do servidor "consulta-placa".
 */
import { useState } from 'react'
import Modal from './Modal.jsx'
import { supabase, mensagemErro, chamarFuncao } from '../supabase.js'
import { limparPlaca, placaValida } from '../util.js'

// Busca os dados do veículo pela placa e devolve os campos do cadastro.
async function dadosDaPlaca(placa, toasts) {
  if (!placaValida(placa)) { toasts.erro('Digite a placa completa (ABC1234 ou ABC1D23).'); return null }
  try {
    const r = await chamarFuncao('consulta-placa', { placa: limparPlaca(placa) })
    if (!r.encontrado || !r.veiculo) { toasts.erro('Placa não encontrada na base nacional.'); return null }
    const v = r.veiculo
    toasts.ok(`${[v.marca, v.modelo].filter(Boolean).join(' ')} ${v.ano_modelo || ''}`.trim())
    return {
      marca: v.marca || '', modelo: v.modelo || '', versao: v.versao || '', cor: v.cor || '', combustivel: v.combustivel || '',
      ano: [v.ano_fabricacao, v.ano_modelo].filter(Boolean).join('/'),
    }
  } catch (e) { toasts.erro(e.message); return null }
}

function BotaoPlaca({ placa, toasts, aoPreencher }) {
  const [buscando, setBuscando] = useState(false)
  return (
    <button type="button" className="btn mini btn-consulta" disabled={buscando}
      onClick={async () => { setBuscando(true); const d = await dadosDaPlaca(placa, toasts); setBuscando(false); if (d) aoPreencher(d) }}>
      {buscando ? 'Consultando…' : 'Consultar placa'}
    </button>
  )
}

const txt = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim())

// Cadastro / edição de cliente. Na criação, já permite cadastrar o primeiro veículo.
export default function ClienteForm({ cliente, nomeInicial, admin, toasts, aoFechar, aoSalvar }) {
  const novo = !cliente
  const [f, setF] = useState(() => ({
    nome: cliente?.nome ?? nomeInicial ?? '', documento: cliente?.documento ?? '', telefone: cliente?.telefone ?? '',
    email: cliente?.email ?? '', cidade: cliente?.cidade ?? '', observacoes: cliente?.observacoes ?? '',
    ativo: cliente?.ativo ?? true,
  }))
  const [v, setV] = useState({ placa: '', marca: '', modelo: '', ano: '', prefixo: '', versao: '', cor: '', combustivel: '' })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setVe = (k) => (e) => setV({ ...v, [k]: e.target.value })

  async function salvar(e) {
    e.preventDefault()
    setSalvando(true)
    const dados = {
      nome: f.nome.trim(), documento: txt(f.documento), telefone: txt(f.telefone), email: txt(f.email),
      cidade: txt(f.cidade), observacoes: txt(f.observacoes), ativo: f.ativo,
    }
    const r = novo
      ? await supabase.from('clientes').insert(dados).select().single()
      : await supabase.from('clientes').update(dados).eq('id', cliente.id).select().single()
    if (r.error) { setSalvando(false); return toasts.erro(mensagemErro(r.error)) }
    let veiculo = null
    if (novo && (v.placa.trim() || v.modelo.trim())) {
      const rv = await supabase.from('veiculos').insert({
        cliente_id: r.data.id, placa: txt(v.placa)?.toUpperCase() ?? null, marca: txt(v.marca), modelo: txt(v.modelo), ano: txt(v.ano),
        prefixo: txt(v.prefixo), versao: txt(v.versao), cor: txt(v.cor), combustivel: txt(v.combustivel),
      }).select().single()
      if (rv.error) toasts.erro('Cliente salvo, mas o veículo não: ' + mensagemPlaca(rv.error))
      else veiculo = rv.data
    }
    toasts.ok(novo ? 'Cliente cadastrado.' : 'Cliente atualizado.')
    setSalvando(false)
    aoSalvar(r.data, veiculo)
  }

  async function excluir() {
    if (!confirm(`Excluir o cliente ${cliente.nome}? As vendas dele continuam registradas, só perdem o vínculo.`)) return
    const { error } = await supabase.from('clientes').delete().eq('id', cliente.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Cliente excluído.')
    aoSalvar(null)
  }

  return (
    <Modal titulo={novo ? 'Novo cliente' : `Editar ${cliente.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>Nome / razão social *
          <input value={f.nome} onChange={set('nome')} required autoFocus placeholder="ex.: Transportes Silva Ltda" />
        </label>
        <div className="linha-form">
          <label>CNPJ / CPF<input value={f.documento} onChange={set('documento')} /></label>
          <label>Telefone / WhatsApp<input value={f.telefone} onChange={set('telefone')} /></label>
        </div>
        <div className="linha-form">
          <label>E-mail<input type="email" value={f.email} onChange={set('email')} /></label>
          <label>Cidade<input value={f.cidade} onChange={set('cidade')} /></label>
        </div>
        <label>Observações<input value={f.observacoes} onChange={set('observacoes')} placeholder="ex.: paga com boleto 28 dias" /></label>

        {novo && (
          <fieldset className="grupo">
            <legend>Veículo (opcional)</legend>
            <div className="linha-form quatro">
              <label>Placa
                <span className="campo-com-botao">
                  <input value={v.placa} onChange={setVe('placa')} className="mono" placeholder="ABC1D23" />
                  <BotaoPlaca placa={v.placa} toasts={toasts} aoPreencher={(d) => setV({ ...v, ...d })} />
                </span>
              </label>
              <label>Marca<input value={v.marca} onChange={setVe('marca')} placeholder="M.BENZ" /></label>
              <label>Modelo<input value={v.modelo} onChange={setVe('modelo')} placeholder="Sprinter 515" /></label>
              <label>Ano<input value={v.ano} onChange={setVe('ano')} /></label>
            </div>
            <label className="estreito">Nº da frota<input value={v.prefixo} onChange={setVe('prefixo')} /></label>
          </fieldset>
        )}
        {!novo && (
          <label className="check"><input type="checkbox" checked={f.ativo} onChange={set('ativo')} /> Cliente ativo</label>
        )}
        <div className="acoes-form">
          {!novo && admin && <button type="button" className="btn perigo" onClick={excluir}>Excluir</button>}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function mensagemPlaca(err) {
  if (err?.code === '23505') return 'Já existe um veículo com essa placa.'
  return mensagemErro(err)
}

export function VeiculoForm({ veiculo, clienteId, admin, toasts, aoFechar, aoSalvar }) {
  const novo = !veiculo
  const [v, setV] = useState({
    placa: veiculo?.placa ?? '', marca: veiculo?.marca ?? '', modelo: veiculo?.modelo ?? '', ano: veiculo?.ano ?? '',
    versao: veiculo?.versao ?? '', cor: veiculo?.cor ?? '', combustivel: veiculo?.combustivel ?? '',
    prefixo: veiculo?.prefixo ?? '', observacoes: veiculo?.observacoes ?? '', ativo: veiculo?.ativo ?? true,
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(e) {
    e.preventDefault()
    if (!v.placa.trim() && !v.modelo.trim()) return toasts.erro('Informe a placa ou o modelo.')
    setSalvando(true)
    const dados = {
      placa: txt(v.placa)?.toUpperCase() ?? null, marca: txt(v.marca), modelo: txt(v.modelo), ano: txt(v.ano),
      versao: txt(v.versao), cor: txt(v.cor), combustivel: txt(v.combustivel),
      prefixo: txt(v.prefixo), observacoes: txt(v.observacoes), ativo: v.ativo,
    }
    const r = novo
      ? await supabase.from('veiculos').insert({ ...dados, cliente_id: clienteId }).select().single()
      : await supabase.from('veiculos').update(dados).eq('id', veiculo.id).select().single()
    setSalvando(false)
    if (r.error) return toasts.erro(mensagemPlaca(r.error))
    toasts.ok(novo ? 'Veículo cadastrado.' : 'Veículo atualizado.')
    aoSalvar(r.data)
  }

  async function excluir() {
    if (!confirm('Excluir este veículo? As vendas continuam registradas.')) return
    const { error } = await supabase.from('veiculos').delete().eq('id', veiculo.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Veículo excluído.')
    aoSalvar(null)
  }

  return (
    <Modal titulo={novo ? 'Novo veículo' : `Editar ${veiculo.placa || veiculo.modelo}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>Placa
            <span className="campo-com-botao">
              <input value={v.placa} onChange={set('placa')} className="mono" autoFocus placeholder="ABC1D23" />
              <BotaoPlaca placa={v.placa} toasts={toasts} aoPreencher={(d) => setV({ ...v, ...d })} />
            </span>
          </label>
          <label>Marca<input value={v.marca} onChange={set('marca')} placeholder="M.BENZ, RENAULT, VOLARE…" /></label>
        </div>
        <div className="linha-form">
          <label>Modelo<input value={v.modelo} onChange={set('modelo')} placeholder="Volare W9 / Sprinter 515…" /></label>
          <label>Versão<input value={v.versao} onChange={set('versao')} /></label>
        </div>
        <div className="linha-form">
          <label>Cor<input value={v.cor} onChange={set('cor')} /></label>
          <label>Combustível<input value={v.combustivel} onChange={set('combustivel')} /></label>
        </div>
        <div className="linha-form">
          <label>Ano<input value={v.ano} onChange={set('ano')} /></label>
          <label>Nº da frota / prefixo<input value={v.prefixo} onChange={set('prefixo')} /></label>
        </div>
        <label>Observações<input value={v.observacoes} onChange={set('observacoes')} placeholder="motor, chassi…" /></label>
        {!novo && <label className="check"><input type="checkbox" checked={v.ativo} onChange={set('ativo')} /> Veículo ativo</label>}
        <div className="acoes-form">
          {!novo && admin && <button type="button" className="btn perigo" onClick={excluir}>Excluir</button>}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}
