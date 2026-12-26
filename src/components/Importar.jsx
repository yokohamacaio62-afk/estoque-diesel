/*
 * Importar.jsx
 * ============
 * Importação de peças por planilha CSV (botão “Importar” em Peças).
 * - MAPA: nomes de coluna aceitos (sem acento, minúsculo) → campo do banco.
 *   Para aceitar outro nome de coluna da sua planilha, acrescente uma linha no MAPA.
 * - Códigos que já existem são ignorados. A coluna "estoque" vira uma entrada inicial.
 */
import { useState } from 'react'
import Modal from './ui/Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { lerCSV, gerarCSV, baixarArquivo } from '../lib/arquivos.js'
import { lerNumero } from '../lib/formatos.js'
import { normalizar } from '../lib/busca.js'
import { limparCFOP, limparCST, limparNCM } from '../lib/documentos.js'
import { registrarMovimentacao } from '../lib/api/movimentacoes.js'
import { criarPecasEmLote } from '../lib/api/pecas.js'

// Nomes de coluna aceitos (sem acento, minúsculo) → campo no banco
const MAPA = {
  codigo: 'codigo',
  'codigo interno': 'codigo',
  cod: 'codigo',
  'codigo original': 'codigo_original',
  original: 'codigo_original',
  oem: 'codigo_original',
  'codigo fabricante': 'codigo_fabricante',
  fabricante: 'codigo_fabricante',
  descricao: 'descricao',
  produto: 'descricao',
  nome: 'descricao',
  marca: 'marca',
  categoria: 'categoria',
  grupo: 'categoria',
  aplicacao: 'aplicacao',
  veiculo: 'aplicacao',
  veiculos: 'aplicacao',
  localizacao: 'localizacao',
  local: 'localizacao',
  prateleira: 'localizacao',
  unidade: 'unidade',
  un: 'unidade',
  custo: 'custo',
  'preco custo': 'custo',
  preco: 'preco_venda',
  'preco venda': 'preco_venda',
  'preco de venda': 'preco_venda',
  venda: 'preco_venda',
  'estoque minimo': 'estoque_minimo',
  minimo: 'estoque_minimo',
  estoque: 'estoque',
  quantidade: 'estoque',
  qtd: 'estoque',
  saldo: 'estoque',
  observacoes: 'observacoes',
  obs: 'observacoes',
  ncm: 'ncm',
  'classificacao fiscal': 'ncm',
  cst: 'cst',
  csosn: 'cst',
  cfop: 'cfop',
  icms: 'icms_pct',
  '% icms': 'icms_pct',
  'icms %': 'icms_pct',
  ipi: 'ipi_pct',
  '% ipi': 'ipi_pct',
  'ipi %': 'ipi_pct',
  altura: 'altura_cm',
  'altura cm': 'altura_cm',
  largura: 'largura_cm',
  'largura cm': 'largura_cm',
  comprimento: 'comprimento_cm',
  'comprimento cm': 'comprimento_cm',
  peso: 'peso_kg',
  'peso kg': 'peso_kg',
}
const NUMERICOS = ['custo', 'preco_venda', 'estoque_minimo', 'estoque']
const MEDIDAS = ['altura_cm', 'largura_cm', 'comprimento_cm', 'peso_kg'] // vazio = não informado

export default function Importar({ produtos, toasts, aoFechar, aoSalvar }) {
  const [previa, setPrevia] = useState(null)
  const [progresso, setProgresso] = useState('')

  function baixarModelo() {
    const colunas = [
      'codigo',
      'codigo original',
      'codigo fabricante',
      'descricao',
      'marca',
      'categoria',
      'aplicacao',
      'localizacao',
      'unidade',
      'custo',
      'preco venda',
      'estoque minimo',
      'estoque',
      'ncm',
      'cst',
      'cfop',
      'icms',
      'ipi',
      'altura cm',
      'largura cm',
      'comprimento cm',
      'peso kg',
    ]
    const exemplo = [
      'FO-0001',
      'A6511800109',
      'W 712/80',
      'Filtro de óleo',
      'Mann',
      'Filtros',
      'Sprinter 415/515 CDI',
      'A1',
      'UN',
      '28,50',
      '49,90',
      '5',
      '12',
      '8421.23.00',
      '000',
      '5.102',
      '18',
      '0',
      '10',
      '9',
      '9',
      '0,350',
    ]
    baixarArquivo(
      gerarCSV(
        [exemplo],
        colunas.map((c, i) => ({ titulo: c, valor: (l) => l[i] })),
      ),
      'modelo-importacao.csv',
    )
  }

  async function lerArquivo(evento) {
    const arquivo = evento.target.files?.[0]
    if (!arquivo) return
    const texto = await arquivo.text()
    const linhas = lerCSV(texto)
    if (linhas.length < 2) return toasts.erro('O arquivo está vazio ou sem cabeçalho.')
    const cabecalho = linhas[0].map(
      (c) =>
        MAPA[
          normalizar(c)
            .trim()
            .replace(/[_\-.]+/g, ' ')
        ] || null,
    )
    if (!cabecalho.includes('codigo') || !cabecalho.includes('descricao'))
      return toasts.erro('O arquivo precisa ter as colunas "codigo" e "descricao". Baixe o modelo.')

    const existentes = new Set(produtos.map((p) => p.codigo.toUpperCase()))
    const vistos = new Set()
    const novos = [],
      repetidos = [],
      erros = []
    linhas.slice(1).forEach((linha, i) => {
      const registro = {}
      cabecalho.forEach((campo, j) => {
        if (campo) registro[campo] = (linha[j] ?? '').trim()
      })
      registro.codigo = (registro.codigo || '').toUpperCase()
      if (!registro.codigo || !registro.descricao) return erros.push(`Linha ${i + 2}: sem código ou descrição`)
      for (const campo of NUMERICOS) {
        if (registro[campo] !== undefined) {
          registro[campo] = lerNumero(registro[campo])
          if (!Number.isFinite(registro[campo]) || registro[campo] < 0)
            return erros.push(`Linha ${i + 2}: valor inválido em ${campo}`)
        }
      }
      for (const medida of MEDIDAS) {
        if (registro[medida] !== undefined && registro[medida] !== '') {
          registro[medida] = lerNumero(registro[medida])
          if (!Number.isFinite(registro[medida]) || registro[medida] < 0)
            return erros.push(`Linha ${i + 2}: valor inválido em ${medida.replace('_', ' ')}`)
        }
      }
      if (registro.ncm !== undefined && registro.ncm !== '') {
        registro.ncm = limparNCM(registro.ncm)
        if (registro.ncm.length !== 8) return erros.push(`Linha ${i + 2}: NCM precisa ter 8 números`)
      }
      if (registro.cst !== undefined && registro.cst !== '') {
        registro.cst = limparCST(registro.cst)
        if (registro.cst.length < 2) return erros.push(`Linha ${i + 2}: CST precisa ter 2 ou 3 números`)
      }
      if (registro.cfop !== undefined && registro.cfop !== '') {
        registro.cfop = limparCFOP(registro.cfop)
        if (registro.cfop.length !== 4) return erros.push(`Linha ${i + 2}: CFOP precisa ter 4 números`)
      }
      for (const campo of ['icms_pct', 'ipi_pct']) {
        if (registro[campo] !== undefined && registro[campo] !== '') {
          registro[campo] = lerNumero(String(registro[campo]).replace('%', ''))
          if (!(registro[campo] >= 0 && registro[campo] <= 100))
            return erros.push(`Linha ${i + 2}: ${campo === 'icms_pct' ? 'ICMS' : 'IPI'} precisa ser de 0 a 100`)
        }
      }
      if (existentes.has(registro.codigo) || vistos.has(registro.codigo)) return repetidos.push(registro.codigo)
      vistos.add(registro.codigo)
      for (const campo of Object.keys(registro)) if (registro[campo] === '') registro[campo] = null
      registro.unidade = (registro.unidade || 'UN').toUpperCase()
      novos.push(registro)
    })
    setPrevia({ novos, repetidos, erros, nome: arquivo.name })
  }

  async function importar() {
    const { novos } = previa
    let feitos = 0
    try {
      for (let i = 0; i < novos.length; i += 300) {
        const lote = novos.slice(i, i + 300)
        const { data, error } = await criarPecasEmLote(lote.map(({ estoque: _e, ...r }) => r))
        if (error) throw error
        const idPorCodigo = Object.fromEntries(data.map((d) => [d.codigo, d.id]))
        const movimentos = lote
          .filter((r) => r.estoque > 0)
          .map((r) => ({
            produto_id: idPorCodigo[r.codigo],
            tipo: 'entrada',
            quantidade: r.estoque,
            observacao: 'Estoque inicial (importação)',
          }))
        if (movimentos.length) {
          const resposta = await registrarMovimentacao(movimentos)
          if (resposta.error) throw resposta.error
        }
        feitos += lote.length
        setProgresso(`${feitos} de ${novos.length}…`)
      }
      toasts.ok(`${feitos} peças importadas.`)
      aoSalvar()
    } catch (erro) {
      toasts.erro(`Parou em ${feitos} peças: ${mensagemErro(erro)}`)
      setProgresso('')
      aoSalvar()
    }
  }

  return (
    <Modal titulo="Importar peças (planilha)" aoFechar={aoFechar}>
      <div className="form">
        <p className="dica">
          No Excel, salve sua planilha como <b>CSV</b> (Arquivo › Salvar como › CSV). A primeira linha precisa ter os
          nomes das colunas. Obrigatórias: <b>codigo</b> e <b>descricao</b>. A coluna <b>estoque</b> vira uma entrada de
          “estoque inicial”. Códigos que já existem são ignorados.
        </p>
        <button type="button" className="btn" onClick={baixarModelo}>
          Baixar planilha modelo
        </button>
        <label className="arquivo">
          Escolher arquivo CSV
          <input type="file" accept=".csv,text/csv" onChange={lerArquivo} />
        </label>

        {previa && (
          <div className="previa-import">
            <p>
              <b>{previa.nome}</b>
            </p>
            <p className="ok">✔ {previa.novos.length} peças novas para importar</p>
            {previa.repetidos.length > 0 && (
              <p className="aviso">
                ↷ {previa.repetidos.length} ignoradas (código já existe): {previa.repetidos.slice(0, 8).join(', ')}
                {previa.repetidos.length > 8 ? '…' : ''}
              </p>
            )}
            {previa.erros.length > 0 && (
              <div className="aviso">
                ✖ {previa.erros.length} linhas com problema:
                <ul>
                  {previa.erros.slice(0, 8).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="acoes-form">
          <span className="espaco" />
          {progresso && <span className="dica">{progresso}</span>}
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={!previa?.novos.length || !!progresso} onClick={importar}>
            Importar {previa?.novos.length || ''} peças
          </button>
        </div>
      </div>
    </Modal>
  )
}
