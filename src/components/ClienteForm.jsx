/*
 * ClienteForm.jsx
 * ===============
 * Formulários de CLIENTE (com o 1º veículo opcional) e de VEÍCULO.
 * O botão "Consultar placa" preenche marca, modelo, versão, ano, cor e combustível
 * usando a função do servidor "consulta-placa".
 * O CEP preenche rua, bairro, cidade e estado automaticamente (ViaCEP). O CNPJ (14 números) preenche
 * razão social, telefone, e-mail e endereço pela Receita (components/CampoCNPJ.jsx).
 * Venda a prazo (liberação, prazo e limite de crédito): só administrador altera
 * (o banco também bloqueia, ver migração supabase/migrations/20261108000000_v8_cliente_prazo_receber.sql).
 */
import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import CamposEndereco from './CamposEndereco.jsx'
import CampoCNPJ from './CampoCNPJ.jsx'
import { supabase, mensagemErro, chamarFuncao } from '../lib/supabase.js'
import { comCache, estaOnline, ehErroDeRede, enfileirar, novoId } from '../lib/offline.js'
import { limparPlaca, placaValida, limparCEP, formatarCEP, limparChassi } from '../lib/documentos.js'
import { lerNumero, textoOuNulo } from '../lib/formatos.js'

// Preenche o cliente com o cadastro da Receita: nome, telefone e e-mail só se estiverem vazios; endereço inteiro.
export const preencherPeloCNPJ = (atual, empresa) => ({
  ...atual,
  nome: atual.nome?.trim() ? atual.nome : empresa.razao_social,
  telefone: atual.telefone?.trim() ? atual.telefone : empresa.telefone,
  email: atual.email?.trim() ? atual.email : empresa.email,
  cep: empresa.cep || atual.cep,
  logradouro: empresa.logradouro || atual.logradouro,
  numero: empresa.numero || atual.numero,
  complemento: empresa.complemento || atual.complemento,
  bairro: empresa.bairro || atual.bairro,
  cidade: empresa.cidade || atual.cidade,
  uf: empresa.uf || atual.uf,
})

// Busca os dados do veículo pela placa e devolve os campos do cadastro.
async function dadosDaPlaca(placa, toasts) {
  if (!placaValida(placa)) {
    toasts.erro('Digite a placa completa (ABC1234 ou ABC1D23).')
    return null
  }
  try {
    const resposta = await chamarFuncao('consulta-placa', { placa: limparPlaca(placa) })
    if (!resposta.encontrado || !resposta.veiculo) {
      toasts.erro('Placa não encontrada na base nacional.')
      return null
    }
    const veiculo = resposta.veiculo
    toasts.ok(`${[veiculo.marca, veiculo.modelo].filter(Boolean).join(' ')} ${veiculo.ano_modelo || ''}`.trim())
    return {
      marca: veiculo.marca || '',
      modelo: veiculo.modelo || '',
      versao: veiculo.versao || '',
      cor: veiculo.cor || '',
      combustivel: veiculo.combustivel || '',
      ano: [veiculo.ano_fabricacao, veiculo.ano_modelo].filter(Boolean).join('/'),
    }
  } catch (erro) {
    toasts.erro(erro.message)
    return null
  }
}

function BotaoPlaca({ placa, toasts, aoPreencher }) {
  const [buscando, setBuscando] = useState(false)
  return (
    <button
      type="button"
      className="btn mini btn-consulta"
      disabled={buscando}
      onClick={async () => {
        setBuscando(true)
        const dados = await dadosDaPlaca(placa, toasts)
        setBuscando(false)
        if (dados) aoPreencher(dados)
      }}
    >
      {buscando ? 'Consultando…' : 'Consultar placa'}
    </button>
  )
}

// Cadastro / edição de cliente. Na criação, já permite cadastrar o primeiro veículo.
export default function ClienteForm({ cliente, nomeInicial, admin, toasts, aoFechar, aoSalvar }) {
  const novo = !cliente
  const [formulario, setFormulario] = useState(() => ({
    nome: cliente?.nome ?? nomeInicial ?? '',
    documento: cliente?.documento ?? '',
    telefone: cliente?.telefone ?? '',
    email: cliente?.email ?? '',
    observacoes: cliente?.observacoes ?? '',
    ie: cliente?.ie ?? '',
    contato: cliente?.contato ?? '',
    pais: cliente?.pais ?? 'Brasil',
    vendedor_id: cliente?.vendedor_id ?? '',
    prazo_liberado: cliente?.prazo_liberado ?? false,
    prazo_dias: String(cliente?.prazo_dias ?? 30),
    limite_credito: cliente?.limite_credito == null ? '' : String(cliente.limite_credito).replace('.', ','),
    cep: formatarCEP(cliente?.cep),
    logradouro: cliente?.logradouro ?? '',
    numero: cliente?.numero ?? '',
    complemento: cliente?.complemento ?? '',
    bairro: cliente?.bairro ?? '',
    cidade: cliente?.cidade ?? '',
    uf: cliente?.uf ?? '',
    ativo: cliente?.ativo ?? true,
  }))
  const [primeiroVeiculo, setPrimeiroVeiculo] = useState({
    placa: '',
    marca: '',
    modelo: '',
    ano: '',
    chassi: '',
    serie_motor: '',
    versao: '',
    cor: '',
    combustivel: '',
  })
  const [salvando, setSalvando] = useState(false)
  const [equipe, setEquipe] = useState([])
  const set = (k) => (e) =>
    setFormulario({ ...formulario, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setVe = (k) => (e) => setPrimeiroVeiculo({ ...primeiroVeiculo, [k]: e.target.value })

  // Lista de vendedores (equipe ativa) para escolher o responsável pelo cliente
  useEffect(() => {
    comCache('equipe', async () => {
      const resposta = await supabase.from('perfis').select('id, nome, ativo').order('nome')
      if (resposta.error) throw resposta.error
      return resposta.data
    })
      .then((data) => setEquipe((data || []).filter((p) => p.ativo || p.id === cliente?.vendedor_id)))
      .catch(() => {})
  }, [cliente?.vendedor_id])

  async function salvar(evento) {
    evento.preventDefault()
    const prazoDias = Number.parseInt(formulario.prazo_dias, 10)
    const limite = String(formulario.limite_credito).trim() === '' ? null : lerNumero(formulario.limite_credito)
    if (admin && (!Number.isInteger(prazoDias) || prazoDias < 0 || prazoDias > 365))
      return toasts.erro('O prazo precisa ser de 0 a 365 dias.')
    if (admin && limite !== null && (!Number.isFinite(limite) || limite < 0))
      return toasts.erro('Limite de crédito inválido.')
    setSalvando(true)
    const dados = {
      nome: formulario.nome.trim(),
      documento: textoOuNulo(formulario.documento),
      telefone: textoOuNulo(formulario.telefone),
      email: textoOuNulo(formulario.email),
      observacoes: textoOuNulo(formulario.observacoes),
      ativo: formulario.ativo,
      cep: limparCEP(formulario.cep) || null,
      logradouro: textoOuNulo(formulario.logradouro),
      numero: textoOuNulo(formulario.numero),
      complemento: textoOuNulo(formulario.complemento),
      bairro: textoOuNulo(formulario.bairro),
      cidade: textoOuNulo(formulario.cidade),
      uf: textoOuNulo(formulario.uf),
      ie: textoOuNulo(formulario.ie)?.toUpperCase() ?? null,
      contato: textoOuNulo(formulario.contato),
      pais: textoOuNulo(formulario.pais) || 'Brasil',
      vendedor_id: formulario.vendedor_id || null,
      // só o administrador manda os campos de crédito (para funcionário o banco recusaria)
      ...(admin ? { prazo_liberado: formulario.prazo_liberado, prazo_dias: prazoDias, limite_credito: limite } : {}),
    }
    const temVeiculo = novo && (primeiroVeiculo.placa.trim() || primeiroVeiculo.modelo.trim())
    const dadosVeiculo = temVeiculo
      ? {
          placa: textoOuNulo(primeiroVeiculo.placa)?.toUpperCase() ?? null,
          marca: textoOuNulo(primeiroVeiculo.marca),
          modelo: textoOuNulo(primeiroVeiculo.modelo),
          ano: textoOuNulo(primeiroVeiculo.ano),
          chassi: textoOuNulo(limparChassi(primeiroVeiculo.chassi)),
          serie_motor: textoOuNulo(primeiroVeiculo.serie_motor),
          versao: textoOuNulo(primeiroVeiculo.versao),
          cor: textoOuNulo(primeiroVeiculo.cor),
          combustivel: textoOuNulo(primeiroVeiculo.combustivel),
        }
      : null
    // id_offline: se a internet cair no meio do envio, o cadastro não é duplicado
    const idOff = novoId(),
      idOffV = novoId()
    if (!novo && !estaOnline()) {
      setSalvando(false)
      return toasts.erro('Sem internet: para alterar um cliente é preciso internet. Cliente NOVO pode ser cadastrado.')
    }
    const resposta = !novo
      ? await supabase.from('clientes').update(dados).eq('id', cliente.id).select().single()
      : estaOnline()
        ? await supabase
            .from('clientes')
            .insert({ ...dados, id_offline: idOff })
            .select()
            .single()
        : { error: new Error('sem internet') }
    if (resposta.error && novo && ehErroDeRede(resposta.error)) {
      // SEM INTERNET: guarda na fila; ganha um número provisório até subir
      const local = { ...dados, id: 'off:' + idOff, ativo: true, offline: true }
      const localV = dadosVeiculo
        ? { ...dadosVeiculo, id: 'off:' + idOffV, cliente_id: local.id, ativo: true, offline: true }
        : null
      await enfileirar(
        'cliente',
        {
          id_offline: idOff,
          id_local: local.id,
          dados,
          feito_em: new Date().toISOString(),
          veiculo: dadosVeiculo ? { id_offline: idOffV, id_local: localV.id, dados: dadosVeiculo } : null,
        },
        { titulo: dados.nome, sub: localV ? [localV.placa, localV.modelo].filter(Boolean).join(' ') : dados.documento },
      )
      toasts.ok('Sem internet: cliente guardado neste computador. Ele sobe sozinho quando a internet voltar.')
      setSalvando(false)
      return aoSalvar(local, localV)
    }
    if (resposta.error) {
      setSalvando(false)
      return toasts.erro(mensagemErro(resposta.error))
    }
    let veiculo = null
    if (temVeiculo) {
      const respostaVeiculo = await supabase
        .from('veiculos')
        .insert({ ...dadosVeiculo, cliente_id: resposta.data.id, id_offline: idOffV })
        .select()
        .single()
      if (respostaVeiculo.error)
        toasts.erro('Cliente salvo, mas o veículo não: ' + mensagemPlaca(respostaVeiculo.error))
      else veiculo = respostaVeiculo.data
    }
    toasts.ok(novo ? 'Cliente cadastrado.' : 'Cliente atualizado.')
    setSalvando(false)
    aoSalvar(resposta.data, veiculo)
  }

  async function excluir() {
    if (!confirm(`Excluir o cliente ${cliente.nome}? As vendas dele continuam registradas, só perdem o vínculo.`))
      return
    const { error } = await supabase.from('clientes').delete().eq('id', cliente.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Cliente excluído.')
    aoSalvar(null)
  }

  return (
    <Modal titulo={novo ? 'Novo cliente' : `Editar ${cliente.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>
          Nome / razão social *
          <input
            value={formulario.nome}
            onChange={set('nome')}
            required
            autoFocus
            placeholder="ex.: Transportes Silva Ltda"
          />
        </label>
        <div className="linha-form">
          <CampoCNPJ
            rotulo="CNPJ / CPF"
            aceitaCPF
            valor={formulario.documento}
            toasts={toasts}
            aoMudar={(v) => setFormulario((a) => ({ ...a, documento: v }))}
            aoAchar={(d) => setFormulario((a) => preencherPeloCNPJ(a, d))}
          />
          <label>
            Inscrição estadual (IE)
            <input value={formulario.ie} onChange={set('ie')} placeholder="número ou ISENTO" />
          </label>
        </div>
        <div className="linha-form tres">
          <label>
            Contato
            <input value={formulario.contato} onChange={set('contato')} placeholder="pessoa que atende" />
          </label>
          <label>
            Telefone / WhatsApp
            <input value={formulario.telefone} onChange={set('telefone')} />
          </label>
          <label>
            E-mail
            <input type="email" value={formulario.email} onChange={set('email')} />
          </label>
        </div>
        <label className="estreito">
          Vendedor responsável
          <select value={formulario.vendedor_id} onChange={set('vendedor_id')}>
            <option value="">— nenhum —</option>
            {equipe.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome || 'sem nome'}
                {!p.ativo ? ' (inativo)' : ''}
              </option>
            ))}
          </select>
        </label>
        <CamposEndereco formulario={formulario} setFormulario={setFormulario} toasts={toasts} />
        <fieldset className="grupo">
          <legend>Venda a prazo</legend>
          {admin ? (
            <>
              <label className="check">
                <input type="checkbox" checked={formulario.prazo_liberado} onChange={set('prazo_liberado')} /> Liberado
                para comprar a prazo / boleto
              </label>
              {formulario.prazo_liberado && (
                <div className="linha-form">
                  <label>
                    Prazo para pagar (dias)
                    <input
                      inputMode="numeric"
                      value={formulario.prazo_dias}
                      onChange={set('prazo_dias')}
                      placeholder="30"
                    />
                  </label>
                  <label>
                    Limite de crédito (R$)
                    <input
                      inputMode="decimal"
                      value={formulario.limite_credito}
                      onChange={set('limite_credito')}
                      placeholder="vazio = sem limite"
                    />
                  </label>
                </div>
              )}
            </>
          ) : (
            <p className="dica">
              {formulario.prazo_liberado
                ? `Liberado · prazo ${formulario.prazo_dias} dias${formulario.limite_credito ? ` · limite R$ ${formulario.limite_credito}` : ' · sem limite'}`
                : 'Não liberado'}
              . Só um administrador altera.
            </p>
          )}
        </fieldset>
        <label>
          Observações
          <input
            value={formulario.observacoes}
            onChange={set('observacoes')}
            placeholder="ex.: paga com boleto 28 dias"
          />
        </label>

        {novo && (
          <fieldset className="grupo">
            <legend>Veículo (opcional)</legend>
            <div className="linha-form quatro">
              <label>
                Placa
                <span className="campo-com-botao">
                  <input
                    value={primeiroVeiculo.placa}
                    onChange={setVe('placa')}
                    className="mono"
                    placeholder="ABC1D23"
                  />
                  <BotaoPlaca
                    placa={primeiroVeiculo.placa}
                    toasts={toasts}
                    aoPreencher={(d) => setPrimeiroVeiculo({ ...primeiroVeiculo, ...d })}
                  />
                </span>
              </label>
              <label>
                Marca
                <input value={primeiroVeiculo.marca} onChange={setVe('marca')} placeholder="M.BENZ" />
              </label>
              <label>
                Modelo
                <input value={primeiroVeiculo.modelo} onChange={setVe('modelo')} placeholder="Sprinter 515" />
              </label>
              <label>
                Ano
                <input value={primeiroVeiculo.ano} onChange={setVe('ano')} />
              </label>
            </div>
            <div className="linha-form">
              <label>
                Nº do chassi
                <input
                  value={primeiroVeiculo.chassi}
                  onChange={(e) => setPrimeiroVeiculo({ ...primeiroVeiculo, chassi: limparChassi(e.target.value) })}
                  className="mono"
                  maxLength={22}
                  placeholder="17 caracteres"
                />
              </label>
              <label>
                Série do motor
                <input value={primeiroVeiculo.serie_motor} onChange={setVe('serie_motor')} className="mono" />
              </label>
            </div>
          </fieldset>
        )}
        {!novo && (
          <label className="check">
            <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} /> Cliente ativo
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

export function mensagemPlaca(erro) {
  if (erro?.code === '23505') return 'Já existe um veículo com essa placa.'
  return mensagemErro(erro)
}

export function VeiculoForm({ veiculo, clienteId, admin, toasts, aoFechar, aoSalvar }) {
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
      ? await supabase
          .from('veiculos')
          .insert({ ...dados, cliente_id: clienteId })
          .select()
          .single()
      : await supabase.from('veiculos').update(dados).eq('id', veiculo.id).select().single()
    setSalvando(false)
    if (resposta.error) return toasts.erro(mensagemPlaca(resposta.error))
    toasts.ok(novo ? 'Veículo cadastrado.' : 'Veículo atualizado.')
    aoSalvar(resposta.data)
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
