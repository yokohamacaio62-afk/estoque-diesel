/*
 * NotasFiscais.jsx
 * ================
 * NOTAS FISCAIS DO MÊS (V31): todas as notas emitidas pelo sistema, com a situação, o DANFE e o XML.
 * - Filtro por situação (autorizadas, canceladas, recusadas).
 * - "Baixar XMLs do mês": junta num .zip os XMLs das notas (e dos cancelamentos) e um resumo.csv,
 *   para mandar para o contador.
 * Emitir e cancelar é no detalhe da venda (Nota fiscal). Os arquivos ficam na pasta privada
 * "notas-fiscais" (lib/api/fiscal.js).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { zipSync } from 'fflate'
import { mensagemErro } from '../lib/supabase.js'
import { moeda, plural } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'
import { baixarArquivoPronto, gerarCSV } from '../lib/arquivos.js'
import { baixarArquivoNota, listarNotas } from '../lib/api/fiscal.js'
import { SITUACAO_NOTA, abrirArquivoDaNota, nomeDaNota } from '../components/NotasDaVenda.jsx'
import Carregando from '../components/ui/Carregando.jsx'

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
// mês no formato "AAAA-MM" (horário do computador)
const chaveMes = (data) => `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
const inicioDoMes = (chave, mais = 0) => {
  const [ano, mes] = chave.split('-').map(Number)
  return new Date(ano, mes - 1 + mais, 1)
}
const nomeMes = (chave) => {
  const [ano, mes] = chave.split('-').map(Number)
  return `${MESES[mes - 1]} de ${ano}`
}

const FILTROS = {
  '': 'Todas',
  autorizada: 'Autorizadas',
  cancelada: 'Canceladas',
  recusadas: 'Recusadas / não enviadas',
}
const passaNoFiltro = (nota, filtro) =>
  !filtro ||
  (filtro === 'recusadas' ? ['rejeitada', 'erro', 'denegada'].includes(nota.situacao) : nota.situacao === filtro)

export default function NotasFiscais({ toasts }) {
  const [mes, setMes] = useState(() => chaveMes(new Date()))
  const [filtro, setFiltro] = useState('')
  const [notas, setNotas] = useState(null)
  const [juntando, setJuntando] = useState(false)

  const carregar = useCallback(async () => {
    setNotas(null)
    const { data, error } = await listarNotas(inicioDoMes(mes).toISOString(), inicioDoMes(mes, 1).toISOString())
    if (error) toasts.erro(mensagemErro(error))
    setNotas(data || [])
  }, [mes, toasts])

  useEffect(() => {
    carregar()
  }, [carregar])

  const visiveis = useMemo(() => (notas || []).filter((n) => passaNoFiltro(n, filtro)), [notas, filtro])
  const autorizadas = (notas || []).filter((n) => n.situacao === 'autorizada')
  const canceladas = (notas || []).filter((n) => n.situacao === 'cancelada')
  const comXml = visiveis.filter((n) => n.xml_path || n.xml_cancelamento_path)

  async function baixarXmls() {
    setJuntando(true)
    try {
      const arquivos = {}
      for (const nota of comXml)
        for (const caminho of [nota.xml_path, nota.xml_cancelamento_path].filter(Boolean)) {
          const { data, error } = await baixarArquivoNota(caminho)
          if (error) throw error
          arquivos[caminho.split('/').pop()] = new Uint8Array(await data.arrayBuffer())
        }
      const resumo = gerarCSV(visiveis, [
        { titulo: 'Nota', valor: (n) => nomeDaNota(n) },
        { titulo: 'Série', valor: (n) => n.serie },
        { titulo: 'Emitida em', valor: (n) => quando(n.autorizada_em || n.criado_em) },
        { titulo: 'Situação', valor: (n) => SITUACAO_NOTA[n.situacao] || n.situacao },
        { titulo: 'Valor', valor: (n) => String(n.valor_total ?? '').replace('.', ',') },
        { titulo: 'Destinatário', valor: (n) => n.destinatario },
        { titulo: 'Chave', valor: (n) => n.chave },
        { titulo: 'Venda', valor: (n) => n.venda_id },
        { titulo: 'Ambiente', valor: (n) => (n.ambiente === 'producao' ? 'Produção' : 'Homologação (teste)') },
      ])
      arquivos['resumo.csv'] = new TextEncoder().encode(resumo)
      const zip = zipSync(arquivos, { level: 6 })
      baixarArquivoPronto(new File([zip], `notas-fiscais-${mes}.zip`, { type: 'application/zip' }))
      toasts.ok(`${plural(Object.keys(arquivos).length - 1, 'XML', 'XMLs')} no .zip, com o resumo.`)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
    setJuntando(false)
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Notas fiscais</h1>
        </div>
        <div className="botoes-topo seletor-mes">
          <button
            className="btn"
            disabled={!comXml.length || juntando}
            onClick={baixarXmls}
            title="Para mandar ao contador: os XMLs das notas desta lista e um resumo em planilha"
          >
            {juntando ? 'Juntando…' : 'Baixar XMLs do mês (.zip)'}
          </button>
          <button className="btn" onClick={() => setMes(chaveMes(inicioDoMes(mes, -1)))} aria-label="Mês anterior">
            ‹
          </button>
          <strong>{nomeMes(mes)}</strong>
          <button className="btn" onClick={() => setMes(chaveMes(inicioDoMes(mes, 1)))} aria-label="Próximo mês">
            ›
          </button>
        </div>
      </header>

      <div className="caixa-info">
        Para emitir ou cancelar, abra a venda (Balcão → Vendas realizadas) e clique em <b>Nota fiscal</b>.
      </div>

      {!notas ? (
        <Carregando />
      ) : (
        <>
          <div className="filtros">
            <select value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Situação">
              {Object.entries(FILTROS).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </select>
            <span className="txt-sub">
              {plural(autorizadas.length, 'autorizada', 'autorizadas')} (
              {moeda(autorizadas.reduce((s, n) => s + Number(n.valor_total || 0), 0))}) ·{' '}
              {plural(canceladas.length, 'cancelada', 'canceladas')}
            </span>
          </div>
          {!visiveis.length ? (
            <p className="vazio">Nenhuma nota neste mês.</p>
          ) : (
            <div className="tabela-rolagem">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Nota</th>
                    <th>Venda</th>
                    <th>Destinatário</th>
                    <th className="num">Valor</th>
                    <th>Situação</th>
                    <th>Arquivos</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((n) => (
                    <tr key={n.id}>
                      <td data-r="Data">{quando(n.autorizada_em || n.criado_em)}</td>
                      <td data-r="Nota">
                        <b>{nomeDaNota(n)}</b>
                        {n.ambiente !== 'producao' && <small className="sub">teste</small>}
                      </td>
                      <td data-r="Venda">#{n.venda_id}</td>
                      <td data-r="Destinatário">{n.destinatario || '—'}</td>
                      <td data-r="Valor" className="num">
                        {n.valor_total != null ? moeda(n.valor_total) : '—'}
                      </td>
                      <td data-r="Situação">
                        <span className={'tag nota-' + n.situacao}>{SITUACAO_NOTA[n.situacao] || n.situacao}</span>
                        {['rejeitada', 'erro'].includes(n.situacao) && n.motivo && (
                          <small className="sub">{n.motivo}</small>
                        )}
                      </td>
                      <td data-r="Arquivos">
                        <div className="nota-emitida-botoes">
                          {n.danfe_path && (
                            <button className="btn mini" onClick={() => abrirArquivoDaNota(n.danfe_path, toasts)}>
                              DANFE
                            </button>
                          )}
                          {n.xml_path && (
                            <button
                              className="btn mini"
                              onClick={() => abrirArquivoDaNota(n.xml_path, toasts, { baixar: true })}
                            >
                              XML
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
