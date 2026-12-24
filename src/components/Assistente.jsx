/*
 * Assistente.jsx
 * ==============
 * ASSISTENTE COM IA: janela de conversa para achar peças em português
 * ("tem filtro de óleo pra Sprinter 311?", "pastilha dianteira Ducato 2.3").
 * Quem responde é a Edge Function "assistente" (supabase/functions/assistente), que usa a IA
 * da Anthropic e PROCURA NO ESTOQUE antes de responder — só fala de peças que existem aqui.
 * No Balcão, cada peça encontrada tem o botão "+ Venda" para ir direto para a venda.
 * Precisa de internet (e da chave da IA configurada no Supabase — veja o LEIA-ME V16).
 */
import { useEffect, useRef, useState } from 'react'
import Modal from './ui/Modal.jsx'
import { chamarFuncao } from '../lib/supabase.js'
import { useConexao } from '../lib/offline.js'
import { moeda, qtd } from '../lib/formatos.js'

const EXEMPLOS = [
  'Filtro de óleo para Sprinter 311 CDI',
  'Pastilha de freio dianteira Ducato 2.3',
  'Tem algum código A6511800109?',
]

export default function Assistente({ produtos = [], aoAdicionar, aoFechar }) {
  const [mensagens, setMensagens] = useState([]) // { papel: 'usuario'|'assistente', texto, pecas? }
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const { online } = useConexao()
  const fim = useRef(null)
  useEffect(() => {
    fim.current?.scrollIntoView?.({ behavior: 'smooth' })
  }, [mensagens, pensando])

  async function perguntar(evento, sugestao) {
    evento?.preventDefault()
    const pergunta = (sugestao ?? texto).trim()
    if (!pergunta || pensando) return
    const conversa = [...mensagens, { papel: 'usuario', texto: pergunta }]
    setMensagens(conversa)
    setTexto('')
    setPensando(true)
    try {
      const resposta = await chamarFuncao('assistente', {
        mensagens: conversa.map(({ papel, texto }) => ({ papel, texto })),
      })
      setMensagens([...conversa, { papel: 'assistente', texto: resposta.resposta, pecas: resposta.pecas || [] }])
    } catch (erro) {
      setMensagens([
        ...conversa,
        { papel: 'assistente', texto: 'Não consegui responder: ' + (erro.message || erro), erro: true },
      ])
    } finally {
      setPensando(false)
    }
  }

  const porId = Object.fromEntries(produtos.map((p) => [p.id, p]))

  return (
    <Modal titulo="Assistente de peças (IA)" aoFechar={aoFechar} largo>
      <div className="assistente">
        <div className="assistente-conversa" aria-live="polite">
          {mensagens.length === 0 && (
            <div className="assistente-vazio">
              <p>
                Pergunte do jeito que o cliente pediu. O assistente procura <b>no estoque da loja</b> e mostra o que
                tem.
              </p>
              <div className="assistente-exemplos">
                {EXEMPLOS.map((x) => (
                  <button
                    type="button"
                    key={x}
                    className="btn mini"
                    onClick={() => perguntar(null, x)}
                    disabled={!online}
                  >
                    {x}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mensagens.map((mensagem, i) => (
            <div
              key={i}
              className={
                'msg ' + (mensagem.papel === 'usuario' ? 'msg-usuario' : 'msg-ia') + (mensagem.erro ? ' msg-erro' : '')
              }
            >
              <div className="msg-texto">{mensagem.texto}</div>
              {mensagem.pecas?.length > 0 && (
                <ul className="assistente-pecas">
                  {mensagem.pecas.map((peca) => (
                    <li key={peca.id}>
                      <span className="codigo">{peca.codigo}</span>
                      <span className="assistente-desc">
                        {peca.descricao}
                        {peca.marca && <small> · {peca.marca}</small>}
                        {peca.localizacao && <small className="sub">prateleira {peca.localizacao}</small>}
                      </span>
                      <span className={Number(peca.estoque) > 0 ? 'txt-ok-escuro' : 'txt-erro'}>
                        {qtd(peca.estoque)} {peca.unidade || 'un'}
                      </span>
                      <b>{moeda(peca.preco_venda)}</b>
                      {aoAdicionar && porId[peca.id] && (
                        <button
                          type="button"
                          className="btn mini primario"
                          disabled={Number(peca.estoque) <= 0}
                          onClick={() => aoAdicionar(porId[peca.id])}
                        >
                          + Venda
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {pensando && (
            <div className="msg msg-ia">
              <div className="msg-texto txt-sub">Procurando no estoque…</div>
            </div>
          )}
          <div ref={fim} />
        </div>
        {!online && (
          <p className="txt-erro pequeno">
            Sem internet: o assistente precisa de internet. Use a busca normal de peças.
          </p>
        )}
        <form className="assistente-pergunta" onSubmit={perguntar}>
          <label className="sr-only" htmlFor="pergunta-ia">
            Pergunta
          </label>
          <input
            id="pergunta-ia"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={600}
            autoFocus
            placeholder="Ex.: correia do alternador do micro-ônibus Volare W8"
            disabled={!online}
          />
          <button className="btn primario" disabled={!online || pensando || !texto.trim()}>
            {pensando ? '…' : 'Perguntar'}
          </button>
        </form>
        <p className="dica">
          A IA pode errar: confira a aplicação da peça antes de vender. Cada pergunta usa a API paga da Anthropic
          (fração de centavo).
        </p>
      </div>
    </Modal>
  )
}
