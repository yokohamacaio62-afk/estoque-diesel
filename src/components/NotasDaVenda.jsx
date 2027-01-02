/*
 * NotasDaVenda.jsx
 * ================
 * As NOTAS FISCAIS já emitidas de uma venda (aparece dentro da pré-nota, PreNota.jsx):
 * número, situação, motivo da SEFAZ e os botões
 * - Abrir DANFE / Baixar XML (arquivos guardados na pasta privada "notas-fiscais");
 * - Atualizar: pergunta de novo à Focus (nota "processando" ou arquivo que não baixou);
 * - Cancelar nota: só Caixa ou administrador, com o motivo (a SEFAZ pede de 15 a 255 letras).
 * Quem fala com a Focus é a função do servidor "nota-fiscal" (lib/api/fiscal.js).
 */
import { useState } from 'react'
import Modal from './ui/Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { moeda } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'
import { podeEmitirNota, problemaNaJustificativa } from '../lib/notaFiscal.js'
import { atualizarNota, cancelarNota, linkArquivoNota } from '../lib/api/fiscal.js'

export const SITUACAO_NOTA = {
  processando: 'Processando',
  autorizada: 'Autorizada',
  rejeitada: 'Recusada pela SEFAZ',
  cancelada: 'Cancelada',
  denegada: 'Denegada',
  erro: 'Não enviada',
}
const CLASSE_SITUACAO = { autorizada: 'ok', cancelada: 'neutro', processando: 'aviso' }

/** "NF-e nº 3201" (ou "NF-e" enquanto não tem número). */
export const nomeDaNota = (n) => `${n.modelo === 65 ? 'NFC-e' : 'NF-e'}${n.numero ? ` nº ${n.numero}` : ''}`

/**
 * Abre o DANFE numa aba nova (para ver e imprimir) ou, com baixar, baixa o arquivo (XML).
 * O link vence em 5 minutos.
 */
export async function abrirArquivoDaNota(caminho, toasts, { baixar = false } = {}) {
  const { data, error } = await linkArquivoNota(caminho, { baixar })
  if (error || !data?.signedUrl) return toasts.erro(error ? mensagemErro(error) : 'Arquivo não encontrado.')
  if (!baixar) return window.open(data.signedUrl, '_blank', 'noopener')
  const link = document.createElement('a')
  link.href = data.signedUrl
  document.body.appendChild(link)
  link.click()
  link.remove()
}

export default function NotasDaVenda({ notas, perfil, toasts, aoMudar }) {
  const [ocupada, setOcupada] = useState(null) // id da nota com ação em andamento
  const [cancelando, setCancelando] = useState(null) // nota da janela de cancelar
  if (!notas.length) return null

  async function atualizar(nota) {
    setOcupada(nota.id)
    try {
      const { nota: nova } = await atualizarNota(nota.id)
      aoMudar(nova)
      toasts.ok(`${nomeDaNota(nova)}: ${SITUACAO_NOTA[nova.situacao].toLowerCase()}.`)
    } catch (erro) {
      toasts.erro(erro.message)
    }
    setOcupada(null)
  }

  return (
    <div className="notas-da-venda">
      {notas.map((n) => (
        <div key={n.id} className={'nota-emitida ' + (CLASSE_SITUACAO[n.situacao] || 'erro')}>
          <div className="nota-emitida-cab">
            <b>{nomeDaNota(n)}</b>
            <span className={'tag nota-' + n.situacao}>{SITUACAO_NOTA[n.situacao] || n.situacao}</span>
            <span className="txt-sub">
              {quando(n.autorizada_em || n.criado_em)}
              {n.valor_total != null && ` · ${moeda(n.valor_total)}`}
              {n.ambiente !== 'producao' && ' · homologação (teste)'}
            </span>
          </div>
          {n.chave && <div className="mono pequena">Chave: {n.chave.replace(/(\d{4})(?=\d)/g, '$1 ')}</div>}
          {n.situacao === 'cancelada' && n.motivo_cancelamento && (
            <div className="pequena">Motivo do cancelamento: {n.motivo_cancelamento}</div>
          )}
          {['rejeitada', 'erro', 'denegada', 'processando'].includes(n.situacao) && n.motivo && (
            <div className="pequena">{n.motivo}</div>
          )}
          {n.situacao === 'rejeitada' && (
            <div className="dica">Corrija o que a SEFAZ apontou (cadastro da peça ou do cliente) e emita de novo.</div>
          )}
          <div className="nota-emitida-botoes">
            {n.danfe_path && (
              <button className="btn mini" onClick={() => abrirArquivoDaNota(n.danfe_path, toasts)}>
                Abrir DANFE
              </button>
            )}
            {n.xml_path && (
              <button className="btn mini" onClick={() => abrirArquivoDaNota(n.xml_path, toasts, { baixar: true })}>
                Baixar XML
              </button>
            )}
            {n.xml_cancelamento_path && (
              <button
                className="btn mini"
                onClick={() => abrirArquivoDaNota(n.xml_cancelamento_path, toasts, { baixar: true })}
              >
                XML do cancelamento
              </button>
            )}
            {podeEmitirNota(perfil) &&
              (n.situacao === 'processando' || (n.situacao === 'autorizada' && (!n.danfe_path || !n.xml_path))) && (
                <button className="btn mini" disabled={ocupada === n.id} onClick={() => atualizar(n)}>
                  {ocupada === n.id ? 'Atualizando…' : 'Atualizar'}
                </button>
              )}
            {n.situacao === 'autorizada' && podeEmitirNota(perfil) && (
              <button className="btn mini perigo" onClick={() => setCancelando(n)}>
                Cancelar nota
              </button>
            )}
          </div>
        </div>
      ))}
      {cancelando && (
        <CancelarNota
          nota={cancelando}
          toasts={toasts}
          aoFechar={() => setCancelando(null)}
          aoCancelar={(nova) => {
            setCancelando(null)
            aoMudar(nova)
          }}
        />
      )}
    </div>
  )
}

/** Janela para cancelar a nota na SEFAZ: pede o motivo (15 a 255 letras). */
function CancelarNota({ nota, toasts, aoFechar, aoCancelar }) {
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const problema = problemaNaJustificativa(motivo)

  async function confirmar(evento) {
    evento.preventDefault()
    if (problema) return toasts.erro(problema)
    setEnviando(true)
    try {
      const { nota: nova } = await cancelarNota(nota.id, motivo.trim())
      toasts.ok(`${nomeDaNota(nova)} cancelada na SEFAZ.`)
      aoCancelar(nova)
    } catch (erro) {
      toasts.erro(erro.message)
      setEnviando(false)
    }
  }

  return (
    <Modal titulo={`Cancelar a ${nomeDaNota(nota)}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={confirmar}>
        <p className="caixa-info">
          O cancelamento vai para a SEFAZ e <b>não tem volta</b>. A NF-e só pode ser cancelada até 24 horas depois de
          autorizada. A venda continua valendo: se for o caso, cancele a venda depois.
        </p>
        <label>
          Motivo do cancelamento (vai na nota)
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={255}
            rows={3}
            autoFocus
            placeholder="ex.: cliente desistiu da compra"
          />
          <small className={problema && motivo ? 'txt-erro' : 'txt-sub'}>
            {motivo.trim().length} de 15 a 255 letras
          </small>
        </label>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Voltar
          </button>
          <button className="btn perigo" disabled={enviando || !!problema}>
            {enviando ? 'Cancelando…' : 'Cancelar a nota'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
