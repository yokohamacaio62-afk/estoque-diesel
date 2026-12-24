/*
 * BotaoPlaca.jsx
 * ==============
 * Consulta de placa usada nos formulários de cliente e de veículo:
 * - BotaoPlaca: botão "Consultar placa" que preenche marca, modelo, versão, ano, cor e combustível
 *   (função do servidor "consulta-placa").
 * - mensagemPlaca(): traduz o erro de placa repetida.
 */
import { useState } from 'react'
import { chamarFuncao, mensagemErro } from '../lib/supabase.js'
import { limparPlaca, placaValida } from '../lib/documentos.js'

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

export function BotaoPlaca({ placa, toasts, aoPreencher }) {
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

export function mensagemPlaca(erro) {
  if (erro?.code === '23505') return 'Já existe um veículo com essa placa.'
  return mensagemErro(erro)
}
