/*
 * VendaConcluida.jsx
 * ==================
 * Janela depois de finalizar a venda: total, forma de pagamento, vencimento, imprimir recibo e "Nova venda".
 * Venda feita sem internet aparece com o número provisório e o aviso de que sobe sozinha.
 * V31: para quem é Caixa ou administrador, pergunta se quer emitir a nota fiscal (NF-e) da venda;
 * "Sim" abre a nota (components/PreNota.jsx) e, ao fechar, volta para esta janela.
 */
import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import { imprimirRecibo } from '../../components/DetalheVenda.jsx'
import PreNota from '../../components/PreNota.jsx'
import { moeda, plural } from '../../lib/formatos.js'
import { nomePagamento } from '../../lib/regras.js'
import { dataCurta } from '../../lib/datas.js'
import { podeEmitirNota } from '../../lib/notaFiscal.js'

export default function VendaConcluida({ venda, perfil, toasts, aoFechar }) {
  const [nota, setNota] = useState(false) // janela da nota aberta
  const [respondeu, setRespondeu] = useState(false) // já disse sim ou não
  const perguntar = podeEmitirNota(perfil) && !venda.offline && !respondeu

  if (nota)
    return (
      <PreNota
        vendaId={venda.id}
        perfil={perfil}
        toasts={toasts}
        modeloInicial="55"
        aoFechar={() => {
          setNota(false)
          setRespondeu(true)
        }}
      />
    )

  return (
    <Modal
      titulo={venda.offline ? `Venda ${venda.id} guardada (sem internet)` : `Venda #${venda.id} concluída`}
      aoFechar={aoFechar}
    >
      <div className="venda-ok">
        {venda.offline && (
          <p className="faixa-offline pequena">
            Sem internet: a venda ficou guardada neste computador com o número provisório <b>{venda.id}</b> e sobe
            sozinha quando a internet voltar. O estoque já foi baixado aqui.
          </p>
        )}
        <div className="venda-ok-total">{moeda(venda.total)}</div>
        <p>
          {nomePagamento(venda)} · {plural(venda.venda_itens?.length || 0, 'item', 'itens')}
          {venda.vencimento && (
            <>
              {' '}
              · vence em <b>{dataCurta(venda.vencimento)}</b>
            </>
          )}
        </p>
        {perguntar && (
          <div className="pergunta-nota">
            <span>Emitir a nota fiscal (NF-e) desta venda?</span>
            <button className="btn" onClick={() => setNota(true)}>
              Sim, emitir
            </button>
            <button className="btn" onClick={() => setRespondeu(true)}>
              Não
            </button>
          </div>
        )}
        <div className="acoes-form">
          <button className="btn" onClick={() => imprimirRecibo(venda)}>
            Imprimir recibo
          </button>
          <button className="btn primario" autoFocus onClick={aoFechar}>
            Nova venda
          </button>
        </div>
      </div>
    </Modal>
  )
}
