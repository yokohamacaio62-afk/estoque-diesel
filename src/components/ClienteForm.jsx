/*
 * ClienteForm.jsx
 * ===============
 * Formulário de CLIENTE (com o 1º veículo opcional). O de veículo fica em VeiculoForm.jsx.
 * O botão "Consultar placa" (BotaoPlaca.jsx) preenche marca, modelo, versão, ano, cor e combustível.
 * O CEP preenche rua, bairro, cidade, estado e o código do município (IBGE) automaticamente (ViaCEP).
 * "Situação na IE" (indicador_ie) vai na nota fiscal: 1 contribuinte, 2 isento, 9 não contribuinte. O CNPJ (14 números) preenche
 * razão social, telefone, e-mail e endereço pela Receita (components/CampoCNPJ.jsx).
 * Venda a prazo (liberação, prazo e limite de crédito): só administrador altera
 * (o banco também bloqueia, ver migração supabase/migrations/20261108000000_v8_cliente_prazo_receber.sql).
 */
import { useEffect, useState } from 'react'
import Modal from './ui/Modal.jsx'
import RodapeForm from './ui/RodapeForm.jsx'
import CamposEndereco from './CamposEndereco.jsx'
import CampoCNPJ from './CampoCNPJ.jsx'
import { BotaoPlaca, mensagemPlaca } from './BotaoPlaca.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { comCache, estaOnline, ehErroDeRede, enfileirar, novoId } from '../lib/offline.js'
import { limparCEP, formatarCEP, limparChassi, contatoEEnderecoDaEmpresa } from '../lib/documentos.js'
import { lerNumero, textoOuNulo } from '../lib/formatos.js'
import { INDICADORES_IE, indicadorPelaIE } from '../lib/notaFiscal.js'
import { alterarCliente, criarCliente, criarVeiculo, excluirCliente } from '../lib/api/clientes.js'
import { listarEquipe } from '../lib/api/equipe.js'
import { useFormulario } from '../lib/formulario.js'

// Preenche o cliente com o cadastro da Receita: nome, telefone e e-mail só se estiverem vazios; endereço inteiro.
const preencherPeloCNPJ = (atual, empresa) => ({
  ...atual,
  nome: atual.nome?.trim() ? atual.nome : empresa.razao_social,
  ...contatoEEnderecoDaEmpresa(atual, empresa),
})

export default function ClienteForm({ cliente, nomeInicial, admin, toasts, aoFechar, aoSalvar }) {
  const novo = !cliente
  const [formulario, setFormulario, set] = useFormulario(() => ({
    nome: cliente?.nome ?? nomeInicial ?? '',
    documento: cliente?.documento ?? '',
    telefone: cliente?.telefone ?? '',
    email: cliente?.email ?? '',
    observacoes: cliente?.observacoes ?? '',
    ie: cliente?.ie ?? '',
    indicador_ie: String(cliente?.indicador_ie ?? 9),
    codigo_municipio: cliente?.codigo_municipio ?? '',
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
  const setVe = (k) => (e) => setPrimeiroVeiculo({ ...primeiroVeiculo, [k]: e.target.value })

  // Lista de vendedores (equipe ativa) para escolher o responsável pelo cliente
  useEffect(() => {
    comCache('equipe', async () => {
      const resposta = await listarEquipe()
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
      codigo_municipio: textoOuNulo(formulario.codigo_municipio),
      ie: textoOuNulo(formulario.ie)?.toUpperCase() ?? null,
      indicador_ie: Number(formulario.indicador_ie) || 9,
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
      ? await alterarCliente(cliente.id, dados)
      : estaOnline()
        ? await criarCliente({ ...dados, id_offline: idOff })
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
      const respostaVeiculo = await criarVeiculo({ ...dadosVeiculo, cliente_id: resposta.data.id, id_offline: idOffV })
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
    const { error } = await excluirCliente(cliente.id)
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
            <input
              value={formulario.ie}
              onChange={(e) => {
                const ie = e.target.value
                setFormulario((a) => ({ ...a, ie, indicador_ie: String(indicadorPelaIE(ie)) }))
              }}
              placeholder="número ou ISENTO"
            />
          </label>
          <label title="Vai na nota fiscal. Muda sozinho ao digitar a IE; confira com o financeiro se tiver dúvida.">
            Situação na IE
            <select value={formulario.indicador_ie} onChange={set('indicador_ie')}>
              {INDICADORES_IE.map((op) => (
                <option key={op.valor} value={op.valor}>
                  {op.texto}
                </option>
              ))}
            </select>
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
        <RodapeForm salvando={salvando} aoCancelar={aoFechar} aoExcluir={!novo && admin ? excluir : null} />
      </form>
    </Modal>
  )
}
