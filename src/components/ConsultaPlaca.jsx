/*
 * ConsultaPlaca.jsx
 * =================
 * Janela "Consultar veículo pela placa".
 * 1) procura a placa nos veículos já cadastrados na loja (grátis);
 * 2) chama a função do servidor "consulta-placa" (supabase/functions/consulta-placa),
 *    que consulta a base nacional (consultadeplaca.net) e guarda o resultado — consultar a
 *    mesma placa de novo não é cobrado.
 * - termoBuscaModelo(): transforma o modelo em texto de busca de peças ("SPRINTER 515 CDI" → "sprinter 515").
 */
import { useState } from 'react'
import Modal from './Modal.jsx'
import { supabase, chamarFuncao, mensagemErro } from '../lib/supabase.js'
import { mensagemPlaca } from './ClienteForm.jsx'
import { moeda } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'
import { limparPlaca, placaValida, formatarPlaca } from '../lib/documentos.js'

// Texto curto do modelo para buscar peças: "SPRINTER 515 CDI" → "sprinter 515"
export const termoBuscaModelo = (veiculo) =>
  String(veiculo?.modelo || '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join(' ')
    .toLowerCase()

// Consulta o veículo pela placa (primeiro no cadastro da loja, depois na base nacional).
// aoUsar(veiculo, cliente)   → usar o veículo (ex.: na venda)
// aoBuscarPecas(texto)        → buscar peças para o modelo
export default function ConsultaPlaca({ placaInicial = '', toasts, aoFechar, aoUsar, aoBuscarPecas }) {
  const [placa, setPlaca] = useState(placaInicial)
  const [local, setLocal] = useState(null) // veículo já cadastrado na loja
  const [resultado, setResultado] = useState(null) // resposta da consulta nacional
  const [carregando, setCarregando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  async function consultar(evento) {
    evento?.preventDefault()
    const placaLimpa = limparPlaca(placa)
    if (!placaValida(placaLimpa)) return toasts.erro('Placa inválida. Use o formato ABC1234 ou ABC1D23.')
    setCarregando(true)
    setLocal(null)
    setResultado(null)
    const { data } = await supabase
      .from('veiculos')
      .select('*, clientes(id, nome)')
      .ilike('placa', placaLimpa)
      .maybeSingle()
    setLocal(data || null)
    try {
      setResultado(await chamarFuncao('consulta-placa', { placa: placaLimpa }))
    } catch (erro) {
      if (!data) toasts.erro(erro.message)
      else setResultado({ erro: erro.message })
    }
    setCarregando(false)
  }

  const dadosVeiculo = resultado?.veiculo
  const nomeModelo = dadosVeiculo
    ? [dadosVeiculo.marca, dadosVeiculo.modelo].filter(Boolean).join(' ')
    : local
      ? [local.marca, local.modelo].filter(Boolean).join(' ')
      : ''
  const termo = termoBuscaModelo(dadosVeiculo || local)

  // Cadastra o veículo (se ainda não existe) ou completa os dados, e devolve para quem chamou.
  async function usar() {
    setSalvando(true)
    try {
      const anos = dadosVeiculo
        ? [dadosVeiculo.ano_fabricacao, dadosVeiculo.ano_modelo].filter(Boolean).join('/')
        : null
      const dados = dadosVeiculo
        ? {
            marca: dadosVeiculo.marca,
            modelo: dadosVeiculo.modelo,
            versao: dadosVeiculo.versao,
            cor: dadosVeiculo.cor,
            combustivel: dadosVeiculo.combustivel,
            ano: anos,
          }
        : {}
      let veiculo = local
      if (local) {
        // completa só o que está vazio no cadastro
        const faltando = Object.fromEntries(Object.entries(dados).filter(([k, valor]) => valor && !local[k]))
        if (Object.keys(faltando).length) {
          const resposta = await supabase
            .from('veiculos')
            .update(faltando)
            .eq('id', local.id)
            .select('*, clientes(id, nome)')
            .single()
          if (!resposta.error) veiculo = resposta.data
        }
      } else {
        const resposta = await supabase
          .from('veiculos')
          .insert({ placa: limparPlaca(placa), ...dados })
          .select('*, clientes(id, nome)')
          .single()
        if (resposta.error) throw resposta.error
        veiculo = resposta.data
        toasts.ok('Veículo cadastrado.')
      }
      aoUsar(veiculo, veiculo.clientes || null)
    } catch (erro) {
      toasts.erro(mensagemPlaca(erro) || mensagemErro(erro))
    }
    setSalvando(false)
  }

  return (
    <Modal titulo="Consultar veículo pela placa" aoFechar={aoFechar}>
      <form className="consulta-placa" onSubmit={consultar}>
        <input
          className="placa-input"
          value={placa}
          autoFocus
          maxLength={8}
          placeholder="ABC1D23"
          onChange={(e) => setPlaca(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
        />
        <button className="btn primario" disabled={carregando}>
          {carregando ? 'Consultando…' : 'Consultar'}
        </button>
      </form>

      {local && (
        <div className="placa-local">
          <span className="tag entrada">já cadastrado na loja</span>
          <strong>{[local.marca, local.modelo].filter(Boolean).join(' ') || 'sem modelo'}</strong>
          <small className="sub">
            {[
              local.ano,
              local.chassi && 'chassi ' + local.chassi,
              local.clientes?.nome && 'cliente: ' + local.clientes.nome,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
      )}

      {resultado?.erro && <p className="caixa-erro">{resultado.erro}</p>}

      {resultado && !resultado.erro && !resultado.encontrado && (
        <p className="caixa-erro">Placa não encontrada na base nacional. Confira se digitou certo.</p>
      )}

      {dadosVeiculo && (
        <div className="placa-resultado">
          <div className="placa-grande">{formatarPlaca(dadosVeiculo.placa)}</div>
          <h3>{nomeModelo}</h3>
          {dadosVeiculo.versao && <p className="dica">{dadosVeiculo.versao}</p>}
          <dl className="placa-dados">
            <div>
              <dt>Ano</dt>
              <dd>{[dadosVeiculo.ano_fabricacao, dadosVeiculo.ano_modelo].filter(Boolean).join(' / ') || '—'}</dd>
            </div>
            <div>
              <dt>Cor</dt>
              <dd>{dadosVeiculo.cor || '—'}</dd>
            </div>
            <div>
              <dt>Combustível</dt>
              <dd>{dadosVeiculo.combustivel || '—'}</dd>
            </div>
            <div>
              <dt>Tipo</dt>
              <dd>{dadosVeiculo.tipo || '—'}</dd>
            </div>
            <div>
              <dt>Cidade</dt>
              <dd>{[dadosVeiculo.cidade, dadosVeiculo.uf].filter(Boolean).join(' / ') || '—'}</dd>
            </div>
            <div>
              <dt>FIPE</dt>
              <dd>
                {dadosVeiculo.fipe_valor ? moeda(dadosVeiculo.fipe_valor) : '—'}
                {dadosVeiculo.fipe_codigo ? <small className="sub">{dadosVeiculo.fipe_codigo}</small> : null}
              </dd>
            </div>
          </dl>
          <p className="dica">
            {resultado.cache
              ? `Dados guardados de ${quando(resultado.consultado_em)} — consulta sem custo.`
              : 'Consulta feita agora na base nacional.'}
          </p>
        </div>
      )}

      {(dadosVeiculo || local) && (
        <div className="acoes-form quebra">
          {aoBuscarPecas && termo && (
            <button type="button" className="btn" onClick={() => aoBuscarPecas(termo)}>
              Buscar peças para “{termo}”
            </button>
          )}
          <span className="espaco" />
          {aoUsar && (
            <button type="button" className="btn primario" disabled={salvando} onClick={usar}>
              {salvando ? 'Salvando…' : local ? 'Usar este veículo' : 'Cadastrar e usar'}
            </button>
          )}
        </div>
      )}
    </Modal>
  )
}
