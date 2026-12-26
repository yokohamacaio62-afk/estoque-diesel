/*
 * PagamentoDaVenda.jsx
 * ====================
 * FORMA DE PAGAMENTO no Balcão: os botões (dinheiro, Pix, cartão, prazo, boleto…), o banco que
 * recebeu o Pix e, na venda a prazo/boleto, os avisos (falta cliente, cliente não liberado) e o
 * crédito do cliente com o vencimento (CreditoDaVenda.jsx).
 */
import OpcoesBancos from '../../components/OpcoesBancos.jsx'
import { FORMAS_PAGAMENTO } from '../../lib/regras.js'
import CreditoDaVenda from './CreditoDaVenda.jsx'

export default function PagamentoDaVenda({
  forma,
  setForma,
  bancos,
  bancoId,
  setBancoId,
  faltaCliente,
  semLiberacao,
  credito,
  vencimento,
  setVencimento,
  estouraLimite,
  disponivel,
}) {
  return (
    <>
      <div className="formas">
        {Object.entries(FORMAS_PAGAMENTO).map(([chave, nome]) => (
          <button
            key={chave}
            type="button"
            className={'forma' + (forma === chave ? ' ativa' : '')}
            onClick={() => setForma(chave)}
          >
            {nome}
          </button>
        ))}
      </div>
      {forma === 'pix' && bancos.length > 0 && (
        <label className="banco-pix">
          Banco que recebeu o Pix
          <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
            <OpcoesBancos bancos={bancos} />
          </select>
        </label>
      )}
      {faltaCliente && (
        <p className="txt-erro pequeno">Escolha o cliente para vender {FORMAS_PAGAMENTO[forma].toLowerCase()}.</p>
      )}
      {semLiberacao && (
        <p className="txt-erro pequeno">
          Este cliente não está liberado para comprar a prazo. Um administrador pode liberar no cadastro do cliente.
        </p>
      )}
      {credito?.liberado && (
        <CreditoDaVenda
          credito={credito}
          vencimento={vencimento}
          setVencimento={setVencimento}
          estouraLimite={estouraLimite}
          disponivel={disponivel}
        />
      )}
    </>
  )
}
