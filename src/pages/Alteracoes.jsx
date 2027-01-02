/*
 * Alteracoes.jsx
 * ==============
 * HISTÓRICO DE ALTERAÇÕES (só administrador): quem mudou preço, custo, limite de crédito,
 * liberação a prazo, saldo inicial de banco, papel da equipe… quando, e o valor antes → depois.
 * Também mostra peças, clientes e bancos excluídos.
 * Quem grava é o banco de dados (gatilhos em supabase/migrations/…_v16_historico_alteracoes.sql):
 * não dá para apagar nem editar o histórico pelo sistema.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCarregar } from '../lib/carregar.js'

import { quando, diasAtrasISO, hojeISO, periodoISO, dataCurta } from '../lib/datas.js'
import { moeda, plural } from '../lib/formatos.js'
import { normalizar } from '../lib/busca.js'
import { gerarCSV, baixarArquivo } from '../lib/arquivos.js'
import { listarNomesDaEquipe } from '../lib/api/equipe.js'
import { listarAlteracoes } from '../lib/api/sistema.js'
import FiltroDatas from '../components/ui/FiltroDatas.jsx'
import Carregando from '../components/ui/Carregando.jsx'

export const TABELAS = {
  produtos: 'Peça',
  clientes: 'Cliente',
  contas_bancarias: 'Banco',
  perfis: 'Equipe',
  pedido_parcelas: 'Boleto',
  despesas: 'Despesa',
  empresa_fiscal: 'Dados fiscais',
}
export const CAMPOS = {
  codigo: 'Código',
  descricao: 'Descrição',
  custo: 'Custo',
  preco_venda: 'Preço de venda',
  estoque_minimo: 'Estoque mínimo',
  ativo: 'Ativo',
  caixa: 'Caixa (emite nota)',
  prazo_liberado: 'Venda a prazo liberada',
  prazo_dias: 'Prazo (dias)',
  limite_credito: 'Limite de crédito',
  vendedor_id: 'Vendedor',
  nome: 'Nome',
  saldo_inicial: 'Saldo inicial',
  saldo_inicial_em: 'Data do saldo inicial',
  padrao: 'Banco padrão',
  papel: 'Papel',
  '(excluído)': 'Excluído',
  vencimento: 'Vencimento',
  valor: 'Valor',
  pago_em: 'Pago em',
  valor_pago: 'Valor pago',
  conta_bancaria_id: 'Banco do pagamento',
  data: 'Data / vencimento',
  cnpj: 'CNPJ',
  ie: 'Inscrição estadual',
  crt: 'Regime tributário',
  codigo_municipio: 'Código do município',
  serie_nfce: 'Série da NFC-e',
  serie_nfe: 'Série da NF-e',
  proximo_numero_nfce: 'Próximo nº da NFC-e',
  proximo_numero_nfe: 'Próximo nº da NF-e',
  ambiente: 'Ambiente das notas',
  csosn_padrao: 'CSOSN padrão',
  pis_cofins_cst: 'CST de PIS/COFINS',
  juros: 'Juros',
  pago_conta_bancaria_id: 'Banco do pagamento',
}
const DINHEIRO = ['custo', 'preco_venda', 'limite_credito', 'saldo_inicial', 'valor', 'valor_pago', 'juros']
const PAPEIS = { admin: 'Administrador', funcionario: 'Funcionário' }

// Mostra o valor guardado (texto) do jeito que a pessoa entende
export function mostrarValor(campo, valor, nomes = {}) {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (DINHEIRO.includes(campo)) return moeda(valor)
  if (valor === 'true') return 'Sim'
  if (valor === 'false') return 'Não'
  if (campo === 'vendedor_id') return nomes[valor] || 'outro usuário'
  if (campo === 'papel') return PAPEIS[valor] || valor
  if (['saldo_inicial_em', 'vencimento', 'pago_em', 'data'].includes(campo)) return dataCurta(valor)
  if (campo === 'conta_bancaria_id' || campo === 'pago_conta_bancaria_id') return `banco nº ${valor}`
  return valor
}

export default function Alteracoes({ toasts }) {
  const [de, setDe] = useState(() => diasAtrasISO(30))
  const [ate, setAte] = useState(hojeISO)
  const [tabela, setTabela] = useState('')
  const [busca, setBusca] = useState('')
  const [nomes, setNomes] = useState({}) // id do usuário → nome (para "Vendedor")

  useEffect(() => {
    listarNomesDaEquipe().then(({ data }) => setNomes(Object.fromEntries((data || []).map((p) => [p.id, p.nome]))))
  }, [])

  const carregar = useCallback(() => {
    const [inicio, fim] = periodoISO(de, ate)
    return listarAlteracoes({ inicioISO: inicio, fimISO: fim, tabela })
  }, [de, ate, tabela])
  const linhas = useCarregar(carregar, toasts) // null enquanto carrega

  const filtradas = useMemo(() => {
    if (!linhas) return []
    const termo = normalizar(busca).trim()
    if (!termo) return linhas
    return linhas.filter((a) =>
      normalizar(
        [a.descricao, CAMPOS[a.campo] || a.campo, a.usuario?.nome, a.valor_antigo, a.valor_novo].join(' '),
      ).includes(termo),
    )
  }, [linhas, busca])

  function exportar() {
    const colunas = [
      { titulo: 'quando', valor: (a) => quando(a.em) },
      { titulo: 'quem', valor: (a) => a.usuario?.nome || 'sistema' },
      { titulo: 'tipo', valor: (a) => TABELAS[a.tabela] || a.tabela },
      { titulo: 'registro', valor: (a) => a.descricao },
      { titulo: 'campo', valor: (a) => CAMPOS[a.campo] || a.campo },
      { titulo: 'antes', valor: (a) => mostrarValor(a.campo, a.valor_antigo, nomes) },
      { titulo: 'depois', valor: (a) => mostrarValor(a.campo, a.valor_novo, nomes) },
    ]
    baixarArquivo(gerarCSV(filtradas, colunas), `alteracoes-${de}-a-${ate}.csv`)
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Alterações</h1>
          <p className="sub-titulo">{plural(filtradas.length, 'alteração', 'alterações')}</p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!filtradas.length}>
            Exportar CSV
          </button>
        </div>
      </header>

      <div className="filtros">
        <FiltroDatas de={de} ate={ate} aoMudarDe={setDe} aoMudarAte={setAte} />
        <select value={tabela} onChange={(e) => setTabela(e.target.value)} aria-label="Tipo de cadastro">
          <option value="">Tudo</option>
          <option value="produtos">Peças</option>
          <option value="clientes">Clientes</option>
          <option value="contas_bancarias">Bancos</option>
          <option value="perfis">Equipe</option>
          <option value="pedido_parcelas">Boletos</option>
          <option value="despesas">Despesas</option>
        </select>
        <input
          className="busca"
          type="search"
          placeholder="Filtrar por peça, cliente, campo ou funcionário…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>

      {!linhas ? (
        <Carregando />
      ) : filtradas.length === 0 ? (
        <div className="vazio">Nenhuma alteração nesse período.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Quem</th>
                <th>O quê</th>
                <th>Campo</th>
                <th>Antes</th>
                <th>Depois</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((alteracao) => (
                <tr key={alteracao.id}>
                  <td data-r="Quando">{quando(alteracao.em)}</td>
                  <td data-r="Quem">{alteracao.usuario?.nome || <span className="txt-sub">sistema</span>}</td>
                  <td data-r="O quê">
                    <span className="tag">{TABELAS[alteracao.tabela] || alteracao.tabela}</span> {alteracao.descricao}
                  </td>
                  <td data-r="Campo">
                    {alteracao.campo === '(excluído)' ? (
                      <b className="txt-erro">Excluído</b>
                    ) : (
                      CAMPOS[alteracao.campo] || alteracao.campo
                    )}
                  </td>
                  <td data-r="Antes" className="txt-sub">
                    {alteracao.campo === '(excluído)'
                      ? ''
                      : mostrarValor(alteracao.campo, alteracao.valor_antigo, nomes)}
                  </td>
                  <td data-r="Depois">
                    <b>
                      {alteracao.campo === '(excluído)'
                        ? ''
                        : mostrarValor(alteracao.campo, alteracao.valor_novo, nomes)}
                    </b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
