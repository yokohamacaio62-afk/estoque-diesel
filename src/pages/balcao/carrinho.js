/*
 * carrinho.js
 * ===========
 * A CONTA DO BALCÃO, separada da tela (NovaVenda.jsx) para ter testes próprios (src/testes/carrinho.test.js).
 * - useCarrinho(): as peças da venda (adicionar, alterar quantidade/preço, remover, limpar).
 * - calcularCarrinho(): linhas, subtotal, desconto (R$ ou %), total, troco e se dá para finalizar.
 * - situacaoCredito(): venda a prazo/boleto — cliente liberado? passa do limite? vencimento válido?
 * - itensDaCotacao(): "Virou venda" — peças do orçamento que têm cadastro no estoque.
 * - argumentosVenda(): o que vai para a função do banco registrar_venda().
 * Os números digitados chegam como texto ("1.234,56"); a leitura é sempre por lerNumero().
 */
import { useCallback, useMemo, useState } from 'react'
import { centavos, lerNumero } from '../../lib/formatos.js'

const texto2 = (v) => Number(v).toFixed(2).replace('.', ',')

// Põe a peça no carrinho; se já estiver, soma 1 na quantidade.
export function adicionarItem(itens, produto) {
  const posicao = itens.findIndex((x) => x.produto.id === produto.id)
  if (posicao >= 0) {
    const novos = [...itens]
    novos[posicao] = { ...novos[posicao], quantidade: String(lerNumero(novos[posicao].quantidade) + 1) }
    return novos
  }
  return [...itens, { produto, quantidade: '1', preco: texto2(produto.preco_venda) }]
}

// Peças do orçamento que existem no estoque (as sem cadastro ficam de fora e são contadas em `fora`).
export function itensDaCotacao(cotacao, porId) {
  const comCadastro = cotacao.cotacao_itens.filter((i) => i.produto_id && porId[i.produto_id])
  return {
    itens: comCadastro.map((i) => ({
      produto: porId[i.produto_id],
      quantidade: String(i.quantidade).replace('.', ','),
      preco: texto2(i.preco_unitario),
    })),
    fora: cotacao.cotacao_itens.length - comCadastro.length,
  }
}

// Tudo que a tela mostra a partir do que foi digitado.
export function calcularCarrinho({
  itens,
  porId = {},
  descontoTxt = '',
  descontoPct = false,
  forma = 'dinheiro',
  recebido = '',
}) {
  const linhas = itens.map((item) => {
    const quantidade = lerNumero(item.quantidade)
    const precoNum = lerNumero(item.preco)
    const estoque = Number(porId[item.produto.id]?.estoque ?? item.produto.estoque)
    return {
      ...item,
      q: quantidade,
      pr: precoNum,
      total: quantidade * centavos(precoNum), // o banco grava o preço em centavos
      estoque,
      falta: quantidade > estoque,
      invalido: !(quantidade > 0) || !(precoNum >= 0),
    }
  })
  const subtotal = centavos(linhas.reduce((s, l) => s + (Number.isFinite(l.total) ? l.total : 0), 0))
  const descNum = lerNumero(descontoTxt) || 0
  // desconto nunca passa do subtotal nem fica negativo
  // (já em centavos, igual ao que o banco grava: o total da tela bate com o da venda)
  const desconto = centavos(Math.min(subtotal, Math.max(0, descontoPct ? (subtotal * descNum) / 100 : descNum)))
  const total = centavos(subtotal - desconto)
  const troco = forma === 'dinheiro' && recebido ? lerNumero(recebido) - total : null
  const temProblema = linhas.some((l) => l.falta || l.invalido)
  return { linhas, subtotal, desconto, total, troco, temProblema }
}

// Venda a prazo ou boleto precisa de cliente liberado, dentro do limite e com vencimento a partir de hoje.
// credito = { liberado, prazoDias, limite (null = sem limite), emAberto (null = não deu para conferir) }
export function situacaoCredito({ exigeCliente, credito, total, vencimento, hoje }) {
  const semLiberacao = !!(exigeCliente && credito && !credito.liberado)
  const conferivel = exigeCliente && credito?.liberado && credito.limite !== null && credito.emAberto !== null
  const estouraLimite = !!(conferivel && credito.emAberto + total > credito.limite + 0.005)
  const disponivel = conferivel ? Math.max(0, credito.limite - credito.emAberto) : null
  const vencimentoInvalido = !!(exigeCliente && (!vencimento || vencimento < hoje))
  return { semLiberacao, estouraLimite, vencimentoInvalido, disponivel }
}

// A prazo e boleto precisam de cliente cadastrado (e liberado para comprar a prazo)
export const formaExigeCliente = (forma) => forma === 'prazo' || forma === 'boleto'

// Argumentos da função do banco registrar_venda() (preços e desconto arredondados em centavos).
export function argumentosVenda({ linhas, forma, desconto, cliente, veiculo, obs, vencimento, bancoId }) {
  return {
    p_itens: linhas.map((l) => ({ produto_id: l.produto.id, quantidade: l.q, preco_unitario: centavos(l.pr) })),
    p_forma_pagamento: forma,
    p_desconto: centavos(desconto),
    p_cliente_id: cliente?.id ?? null,
    p_veiculo_id: veiculo?.id ?? null,
    p_observacao: (obs || '').trim() || null,
    p_vencimento: formaExigeCliente(forma) ? vencimento : null,
    p_conta_bancaria_id: forma === 'pix' && bancoId ? Number(bancoId) : null,
  }
}

// As peças da venda. porId: lista de peças atualizada (o estoque recarrega depois de cada venda).
/**
 * Venda feita SEM INTERNET, no formato de uma venda do banco (para a janela de concluída e o recibo).
 * numero: provisório (OFF-…); args: os mesmos de argumentosVenda(); vendedor: nome de quem vendeu.
 */
export function vendaProvisoria({
  numero,
  feitoEm,
  args,
  linhas,
  subtotal,
  total,
  forma,
  banco,
  cliente,
  veiculo,
  vendedor,
}) {
  return {
    id: numero,
    offline: true,
    criado_em: feitoEm,
    status: 'concluida',
    subtotal,
    desconto: args.p_desconto,
    total,
    forma_pagamento: forma,
    vencimento: args.p_vencimento,
    observacao: args.p_observacao,
    banco,
    clientes: cliente,
    veiculos: veiculo,
    vendedor: { nome: vendedor },
    venda_itens: linhas.map((linha) => ({
      quantidade: linha.q,
      preco_unitario: centavos(linha.pr),
      produtos: { codigo: linha.produto.codigo, descricao: linha.produto.descricao, unidade: linha.produto.unidade },
    })),
  }
}

export function useCarrinho(produtos) {
  const [itens, setItens] = useState([]) // { produto, quantidade, preco } — quantidade e preço como texto digitado
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const adicionar = useCallback((p) => setItens((l) => adicionarItem(l, p)), [])
  const alterar = useCallback(
    (id, campo, valor) => setItens((l) => l.map((x) => (x.produto.id === id ? { ...x, [campo]: valor } : x))),
    [],
  )
  const remover = useCallback((id) => setItens((l) => l.filter((x) => x.produto.id !== id)), [])
  const limpar = useCallback(() => setItens([]), [])
  return { itens, setItens, porId, adicionar, alterar, remover, limpar }
}
