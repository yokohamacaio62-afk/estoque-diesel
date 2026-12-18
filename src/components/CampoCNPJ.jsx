/*
 * CampoCNPJ.jsx
 * =============
 * Campo de CNPJ com o botão "Buscar CNPJ" (igual ao CEP): ao digitar os 14 números (ou clicar no botão),
 * busca o cadastro da empresa na Receita (BrasilAPI) e chama aoAchar(dados) para preencher o formulário:
 * razão social, nome fantasia, telefone, e-mail e endereço completo (lib/documentos.js: buscarCNPJ).
 * - aceitaCPF: no cliente o campo também serve para CPF (só busca quando tem 14 números).
 * - Empresa que não está ATIVA na Receita (baixada, suspensa…) mostra um aviso.
 */
import { useState } from 'react'
import { limparCNPJ, formatarCNPJ, cnpjValido, buscarCNPJ } from '../lib/documentos.js'

export default function CampoCNPJ({
  rotulo = 'CNPJ',
  valor,
  aoMudar,
  aoAchar,
  toasts,
  aceitaCPF = false,
  autoFocus = false,
}) {
  const [buscando, setBuscando] = useState(false)
  const [situacao, setSituacao] = useState('')

  async function buscar(cnpjDigitado) {
    if (limparCNPJ(cnpjDigitado).length !== 14) return toasts.erro('Digite o CNPJ completo (14 números).')
    if (!cnpjValido(cnpjDigitado)) return toasts.erro('CNPJ inválido: confira os números.')
    setBuscando(true)
    try {
      const empresa = await buscarCNPJ(cnpjDigitado)
      if (!empresa) return toasts.erro('CNPJ não encontrado na Receita. Preencha à mão.')
      setSituacao(empresa.situacao)
      aoAchar(empresa)
      toasts.ok(`${empresa.nome_fantasia || empresa.razao_social}: cadastro preenchido pela Receita.`)
    } catch (erro) {
      toasts.erro(
        /fetch|network|Failed/i.test(erro.message || '')
          ? 'Sem conexão com o serviço de CNPJ. Preencha à mão ou tente de novo.'
          : erro.message,
      )
    } finally {
      setBuscando(false)
    }
  }

  function mudar(evento) {
    const digitos = limparCNPJ(evento.target.value)
    // CNPJ: formata enquanto digita; no cliente, CPF (11 números) fica como a pessoa digitou
    const textoDigitado = aceitaCPF && digitos.length <= 11 ? evento.target.value : formatarCNPJ(evento.target.value)
    aoMudar(textoDigitado)
    setSituacao('')
    if (digitos.length === 14 && digitos !== limparCNPJ(valor) && cnpjValido(digitos)) buscar(digitos)
  }

  return (
    <label>
      {rotulo}
      <span className="campo-com-botao">
        <input
          value={valor}
          onChange={mudar}
          inputMode="numeric"
          autoFocus={autoFocus}
          placeholder={aceitaCPF ? '00.000.000/0000-00 ou CPF' : '00.000.000/0000-00'}
        />
        <button type="button" className="btn mini" disabled={buscando} onClick={() => buscar(valor)}>
          {buscando ? 'Buscando…' : 'Buscar CNPJ'}
        </button>
      </span>
      {situacao && situacao.toUpperCase() !== 'ATIVA' && (
        <small className="txt-erro">Atenção: CNPJ {situacao.toLowerCase()} na Receita.</small>
      )}
    </label>
  )
}
