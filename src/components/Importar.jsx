/*
 * Importar.jsx
 * ============
 * Importação de peças por planilha CSV (botão “Importar” em Peças).
 * - MAPA: nomes de coluna aceitos (sem acento, minúsculo) → campo do banco.
 *   Para aceitar outro nome de coluna da sua planilha, acrescente uma linha no MAPA.
 * - Códigos que já existem são ignorados. A coluna "estoque" vira uma entrada inicial.
 */
import { useState } from 'react'
import Modal from './Modal.jsx'
import { supabase, mensagemErro } from '../lib/supabase.js'
import { lerCSV, lerNumero, normalizar, gerarCSV, baixarArquivo, limparNCM } from '../lib/util.js'

// Nomes de coluna aceitos (sem acento, minúsculo) → campo no banco
const MAPA = {
  codigo: 'codigo', 'codigo interno': 'codigo', cod: 'codigo',
  'codigo original': 'codigo_original', original: 'codigo_original', oem: 'codigo_original',
  'codigo fabricante': 'codigo_fabricante', fabricante: 'codigo_fabricante',
  descricao: 'descricao', produto: 'descricao', nome: 'descricao',
  marca: 'marca', categoria: 'categoria', grupo: 'categoria',
  aplicacao: 'aplicacao', veiculo: 'aplicacao', veiculos: 'aplicacao',
  localizacao: 'localizacao', local: 'localizacao', prateleira: 'localizacao',
  unidade: 'unidade', un: 'unidade',
  custo: 'custo', 'preco custo': 'custo',
  preco: 'preco_venda', 'preco venda': 'preco_venda', 'preco de venda': 'preco_venda', venda: 'preco_venda',
  'estoque minimo': 'estoque_minimo', minimo: 'estoque_minimo',
  estoque: 'estoque', quantidade: 'estoque', qtd: 'estoque', saldo: 'estoque',
  observacoes: 'observacoes', obs: 'observacoes',
  ncm: 'ncm', 'classificacao fiscal': 'ncm',
  altura: 'altura_cm', 'altura cm': 'altura_cm',
  largura: 'largura_cm', 'largura cm': 'largura_cm',
  comprimento: 'comprimento_cm', 'comprimento cm': 'comprimento_cm',
  peso: 'peso_kg', 'peso kg': 'peso_kg',
}
const NUMERICOS = ['custo', 'preco_venda', 'estoque_minimo', 'estoque']
const MEDIDAS = ['altura_cm', 'largura_cm', 'comprimento_cm', 'peso_kg'] // vazio = não informado

export default function Importar({ produtos, toasts, aoFechar, aoSalvar }) {
  const [previa, setPrevia] = useState(null)
  const [progresso, setProgresso] = useState('')

  function baixarModelo() {
    const cols = ['codigo', 'codigo original', 'codigo fabricante', 'descricao', 'marca', 'categoria',
      'aplicacao', 'localizacao', 'unidade', 'custo', 'preco venda', 'estoque minimo', 'estoque',
      'ncm', 'altura cm', 'largura cm', 'comprimento cm', 'peso kg']
    const ex = ['FO-0001', 'A6511800109', 'W 712/80', 'Filtro de óleo', 'Mann', 'Filtros',
      'Sprinter 415/515 CDI', 'A1', 'UN', '28,50', '49,90', '5', '12',
      '8421.23.00', '10', '9', '9', '0,350']
    baixarArquivo(gerarCSV([ex], cols.map((c, i) => ({ titulo: c, valor: (l) => l[i] }))), 'modelo-importacao.csv')
  }

  async function lerArquivo(e) {
    const arq = e.target.files?.[0]
    if (!arq) return
    const texto = await arq.text()
    const linhas = lerCSV(texto)
    if (linhas.length < 2) return toasts.erro('O arquivo está vazio ou sem cabeçalho.')
    const cab = linhas[0].map((c) => MAPA[normalizar(c).trim().replace(/[_\-.]+/g, ' ')] || null)
    if (!cab.includes('codigo') || !cab.includes('descricao'))
      return toasts.erro('O arquivo precisa ter as colunas "codigo" e "descricao". Baixe o modelo.')

    const existentes = new Set(produtos.map((p) => p.codigo.toUpperCase()))
    const vistos = new Set()
    const novos = [], repetidos = [], erros = []
    linhas.slice(1).forEach((l, i) => {
      const reg = {}
      cab.forEach((campo, j) => { if (campo) reg[campo] = (l[j] ?? '').trim() })
      reg.codigo = (reg.codigo || '').toUpperCase()
      if (!reg.codigo || !reg.descricao) return erros.push(`Linha ${i + 2}: sem código ou descrição`)
      for (const n of NUMERICOS) {
        if (reg[n] !== undefined) {
          reg[n] = lerNumero(reg[n])
          if (!Number.isFinite(reg[n]) || reg[n] < 0) return erros.push(`Linha ${i + 2}: valor inválido em ${n}`)
        }
      }
      for (const m of MEDIDAS) {
        if (reg[m] !== undefined && reg[m] !== '') {
          reg[m] = lerNumero(reg[m])
          if (!Number.isFinite(reg[m]) || reg[m] < 0) return erros.push(`Linha ${i + 2}: valor inválido em ${m.replace('_', ' ')}`)
        }
      }
      if (reg.ncm !== undefined && reg.ncm !== '') {
        reg.ncm = limparNCM(reg.ncm)
        if (reg.ncm.length !== 8) return erros.push(`Linha ${i + 2}: NCM precisa ter 8 números`)
      }
      if (existentes.has(reg.codigo) || vistos.has(reg.codigo)) return repetidos.push(reg.codigo)
      vistos.add(reg.codigo)
      for (const k of Object.keys(reg)) if (reg[k] === '') reg[k] = null
      reg.unidade = (reg.unidade || 'UN').toUpperCase()
      novos.push(reg)
    })
    setPrevia({ novos, repetidos, erros, nome: arq.name })
  }

  async function importar() {
    const { novos } = previa
    let feitos = 0
    try {
      for (let i = 0; i < novos.length; i += 300) {
        const lote = novos.slice(i, i + 300)
        const { data, error } = await supabase
          .from('produtos')
          .insert(lote.map(({ estoque: _e, ...r }) => r), { defaultToNull: false })
          .select('id, codigo')
        if (error) throw error
        const idPorCodigo = Object.fromEntries(data.map((d) => [d.codigo, d.id]))
        const movs = lote
          .filter((r) => r.estoque > 0)
          .map((r) => ({ produto_id: idPorCodigo[r.codigo], tipo: 'entrada', quantidade: r.estoque, observacao: 'Estoque inicial (importação)' }))
        if (movs.length) {
          const m = await supabase.from('movimentacoes').insert(movs)
          if (m.error) throw m.error
        }
        feitos += lote.length
        setProgresso(`${feitos} de ${novos.length}…`)
      }
      toasts.ok(`${feitos} peças importadas.`)
      aoSalvar()
    } catch (err) {
      toasts.erro(`Parou em ${feitos} peças: ${mensagemErro(err)}`)
      setProgresso('')
      aoSalvar()
    }
  }

  return (
    <Modal titulo="Importar peças (planilha)" aoFechar={aoFechar}>
      <div className="form">
        <p className="dica">
          No Excel, salve sua planilha como <b>CSV</b> (Arquivo › Salvar como › CSV). A primeira linha precisa ter
          os nomes das colunas. Obrigatórias: <b>codigo</b> e <b>descricao</b>. A coluna <b>estoque</b> vira uma
          entrada de “estoque inicial”. Códigos que já existem são ignorados.
        </p>
        <button type="button" className="btn" onClick={baixarModelo}>Baixar planilha modelo</button>
        <label className="arquivo">
          Escolher arquivo CSV
          <input type="file" accept=".csv,text/csv" onChange={lerArquivo} />
        </label>

        {previa && (
          <div className="previa-import">
            <p><b>{previa.nome}</b></p>
            <p className="ok">✔ {previa.novos.length} peças novas para importar</p>
            {previa.repetidos.length > 0 && (
              <p className="aviso">↷ {previa.repetidos.length} ignoradas (código já existe): {previa.repetidos.slice(0, 8).join(', ')}{previa.repetidos.length > 8 ? '…' : ''}</p>
            )}
            {previa.erros.length > 0 && (
              <div className="aviso">✖ {previa.erros.length} linhas com problema:
                <ul>{previa.erros.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
          </div>
        )}

        <div className="acoes-form">
          <span className="espaco" />
          {progresso && <span className="dica">{progresso}</span>}
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={!previa?.novos.length || !!progresso} onClick={importar}>
            Importar {previa?.novos.length || ''} peças
          </button>
        </div>
      </div>
    </Modal>
  )
}
