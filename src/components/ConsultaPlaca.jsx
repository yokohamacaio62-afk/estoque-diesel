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
import { moeda, quando, limparPlaca, placaValida, formatarPlaca } from '../lib/util.js'

// Texto curto do modelo para buscar peças: "SPRINTER 515 CDI" → "sprinter 515"
export const termoBuscaModelo = (v) =>
  String(v?.modelo || '').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).join(' ').toLowerCase()

// Consulta o veículo pela placa (primeiro no cadastro da loja, depois na base nacional).
// aoUsar(veiculo, cliente)   → usar o veículo (ex.: na venda)
// aoBuscarPecas(texto)        → buscar peças para o modelo
export default function ConsultaPlaca({ placaInicial = '', toasts, aoFechar, aoUsar, aoBuscarPecas }) {
  const [placa, setPlaca] = useState(placaInicial)
  const [local, setLocal] = useState(null)        // veículo já cadastrado na loja
  const [res, setRes] = useState(null)            // resposta da consulta nacional
  const [carregando, setCarregando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  async function consultar(e) {
    e?.preventDefault()
    const p = limparPlaca(placa)
    if (!placaValida(p)) return toasts.erro('Placa inválida. Use o formato ABC1234 ou ABC1D23.')
    setCarregando(true); setLocal(null); setRes(null)
    const { data } = await supabase.from('veiculos').select('*, clientes(id, nome)').ilike('placa', p).maybeSingle()
    setLocal(data || null)
    try {
      setRes(await chamarFuncao('consulta-placa', { placa: p }))
    } catch (err) {
      if (!data) toasts.erro(err.message)
      else setRes({ erro: err.message })
    }
    setCarregando(false)
  }

  const v = res?.veiculo
  const nomeModelo = v ? [v.marca, v.modelo].filter(Boolean).join(' ') : local ? [local.marca, local.modelo].filter(Boolean).join(' ') : ''
  const termo = termoBuscaModelo(v || local)

  // Cadastra o veículo (se ainda não existe) ou completa os dados, e devolve para quem chamou.
  async function usar() {
    setSalvando(true)
    try {
      const anos = v ? [v.ano_fabricacao, v.ano_modelo].filter(Boolean).join('/') : null
      const dados = v ? {
        marca: v.marca, modelo: v.modelo, versao: v.versao, cor: v.cor, combustivel: v.combustivel, ano: anos,
      } : {}
      let veiculo = local
      if (local) {
        // completa só o que está vazio no cadastro
        const faltando = Object.fromEntries(Object.entries(dados).filter(([k, val]) => val && !local[k]))
        if (Object.keys(faltando).length) {
          const r = await supabase.from('veiculos').update(faltando).eq('id', local.id).select('*, clientes(id, nome)').single()
          if (!r.error) veiculo = r.data
        }
      } else {
        const r = await supabase.from('veiculos').insert({ placa: limparPlaca(placa), ...dados }).select('*, clientes(id, nome)').single()
        if (r.error) throw r.error
        veiculo = r.data
        toasts.ok('Veículo cadastrado.')
      }
      aoUsar(veiculo, veiculo.clientes || null)
    } catch (err) { toasts.erro(mensagemPlaca(err) || mensagemErro(err)) }
    setSalvando(false)
  }

  return (
    <Modal titulo="Consultar veículo pela placa" aoFechar={aoFechar}>
      <form className="consulta-placa" onSubmit={consultar}>
        <input className="placa-input" value={placa} autoFocus maxLength={8} placeholder="ABC1D23"
          onChange={(e) => setPlaca(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} />
        <button className="btn primario" disabled={carregando}>{carregando ? 'Consultando…' : 'Consultar'}</button>
      </form>

      {local && (
        <div className="placa-local">
          <span className="tag entrada">já cadastrado na loja</span>
          <strong>{[local.marca, local.modelo].filter(Boolean).join(' ') || 'sem modelo'}</strong>
          <small className="sub">
            {[local.ano, local.chassi && 'chassi ' + local.chassi, local.clientes?.nome && 'cliente: ' + local.clientes.nome].filter(Boolean).join(' · ')}
          </small>
        </div>
      )}

      {res?.erro && <p className="caixa-erro">{res.erro}</p>}

      {res && !res.erro && !res.encontrado && (
        <p className="caixa-erro">Placa não encontrada na base nacional. Confira se digitou certo.</p>
      )}

      {v && (
        <div className="placa-resultado">
          <div className="placa-grande">{formatarPlaca(v.placa)}</div>
          <h3>{nomeModelo}</h3>
          {v.versao && <p className="dica">{v.versao}</p>}
          <dl className="placa-dados">
            <div><dt>Ano</dt><dd>{[v.ano_fabricacao, v.ano_modelo].filter(Boolean).join(' / ') || '—'}</dd></div>
            <div><dt>Cor</dt><dd>{v.cor || '—'}</dd></div>
            <div><dt>Combustível</dt><dd>{v.combustivel || '—'}</dd></div>
            <div><dt>Tipo</dt><dd>{v.tipo || '—'}</dd></div>
            <div><dt>Cidade</dt><dd>{[v.cidade, v.uf].filter(Boolean).join(' / ') || '—'}</dd></div>
            <div><dt>FIPE</dt><dd>{v.fipe_valor ? moeda(v.fipe_valor) : '—'}{v.fipe_codigo ? <small className="sub">{v.fipe_codigo}</small> : null}</dd></div>
          </dl>
          <p className="dica">
            {res.cache ? `Dados guardados de ${quando(res.consultado_em)} — consulta sem custo.` : 'Consulta feita agora na base nacional.'}
          </p>
        </div>
      )}

      {(v || local) && (
        <div className="acoes-form quebra">
          {aoBuscarPecas && termo && (
            <button type="button" className="btn" onClick={() => aoBuscarPecas(termo)}>Buscar peças para “{termo}”</button>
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
