/*
 * ClienteForm.jsx
 * ===============
 * Formulários de CLIENTE (com o 1º veículo opcional) e de VEÍCULO.
 * O botão "Consultar placa" preenche marca, modelo, versão, ano, cor e combustível
 * usando a função do servidor "consulta-placa".
 * O CEP preenche rua, bairro, cidade e estado automaticamente (ViaCEP).
 * Venda a prazo (liberação, prazo e limite de crédito): só administrador altera
 * (o banco também bloqueia, ver migração supabase/migrations/20261108000000_v8_cliente_prazo_receber.sql).
 */
import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { supabase, mensagemErro, chamarFuncao } from '../lib/supabase.js'
import { comCache, estaOnline, ehErroDeRede, enfileirar, novoId } from '../lib/offline.js'
import { limparPlaca, placaValida, limparCEP, formatarCEP, buscarCEP, limparChassi, lerNumero, textoOuNulo } from '../lib/util.js'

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


const ESTADOS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR',
  'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']

// Campos de endereço do cliente. Ao digitar o CEP completo, busca rua, bairro, cidade e estado.
function CamposEndereco({ f, setF, toasts }) {
  const [buscando, setBuscando] = useState(false)
  const set = (k) => (e) => setF((atual) => ({ ...atual, [k]: e.target.value }))

  async function preencherPeloCEP(cep) {
    if (limparCEP(cep).length !== 8) return
    setBuscando(true)
    const d = await buscarCEP(cep)
    setBuscando(false)
    if (!d) return toasts.erro('CEP não encontrado. Preencha o endereço à mão.')
    setF((atual) => ({
      ...atual,
      logradouro: d.logradouro || atual.logradouro,
      bairro: d.bairro || atual.bairro,
      cidade: d.cidade || atual.cidade,
      uf: d.uf || atual.uf,
    }))
  }

  return (
    <fieldset className="grupo">
      <legend>Endereço</legend>
      <label className="estreito">CEP
        <span className="campo-com-botao">
          <input value={f.cep} inputMode="numeric" placeholder="00000-000"
            onChange={(e) => {
              const cep = formatarCEP(e.target.value)
              setF((atual) => ({ ...atual, cep }))
              if (limparCEP(cep).length === 8 && limparCEP(cep) !== limparCEP(f.cep)) preencherPeloCEP(cep)
            }} />
          <button type="button" className="btn mini" disabled={buscando} onClick={() => preencherPeloCEP(f.cep)}>
            {buscando ? 'Buscando…' : 'Buscar CEP'}
          </button>
        </span>
      </label>
      <div className="linha-form tres">
        <label>Rua<input value={f.logradouro} onChange={set('logradouro')} placeholder="ex.: Rua Tibúrcio de Sousa" /></label>
        <label>Número<input value={f.numero} onChange={set('numero')} /></label>
        <label>Complemento<input value={f.complemento} onChange={set('complemento')} placeholder="sala, galpão, bloco…" /></label>
      </div>
      <div className="linha-form tres">
        <label>Bairro<input value={f.bairro} onChange={set('bairro')} /></label>
        <label>Cidade<input value={f.cidade} onChange={set('cidade')} /></label>
        <label>Estado
          <select value={f.uf} onChange={set('uf')}>
            <option value="">—</option>
            {ESTADOS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </select>
        </label>
      </div>
      <label className="estreito">País<input value={f.pais} onChange={set('pais')} /></label>
    </fieldset>
  )
}

// Cadastro / edição de cliente. Na criação, já permite cadastrar o primeiro veículo.
export default function ClienteForm({ cliente, nomeInicial, admin, toasts, aoFechar, aoSalvar }) {
  const novo = !cliente
  const [f, setF] = useState(() => ({
    nome: cliente?.nome ?? nomeInicial ?? '', documento: cliente?.documento ?? '', telefone: cliente?.telefone ?? '',
    email: cliente?.email ?? '', observacoes: cliente?.observacoes ?? '',
    ie: cliente?.ie ?? '', contato: cliente?.contato ?? '', pais: cliente?.pais ?? 'Brasil', vendedor_id: cliente?.vendedor_id ?? '',
    prazo_liberado: cliente?.prazo_liberado ?? false, prazo_dias: String(cliente?.prazo_dias ?? 30),
    limite_credito: cliente?.limite_credito == null ? '' : String(cliente.limite_credito).replace('.', ','),
    cep: formatarCEP(cliente?.cep), logradouro: cliente?.logradouro ?? '', numero: cliente?.numero ?? '',
    complemento: cliente?.complemento ?? '', bairro: cliente?.bairro ?? '', cidade: cliente?.cidade ?? '', uf: cliente?.uf ?? '',
    ativo: cliente?.ativo ?? true,
  }))
  const [v, setV] = useState({ placa: '', marca: '', modelo: '', ano: '', chassi: '', serie_motor: '', versao: '', cor: '', combustivel: '' })
  const [salvando, setSalvando] = useState(false)
  const [equipe, setEquipe] = useState([])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setVe = (k) => (e) => setV({ ...v, [k]: e.target.value })

  // Lista de vendedores (equipe ativa) para escolher o responsável pelo cliente
  useEffect(() => {
    comCache('equipe', async () => { const r = await supabase.from('perfis').select('id, nome, ativo').order('nome'); if (r.error) throw r.error; return r.data })
      .then((data) => setEquipe((data || []).filter((p) => p.ativo || p.id === cliente?.vendedor_id))).catch(() => {})
  }, [cliente?.vendedor_id])

  async function salvar(e) {
    e.preventDefault()
    const prazoDias = Number.parseInt(f.prazo_dias, 10)
    const limite = String(f.limite_credito).trim() === '' ? null : lerNumero(f.limite_credito)
    if (admin && (!Number.isInteger(prazoDias) || prazoDias < 0 || prazoDias > 365)) return toasts.erro('O prazo precisa ser de 0 a 365 dias.')
    if (admin && limite !== null && (!Number.isFinite(limite) || limite < 0)) return toasts.erro('Limite de crédito inválido.')
    setSalvando(true)
    const dados = {
      nome: f.nome.trim(), documento: textoOuNulo(f.documento), telefone: textoOuNulo(f.telefone), email: textoOuNulo(f.email),
      observacoes: textoOuNulo(f.observacoes), ativo: f.ativo,
      cep: limparCEP(f.cep) || null, logradouro: textoOuNulo(f.logradouro), numero: textoOuNulo(f.numero), complemento: textoOuNulo(f.complemento),
      bairro: textoOuNulo(f.bairro), cidade: textoOuNulo(f.cidade), uf: textoOuNulo(f.uf),
      ie: textoOuNulo(f.ie)?.toUpperCase() ?? null, contato: textoOuNulo(f.contato), pais: textoOuNulo(f.pais) || 'Brasil', vendedor_id: f.vendedor_id || null,
      // só o administrador manda os campos de crédito (para funcionário o banco recusaria)
      ...(admin ? { prazo_liberado: f.prazo_liberado, prazo_dias: prazoDias, limite_credito: limite } : {}),
    }
    const temVeiculo = novo && (v.placa.trim() || v.modelo.trim())
    const dadosVeiculo = temVeiculo ? {
      placa: textoOuNulo(v.placa)?.toUpperCase() ?? null, marca: textoOuNulo(v.marca), modelo: textoOuNulo(v.modelo), ano: textoOuNulo(v.ano),
      chassi: textoOuNulo(limparChassi(v.chassi)), serie_motor: textoOuNulo(v.serie_motor),
      versao: textoOuNulo(v.versao), cor: textoOuNulo(v.cor), combustivel: textoOuNulo(v.combustivel),
    } : null
    // id_offline: se a internet cair no meio do envio, o cadastro não é duplicado
    const idOff = novoId(), idOffV = novoId()
    if (!novo && !estaOnline()) { setSalvando(false); return toasts.erro('Sem internet: para alterar um cliente é preciso internet. Cliente NOVO pode ser cadastrado.') }
    const r = !novo ? await supabase.from('clientes').update(dados).eq('id', cliente.id).select().single()
      : estaOnline() ? await supabase.from('clientes').insert({ ...dados, id_offline: idOff }).select().single()
        : { error: new Error('sem internet') }
    if (r.error && novo && ehErroDeRede(r.error)) {
      // SEM INTERNET: guarda na fila; ganha um número provisório até subir
      const local = { ...dados, id: 'off:' + idOff, ativo: true, offline: true }
      const localV = dadosVeiculo ? { ...dadosVeiculo, id: 'off:' + idOffV, cliente_id: local.id, ativo: true, offline: true } : null
      await enfileirar('cliente', {
        id_offline: idOff, id_local: local.id, dados, feito_em: new Date().toISOString(),
        veiculo: dadosVeiculo ? { id_offline: idOffV, id_local: localV.id, dados: dadosVeiculo } : null,
      }, { titulo: dados.nome, sub: localV ? [localV.placa, localV.modelo].filter(Boolean).join(' ') : dados.documento })
      toasts.ok('Sem internet: cliente guardado neste computador. Ele sobe sozinho quando a internet voltar.')
      setSalvando(false)
      return aoSalvar(local, localV)
    }
    if (r.error) { setSalvando(false); return toasts.erro(mensagemErro(r.error)) }
    let veiculo = null
    if (temVeiculo) {
      const rv = await supabase.from('veiculos').insert({ ...dadosVeiculo, cliente_id: r.data.id, id_offline: idOffV }).select().single()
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
          <label>Inscrição estadual (IE)<input value={f.ie} onChange={set('ie')} placeholder="número ou ISENTO" /></label>
        </div>
        <div className="linha-form tres">
          <label>Contato<input value={f.contato} onChange={set('contato')} placeholder="pessoa que atende" /></label>
          <label>Telefone / WhatsApp<input value={f.telefone} onChange={set('telefone')} /></label>
          <label>E-mail<input type="email" value={f.email} onChange={set('email')} /></label>
        </div>
        <label className="estreito">Vendedor responsável
          <select value={f.vendedor_id} onChange={set('vendedor_id')}>
            <option value="">— nenhum —</option>
            {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome || 'sem nome'}{!p.ativo ? ' (inativo)' : ''}</option>)}
          </select>
        </label>
        <CamposEndereco f={f} setF={setF} toasts={toasts} />
        <fieldset className="grupo">
          <legend>Venda a prazo</legend>
          {admin ? (
            <>
              <label className="check"><input type="checkbox" checked={f.prazo_liberado} onChange={set('prazo_liberado')} /> Liberado para comprar a prazo / boleto</label>
              {f.prazo_liberado && (
                <div className="linha-form">
                  <label>Prazo para pagar (dias)<input inputMode="numeric" value={f.prazo_dias} onChange={set('prazo_dias')} placeholder="30" /></label>
                  <label>Limite de crédito (R$)<input inputMode="decimal" value={f.limite_credito} onChange={set('limite_credito')} placeholder="vazio = sem limite" /></label>
                </div>
              )}
            </>
          ) : (
            <p className="dica">
              {f.prazo_liberado
                ? `Liberado · prazo ${f.prazo_dias} dias${f.limite_credito ? ` · limite R$ ${f.limite_credito}` : ' · sem limite'}`
                : 'Não liberado'}. Só um administrador altera.
            </p>
          )}
        </fieldset>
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
            <div className="linha-form">
              <label>Nº do chassi<input value={v.chassi} onChange={(e) => setV({ ...v, chassi: limparChassi(e.target.value) })} className="mono" maxLength={22} placeholder="17 caracteres" /></label>
              <label>Série do motor<input value={v.serie_motor} onChange={setVe('serie_motor')} className="mono" /></label>
            </div>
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
    chassi: veiculo?.chassi ?? '', serie_motor: veiculo?.serie_motor ?? '',
    observacoes: veiculo?.observacoes ?? '', ativo: veiculo?.ativo ?? true,
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(e) {
    e.preventDefault()
    if (!v.placa.trim() && !v.modelo.trim()) return toasts.erro('Informe a placa ou o modelo.')
    setSalvando(true)
    const dados = {
      placa: textoOuNulo(v.placa)?.toUpperCase() ?? null, marca: textoOuNulo(v.marca), modelo: textoOuNulo(v.modelo), ano: textoOuNulo(v.ano),
      versao: textoOuNulo(v.versao), cor: textoOuNulo(v.cor), combustivel: textoOuNulo(v.combustivel),
      chassi: textoOuNulo(limparChassi(v.chassi)), serie_motor: textoOuNulo(v.serie_motor), observacoes: textoOuNulo(v.observacoes), ativo: v.ativo,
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
        <div className="linha-form tres">
          <label>Ano<input value={v.ano} onChange={set('ano')} /></label>
          <label>Nº do chassi<input value={v.chassi} onChange={(e) => setV({ ...v, chassi: limparChassi(e.target.value) })} className="mono" maxLength={22} placeholder="17 caracteres" /></label>
          <label>Série do motor<input value={v.serie_motor} onChange={set('serie_motor')} className="mono" /></label>
        </div>
        <label>Observações<input value={v.observacoes} onChange={set('observacoes')} /></label>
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
