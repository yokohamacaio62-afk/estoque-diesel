/*
 * comum.js (Contas a receber)
 * ===========================
 * O que a lista, a janela de receber e a de detalhes usam: formas de recebimento,
 * quanto falta pagar de uma conta (saldo) e a situação (paga, atrasada, vence hoje…).
 */
import { diasEntre } from '../../lib/datas.js'

// Formas de recebimento (nome que aparece na tela)
export const FORMAS_RECEBIMENTO = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  cheque: 'Cheque',
}

// Formas em que o dinheiro cai no banco: o recebimento guarda qual banco (aparece no extrato e no saldo)
export const FORMAS_NO_BANCO = ['pix', 'transferencia', 'boleto']
export const caiNoBanco = (forma) => FORMAS_NO_BANCO.includes(forma)

// Quanto falta pagar da conta
export const saldo = (c) => Math.round((Number(c.valor) - Number(c.valor_pago)) * 100) / 100

// Situação da conta para mostrar na tela
export function situacao(conta, hoje) {
  if (conta.status === 'paga') return { texto: 'Paga', classe: 'entrada' }
  if (conta.status === 'cancelada') return { texto: 'Cancelada', classe: 'ajuste' }
  const dias = diasEntre(hoje, conta.vencimento)
  if (dias < 0) return { texto: `Atrasada ${-dias} ${-dias === 1 ? 'dia' : 'dias'}`, classe: 'saida', atrasada: true }
  if (dias === 0) return { texto: 'Vence hoje', classe: 'pedido-enviado' }
  return { texto: `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`, classe: 'pedido-aberto' }
}
