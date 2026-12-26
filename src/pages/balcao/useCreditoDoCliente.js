/*
 * useCreditoDoCliente.js
 * ======================
 * CRÉDITO DO CLIENTE na venda a prazo/boleto: busca no banco se ele está liberado, o prazo (dias),
 * o limite e quanto já deve (contas em aberto), e sugere o vencimento (hoje + prazo).
 * Sem internet (ou cliente cadastrado offline): usa a liberação guardada; o "em aberto" fica sem conferir.
 *
 * Devolve null (sem cliente, venda à vista ou carregando) ou { liberado, prazoDias, limite, emAberto }.
 */
import { useEffect, useState } from 'react'
import { hojeISO, somarDias } from '../../lib/datas.js'
import { ehErroDeRede, ehProvisorio } from '../../lib/offline.js'
import { contasAbertasDoCliente, creditoDoCliente } from '../../lib/api/clientes.js'

export function useCreditoDoCliente({ exigeCliente, cliente, online, setVencimento }) {
  const [credito, setCredito] = useState(null)
  const clienteId = cliente?.id ?? null
  useEffect(() => {
    setCredito(null)
    if (!exigeCliente || !clienteId) return
    let ativo = true
    // SEM INTERNET (ou cliente cadastrado offline): usa a liberação guardada; o "em aberto" não dá para conferir
    const semConferir = () => {
      const dados = cliente || {}
      setCredito({
        liberado: !!dados.prazo_liberado,
        prazoDias: Number(dados.prazo_dias ?? 30),
        limite: dados.limite_credito == null ? null : Number(dados.limite_credito),
        emAberto: null,
      })
      setVencimento(somarDias(hojeISO(), dados.prazo_dias ?? 30))
    }
    if (!online || ehProvisorio(clienteId)) {
      semConferir()
      return
    }
    ;(async () => {
      const [clienteResp, contasResp] = await Promise.all([
        creditoDoCliente(clienteId),
        contasAbertasDoCliente(clienteId, 'valor, valor_pago'),
      ])
      if (!ativo) return
      if (clienteResp.error && ehErroDeRede(clienteResp.error)) return semConferir()
      if (clienteResp.error) return
      const emAberto = (contasResp.data || []).reduce((s, x) => s + Number(x.valor) - Number(x.valor_pago), 0)
      setCredito({
        liberado: clienteResp.data.prazo_liberado,
        prazoDias: Number(clienteResp.data.prazo_dias ?? 30),
        limite: clienteResp.data.limite_credito === null ? null : Number(clienteResp.data.limite_credito),
        emAberto,
      })
      setVencimento(somarDias(hojeISO(), clienteResp.data.prazo_dias ?? 30))
    })()
    return () => {
      ativo = false
    }
  }, [exigeCliente, clienteId, online]) // eslint-disable-line react-hooks/exhaustive-deps -- os dados do cliente mudam junto com o id
  return credito
}
