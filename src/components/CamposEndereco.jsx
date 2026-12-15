/*
 * CamposEndereco.jsx
 * ==================
 * Campos de ENDEREÇO (CEP, rua, número, complemento, bairro, cidade, estado), usados no cadastro de
 * clientes e de fornecedores. Ao digitar o CEP completo, busca rua, bairro, cidade e estado (ViaCEP).
 */
import { useState } from 'react'
import { limparCEP, formatarCEP, buscarCEP } from '../lib/util.js'

const ESTADOS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR',
  'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']

// Campos de endereço do cliente. Ao digitar o CEP completo, busca rua, bairro, cidade e estado.
export default function CamposEndereco({ f, setF, toasts, comPais = true }) {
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
      {comPais && <label className="estreito">País<input value={f.pais} onChange={set('pais')} /></label>}
    </fieldset>
  )
}
