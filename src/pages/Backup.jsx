/*
 * Backup.jsx
 * ==========
 * BACKUP (só admin): lista as cópias diárias guardadas no banco (últimos 30 dias)
 * e baixa qualquer uma em JSON. O horário automático é definido no Supabase
 * (veja migração supabase/migrations/20261102000100_v2_backup_agendado.sql e o GUIA-DO-CODIGO.md).
 */
import { useCallback, useEffect, useState } from 'react'
import { mensagemErro } from '../lib/supabase.js'
import { quando } from '../lib/datas.js'
import { baixarArquivo } from '../lib/arquivos.js'
import { baixarBackup, listarBackups } from '../lib/api/sistema.js'
import Carregando from '../components/ui/Carregando.jsx'

const ORIGEM = { automatico: 'Automático (diário)', manual: 'Manual', instalacao: 'Instalação' }

export default function Backup({ toasts }) {
  const [lista, setLista] = useState(null)
  const [baixando, setBaixando] = useState(null)

  const carregar = useCallback(async () => {
    const { data, error } = await listarBackups()
    if (error) toasts.erro(mensagemErro(error))
    setLista(data || [])
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  async function baixar(id) {
    setBaixando(id ?? 'agora')
    const { data, error } = await baixarBackup(id)
    setBaixando(null)
    if (error) return toasts.erro(mensagemErro(error))
    // nome do arquivo com a data e a hora DO BRASIL (toISOString sozinho daria a hora de Londres)
    const momento = new Date((id && lista.find((b) => b.id === id)?.criado_em) || Date.now())
    momento.setMinutes(momento.getMinutes() - momento.getTimezoneOffset())
    const nome = `backup-estoque-${momento.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
    baixarArquivo(JSON.stringify(data, null, 1), nome, 'application/json')
    toasts.ok('Backup baixado. Guarde esse arquivo num pendrive ou no Google Drive.')
    if (!id) carregar()
  }

  const ultimoAuto = lista?.find((b) => b.origem === 'automatico')
  const atrasado = lista && (!ultimoAuto || Date.now() - new Date(ultimoAuto.criado_em).getTime() > 2 * 864e5)

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Backup</h1>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" disabled={!!baixando} onClick={() => baixar(null)}>
            {baixando === 'agora' ? 'Gerando…' : 'Fazer backup agora e baixar'}
          </button>
        </div>
      </header>

      <div className="caixa-info">
        <b>Seus dados ficam na nuvem</b> (Supabase, em São Paulo), não neste computador. Se faltar luz ou o PC quebrar,
        nada se perde. Mesmo assim, o sistema faz <b>uma cópia automática todo dia às 17h</b> (quando a loja fecha) e
        guarda os últimos <b>30 dias</b>, para o caso de alguém apagar ou alterar algo por engano. <br />
        Recomendado: <b>uma vez por semana</b>, clique em “Fazer backup agora e baixar” e guarde o arquivo fora daqui
        (pendrive, Google Drive, e-mail). Para restaurar algo de um backup, fale com quem dá suporte ao sistema.
      </div>

      {atrasado && (
        <p className="caixa-erro">
          {ultimoAuto
            ? `O último backup automático foi em ${quando(ultimoAuto.criado_em)}. Confira se o agendamento está ativo (migração v2_backup_agendado).`
            : 'Ainda não há backup automático. Se a migração v2_backup_agendado já foi aplicada, o primeiro sai hoje às 17h.'}
        </p>
      )}

      {!lista ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <div className="vazio">Nenhum backup ainda. Use “Fazer backup agora e baixar”.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Data</th>
                <th>Tipo</th>
                <th className="num">Tamanho</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => (
                <tr key={item.id}>
                  <td data-r="Data">{quando(item.criado_em)}</td>
                  <td data-r="Tipo">{ORIGEM[item.origem] || item.origem}</td>
                  <td data-r="Tamanho" className="num">
                    {item.tamanho_kb < 1 ? '< 1' : item.tamanho_kb} KB
                  </td>
                  <td className="acoes">
                    <button className="btn mini" disabled={!!baixando} onClick={() => baixar(item.id)}>
                      {baixando === item.id ? 'Baixando…' : 'Baixar'}
                    </button>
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
