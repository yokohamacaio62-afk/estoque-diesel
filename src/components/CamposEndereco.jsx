/*
 * CamposEndereco.jsx
 * ==================
 * Campos de ENDEREÇO (CEP, rua, número, complemento, bairro, cidade, estado), usados no cadastro de
 * clientes, de fornecedores e nos dados fiscais da loja. Ao digitar o CEP completo, busca rua, bairro,
 * cidade, estado e o código do município no IBGE (ViaCEP), que a nota fiscal exige.
 * Se a cidade ou o estado forem trocados à mão, o código do município é apagado (para não ficar errado).
 */
import { useState } from 'react'
import { limparCEP, formatarCEP, buscarCEP } from '../lib/documentos.js'

const ESTADOS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
]

// Campos de endereço do cliente. Ao digitar o CEP completo, busca rua, bairro, cidade e estado.
export default function CamposEndereco({ formulario, setFormulario, toasts, comPais = true }) {
  const [buscando, setBuscando] = useState(false)
  const set = (k) => (e) => setFormulario((atual) => ({ ...atual, [k]: e.target.value }))
  // cidade/estado digitados à mão: o código do IBGE antigo deixa de valer (volta pelo CEP)
  const setLugar = (k) => (e) => setFormulario((atual) => ({ ...atual, [k]: e.target.value, codigo_municipio: '' }))

  async function preencherPeloCEP(cep) {
    if (limparCEP(cep).length !== 8) return
    setBuscando(true)
    const endereco = await buscarCEP(cep)
    setBuscando(false)
    if (!endereco) return toasts.erro('CEP não encontrado. Preencha o endereço à mão.')
    setFormulario((atual) => ({
      ...atual,
      logradouro: endereco.logradouro || atual.logradouro,
      bairro: endereco.bairro || atual.bairro,
      cidade: endereco.cidade || atual.cidade,
      uf: endereco.uf || atual.uf,
      codigo_municipio: endereco.ibge || '',
    }))
  }

  return (
    <fieldset className="grupo">
      <legend>Endereço</legend>
      <label className="estreito">
        CEP
        <span className="campo-com-botao">
          <input
            value={formulario.cep}
            inputMode="numeric"
            placeholder="00000-000"
            onChange={(evento) => {
              const cep = formatarCEP(evento.target.value)
              setFormulario((atual) => ({ ...atual, cep }))
              if (limparCEP(cep).length === 8 && limparCEP(cep) !== limparCEP(formulario.cep)) preencherPeloCEP(cep)
            }}
          />
          <button
            type="button"
            className="btn mini"
            disabled={buscando}
            onClick={() => preencherPeloCEP(formulario.cep)}
          >
            {buscando ? 'Buscando…' : 'Buscar CEP'}
          </button>
        </span>
      </label>
      <div className="linha-form tres">
        <label>
          Rua
          <input value={formulario.logradouro} onChange={set('logradouro')} placeholder="ex.: Rua Tibúrcio de Sousa" />
        </label>
        <label>
          Número
          <input value={formulario.numero} onChange={set('numero')} />
        </label>
        <label>
          Complemento
          <input value={formulario.complemento} onChange={set('complemento')} placeholder="sala, galpão, bloco…" />
        </label>
      </div>
      <div className="linha-form tres">
        <label>
          Bairro
          <input value={formulario.bairro} onChange={set('bairro')} />
        </label>
        <label>
          Cidade
          <input value={formulario.cidade} onChange={setLugar('cidade')} />
        </label>
        <label>
          Estado
          <select value={formulario.uf} onChange={setLugar('uf')}>
            <option value="">—</option>
            {ESTADOS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="dica">
        Código do município (IBGE, vai na nota fiscal):{' '}
        {formulario.codigo_municipio ? (
          <b className="mono">{formulario.codigo_municipio}</b>
        ) : (
          'ainda não tem — clique em "Buscar CEP"'
        )}
      </p>
      {comPais && (
        <label className="estreito">
          País
          <input value={formulario.pais} onChange={set('pais')} />
        </label>
      )}
    </fieldset>
  )
}
