/*
 * supabase-falso.mjs
 * ==================
 * Um "Supabase de mentira" para os TESTES DAS TELAS (e2e/telas.spec.js) e para tirar prints do README.
 * Responde como a API do Supabase (REST + login), com DADOS DE EXEMPLO inventados: nenhum dado da loja.
 * - Guarda tudo na memória; POST /test/reset volta aos dados iniciais e GET /test/log mostra o que as telas gravaram.
 * - Entende os filtros que o sistema usa (eq, gte, lt, in, is…), order, limit e paginação (Range).
 * - registrar_venda() cria a venda (com itens, cliente e vendedor) como o banco de verdade faria.
 * Uso: node e2e/supabase-falso.mjs   (porta 54321; o Playwright sobe sozinho)
 */
import http from 'node:http'

const PORTA = Number(process.env.PORTA_SUPABASE_FALSO || 54321)
export const ADMIN = '11111111-1111-1111-1111-111111111111'
const VEND = '22222222-2222-2222-2222-222222222222'
const NOMES = { [ADMIN]: 'Caio', [VEND]: 'Marcos' }

// números "aleatórios" sempre iguais (os testes e os prints não mudam de uma vez para outra)
function sorteador(semente) {
  let estado = semente
  const prox = () => {
    estado = (estado * 1103515245 + 12345) % 2147483648
    return estado / 2147483648
  }
  return { entre: (a, b) => a + Math.floor(prox() * (b - a + 1)), um: (l) => l[Math.floor(prox() * l.length)], prox }
}

const iso = (d) => d.toISOString()
const diaISO = (d) => d.toISOString().slice(0, 10)

function criarDados() {
  const sorteio = sorteador(7)
  const agora = new Date()
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 12)
  const novaPeca = (
    id,
    codigo,
    descricao,
    marca,
    categoria,
    aplicacao,
    localizacao,
    estoque,
    estoque_minimo,
    custo,
    preco_venda,
    codigo_original = '',
    codigo_fabricante = '',
  ) => ({
    id,
    codigo,
    codigo_original,
    codigo_fabricante,
    descricao,
    marca,
    categoria,
    aplicacao,
    localizacao,
    unidade: 'UN',
    estoque,
    estoque_minimo,
    custo,
    preco_venda,
    ativo: true,
    foto_path: null,
    grupo_equivalencia: null,
    ncm: null,
    criado_em: iso(new Date(hoje - 200 * 864e5)),
  })
  const produtos = [
    novaPeca(
      1,
      'FO-950',
      'Filtro de óleo lubrificante',
      'MANN',
      'Filtros',
      'Sprinter 311/313/415 CDI\nSprinter 515 CDI',
      'A1',
      14,
      4,
      38.5,
      69.9,
      'A6511800109',
      'W 712/80',
    ),
    novaPeca(
      2,
      'FC-1230',
      'Filtro de combustível',
      'Bosch',
      'Filtros',
      'Ducato 2.3 Multijet\nMaster 2.3 dCi',
      'A2',
      9,
      4,
      52,
      94,
      '',
      'F026402230',
    ),
    novaPeca(
      3,
      'FA-8840',
      'Filtro de ar do motor',
      'Tecfil',
      'Filtros',
      'Sprinter 415/515 CDI 2012+',
      'A3',
      6,
      3,
      61,
      109,
      'A9060940004',
      'ARL8840',
    ),
    novaPeca(
      4,
      'PF-2210',
      'Pastilha de freio dianteira',
      'Fras-le',
      'Freios',
      'Sprinter 415/515 CDI 2012+\nVolare W9',
      'B1',
      8,
      3,
      118,
      219,
      '',
      'PD/2210',
    ),
    novaPeca(
      5,
      'DF-4471',
      'Disco de freio dianteiro (par)',
      'Fremax',
      'Freios',
      'Ducato 2.3 Multijet',
      'B2',
      2,
      2,
      289,
      489,
      '',
      'BD4471',
    ),
    novaPeca(
      6,
      'CR-6PK',
      'Correia poly-V 6PK1220',
      'Gates',
      'Motor',
      'Master 2.3 dCi',
      'C1',
      5,
      2,
      44,
      85,
      '',
      '6PK1220',
    ),
    novaPeca(
      7,
      'TC-311',
      'Tensor da correia',
      'INA',
      'Motor',
      'Sprinter 311/313 CDI',
      'C2',
      1,
      2,
      198,
      349,
      'A6112000970',
      '534 0109 10',
    ),
    novaPeca(
      8,
      'BA-150',
      "Bomba d'água",
      'Urba',
      'Arrefecimento',
      'Ducato 2.3 Multijet\nDaily 35S14',
      'C3',
      3,
      2,
      236,
      419,
    ),
    novaPeca(
      9,
      'AM-3321',
      'Amortecedor dianteiro',
      'Cofap',
      'Suspensão',
      'Sprinter 415/515 CDI 2012+',
      'D1',
      4,
      2,
      265,
      459,
    ),
    novaPeca(
      10,
      'KE-9080',
      'Kit embreagem completo',
      'Sachs',
      'Transmissão',
      'Master 2.3 dCi 2013+',
      'D2',
      0,
      1,
      980,
      1690,
    ),
    novaPeca(11, 'VE-500', 'Vela aquecedora', 'NGK', 'Motor', 'Sprinter 311/313/415 CDI', 'A4', 12, 4, 64, 119),
    novaPeca(
      12,
      'OL-15W',
      'Óleo de motor 15W40 (balde 20 L)',
      'Lubrax',
      'Lubrificantes',
      'Linha diesel em geral',
      'E1',
      7,
      3,
      389,
      599,
    ),
  ]
  const PROD = Object.fromEntries(produtos.map((p) => [p.id, p]))
  const pp = (id) => {
    const produto = PROD[id]
    return {
      codigo: produto.codigo,
      descricao: produto.descricao,
      unidade: produto.unidade,
      codigo_original: produto.codigo_original,
      codigo_fabricante: produto.codigo_fabricante,
    }
  }
  const clientes = [
    {
      id: 1,
      nome: 'Transportes Rota Sul Ltda',
      documento: '12.345.678/0001-90',
      telefone: '(11) 98888-1234',
      contato: 'Sr. Paulo',
      ativo: true,
      prazo_liberado: true,
      prazo_dias: 30,
      limite_credito: 8000,
      vendedor_id: VEND,
      cidade: 'Guarulhos',
      uf: 'SP',
    },
    {
      id: 2,
      nome: 'Viação Bom Caminho',
      documento: '98.765.432/0001-10',
      telefone: '(11) 97777-4321',
      contato: null,
      ativo: true,
      prazo_liberado: true,
      prazo_dias: 28,
      limite_credito: 5000,
      vendedor_id: VEND,
      cidade: 'São Paulo',
      uf: 'SP',
    },
    {
      id: 3,
      nome: 'Oficina do Zé Diesel',
      documento: '',
      telefone: '(11) 96666-1111',
      contato: null,
      ativo: true,
      prazo_liberado: false,
      prazo_dias: 30,
      limite_credito: null,
      vendedor_id: null,
      cidade: 'Osasco',
      uf: 'SP',
    },
    {
      id: 4,
      nome: 'Escolar Pequeno Mundo',
      documento: '',
      telefone: '(11) 95555-2222',
      contato: null,
      ativo: true,
      prazo_liberado: true,
      prazo_dias: 15,
      limite_credito: 3000,
      vendedor_id: null,
      cidade: 'Barueri',
      uf: 'SP',
    },
  ]
  const CLI = Object.fromEntries(clientes.map((c) => [c.id, c]))
  const veiculos = [
    {
      id: 1,
      cliente_id: 1,
      placa: 'FRT2A31',
      marca: 'Mercedes-Benz',
      modelo: 'Sprinter 415 CDI',
      ano: 2019,
      ativo: true,
    },
    { id: 2, cliente_id: 2, placa: 'BCM4E77', marca: 'Marcopolo', modelo: 'Volare W9', ano: 2018, ativo: true },
  ]
  const VEI = Object.fromEntries(veiculos.map((v) => [v.id, v]))

  // vendas dos últimos 12 meses, crescendo (o mês atual até hoje)
  const vendas = [],
    movimentacoes = []
  let vid = 0
  for (let mesesAtras = 11; mesesAtras >= 0; mesesAtras--) {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - mesesAtras, 1, 12)
    const ultimoDia = mesesAtras === 0 ? hoje.getDate() : new Date(ini.getFullYear(), ini.getMonth() + 1, 0).getDate()
    const quantidadeVendas = mesesAtras === 0 ? Math.max(4, Math.round(ultimoDia * 3.6)) : 26 + (11 - mesesAtras) * 4
    for (let j = 0; j < quantidadeVendas; j++) {
      vid++
      const quando = new Date(
        ini.getFullYear(),
        ini.getMonth(),
        sorteio.entre(1, ultimoDia),
        sorteio.entre(8, 17),
        sorteio.entre(0, 59),
      )
      if (quando > agora) quando.setTime(agora - sorteio.entre(10, 300) * 60000)
      const usados = new Set(),
        itens = []
      let total = 0
      for (let itensRestantes = sorteio.entre(1, 3); itensRestantes > 0; itensRestantes--) {
        const produto = sorteio.um(produtos)
        if (usados.has(produto.id)) continue
        usados.add(produto.id)
        const quantidade = produto.preco_venda < 150 ? sorteio.um([1, 1, 1, 2, 2, 4]) : 1
        itens.push({
          id: vid * 10 + itens.length,
          venda_id: vid,
          produto_id: produto.id,
          quantidade,
          preco_unitario: produto.preco_venda,
          custo_unitario: produto.custo,
          produtos: pp(produto.id),
        })
        total += quantidade * produto.preco_venda
      }
      total = Math.round(total * sorteio.um([1, 1, 0.95]) * 100) / 100
      const forma = sorteio.um(['pix', 'pix', 'dinheiro', 'credito', 'debito', 'prazo'])
      const cid = sorteio.um([1, 2, 3, 4, null, null]),
        uid = sorteio.um([ADMIN, VEND])
      vendas.push({
        id: vid,
        criado_em: iso(quando),
        total,
        subtotal: total,
        desconto: 0,
        status: 'concluida',
        forma_pagamento: forma,
        observacao: null,
        cliente_id: cid,
        veiculo_id: cid === 1 ? 1 : null,
        usuario_id: uid,
        clientes: CLI[cid] || null,
        veiculos: cid === 1 ? VEI[1] : null,
        vendedor: { nome: NOMES[uid] },
        banco: forma === 'pix' ? { nome: 'Bradesco' } : null,
        venda_itens: itens,
      })
      if (diaISO(quando) === diaISO(agora)) {
        for (const it of itens)
          movimentacoes.push({
            id: movimentacoes.length + 1,
            tipo: 'saida',
            produto_id: it.produto_id,
            quantidade: it.quantidade,
            documento: `Venda #${vid}`,
            criado_em: iso(quando),
            usuario_id: uid,
          })
      }
    }
  }
  const nove = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 9, 5)
  movimentacoes.push({
    id: movimentacoes.length + 1,
    tipo: 'entrada',
    produto_id: 1,
    quantidade: 10,
    documento: 'NF 45.812',
    criado_em: iso(nove),
    usuario_id: ADMIN,
  })
  movimentacoes.push({
    id: movimentacoes.length + 1,
    tipo: 'entrada',
    produto_id: 4,
    quantidade: 6,
    documento: 'NF 45.812',
    criado_em: iso(nove),
    usuario_id: ADMIN,
  })
  for (const movimento of movimentacoes) {
    movimento.produtos = pp(movimento.produto_id)
    movimento.perfis = { nome: NOMES[movimento.usuario_id] }
  }

  // despesas: fixas todo mês + frete
  const FIXAS = [
    ['Aluguel do galpão', 'Aluguel', 3200, 5],
    ['Salário — balconista', 'Salários e funcionários', 2400, 5],
    ['INSS e FGTS', 'Encargos (INSS, FGTS)', 690, 20],
    ['Energia elétrica', 'Energia elétrica', 410, 15],
    ['Internet e telefone', 'Internet e telefone', 189, 10],
    ['Escritório de contabilidade', 'Contador', 650, 10],
    ['Simples Nacional (DAS)', 'Impostos', 1450, 20],
  ]
  const despesas = []
  for (let mesesAtras = 11; mesesAtras >= 0; mesesAtras--) {
    for (const [descricao, categoria, valorFixa, dia] of FIXAS) {
      const data = new Date(hoje.getFullYear(), hoje.getMonth() - mesesAtras, dia, 12)
      const valor = ['Energia elétrica', 'Impostos'].includes(categoria)
        ? Math.round(valorFixa * (0.85 + sorteio.prox() * 0.3) * 100) / 100
        : valorFixa
      const pago = data < hoje
      despesas.push({
        id: despesas.length + 1,
        descricao,
        categoria,
        valor,
        data: diaISO(data),
        pago,
        pago_em: pago ? diaISO(data) : null,
      })
    }
    despesas.push({
      id: despesas.length + 1,
      descricao: 'Frete de mercadoria',
      categoria: 'Frete e combustível',
      valor: Math.round((180 + sorteio.prox() * 240) * 100) / 100,
      data: diaISO(new Date(hoje.getFullYear(), hoje.getMonth() - mesesAtras, Math.min(8, hoje.getDate()), 12)),
      pago: true,
      pago_em: null,
    })
  }
  // duas contas em aberto com vencimento hoje (para "Paguei hoje" e "Pagar…" com juros)
  despesas.push({
    id: despesas.length + 1,
    descricao: 'Conta de água',
    categoria: 'Água',
    valor: 89.9,
    data: diaISO(hoje),
    pago: false,
    pago_em: null,
    juros: 0,
    pago_conta_bancaria_id: null,
  })
  despesas.push({
    id: despesas.length + 1,
    descricao: 'Internet da loja',
    categoria: 'Internet e telefone',
    valor: 129.9,
    data: diaISO(hoje),
    pago: false,
    pago_em: null,
    juros: 0,
    pago_conta_bancaria_id: null,
  })
  const despesa_categorias = [
    'Salários e funcionários',
    'Encargos (INSS, FGTS)',
    'Pró-labore',
    'Aluguel',
    'Energia elétrica',
    'Água',
    'Internet e telefone',
    'Impostos',
    'Contador',
    'Sistemas e assinaturas',
    'Frete e combustível',
    'Manutenção',
    'Taxas de cartão',
    'Outros',
  ].map((nome, i) => ({ id: i + 1, nome, ordem: i + 1, ativo: true }))
  const despesas_fixas = FIXAS.map(([descricao, categoria, valor, dia], i) => ({
    id: i + 1,
    descricao,
    categoria,
    valor,
    dia,
    ativo: true,
  }))

  const emDias = (d) => diaISO(new Date(+hoje + d * 864e5))
  const conta = (id, venda, cid, valor, valor_pago, venc) => ({
    id,
    venda_id: venda,
    cliente_id: cid,
    valor,
    valor_pago,
    vencimento: emDias(venc),
    status: 'aberta',
    observacao: null,
    clientes: { ...CLI[cid] },
    vendas: { id: venda, criado_em: iso(new Date(+hoje - 20 * 864e5)), forma_pagamento: 'prazo' },
    recebimentos: valor_pago
      ? [
          {
            id: 1,
            valor: valor_pago,
            forma: 'pix',
            recebido_em: iso(new Date(+hoje - 2 * 864e5)),
            observacao: null,
            usuario: { nome: 'Caio' },
            banco: { nome: 'Bradesco' },
          },
        ]
      : [],
  })
  const contas_receber = [
    conta(1, vid - 2, 1, 1840, 0, 3),
    conta(2, vid - 7, 2, 978, 300, 5),
    conta(3, vid - 19, 4, 459, 0, -2),
    conta(4, vid - 1, 1, 2310, 0, 28),
  ]

  const fornecedores = [
    {
      id: 1,
      nome: 'Distribuidora Diesel Forte',
      cnpj: '11.222.333/0001-44',
      contato: 'Rita',
      telefone: '(11) 4000-1000',
      whatsapp: '(11) 94000-1000',
      email: 'vendas@dieselforte.exemplo',
      cidade: 'São Paulo',
      prazo_entrega_dias: 2,
      observacoes: null,
      ativo: true,
      garantia_destacar_icms: true,
      garantia_incluir_despesas: false,
    },
    {
      id: 2,
      nome: 'Freios & Cia Atacado',
      cnpj: '55.666.777/0001-88',
      contato: 'Jorge',
      telefone: '(11) 4000-2000',
      whatsapp: '(11) 94000-2000',
      email: 'pedidos@freioscia.exemplo',
      cidade: 'Campinas',
      prazo_entrega_dias: 4,
      observacoes: null,
      ativo: true,
      garantia_destacar_icms: false,
      garantia_incluir_despesas: false,
    },
  ]
  const forn = (f) => ({ nome: f.nome, whatsapp: f.whatsapp, email: f.email, contato: f.contato })
  const pit = (id, pid, produto_id, quantidade, custo_unitario, quantidade_recebida = null) => ({
    id,
    pedido_id: pid,
    produto_id,
    quantidade,
    custo_unitario,
    quantidade_recebida,
    produtos: pp(produto_id),
  })
  const ped = (id, fornecedor, status, dias, itens, extra = {}) => ({
    id,
    fornecedor_id: fornecedor.id,
    status,
    observacao: null,
    usuario_id: ADMIN,
    criado_em: iso(new Date(+agora - dias * 864e5)),
    enviado_em: status === 'aberto' ? null : iso(new Date(+agora - dias * 864e5)),
    recebido_em: null,
    pago_em: null,
    banco_pago: null,
    numero_nota: null,
    fornecedores: forn(fornecedor),
    pedido_itens: itens,
    pedido_parcelas: [],
    ...extra,
  })
  const pedidos_compra = [
    ped(3, fornecedores[0], 'aberto', 0.1, [pit(31, 3, 7, 3, 198), pit(32, 3, 10, 2, 980)]),
    ped(2, fornecedores[1], 'enviado', 2, [pit(21, 2, 5, 4, 289)], { observacao: 'Entregar até sexta' }),
    ped(1, fornecedores[0], 'recebido', 3, [pit(11, 1, 1, 10, 38.5, 10), pit(12, 1, 4, 6, 118, 6)], {
      recebido_em: iso(new Date(+agora - 864e5)),
    }),
    // pedido já com 2 boletos: o 1º vence na segunda que vem (aparece no calendário da "semana que vem")
    ped(4, fornecedores[1], 'recebido', 6, [pit(41, 4, 5, 2, 289, 2)], {
      recebido_em: iso(new Date(+agora - 5 * 864e5)),
      numero_nota: '46190',
    }),
  ]
  const segundaQueVem = emDias((8 - hoje.getDay()) % 7 || 7)
  pedidos_compra[3].pedido_parcelas = [
    {
      id: 401,
      pedido_id: 4,
      numero: 1,
      vencimento: segundaQueVem,
      valor: 289,
      pago_em: null,
      valor_pago: null,
      banco: null,
    },
    {
      id: 402,
      pedido_id: 4,
      numero: 2,
      vencimento: emDias(((8 - hoje.getDay()) % 7 || 7) + 30),
      valor: 289,
      pago_em: null,
      valor_pago: null,
      banco: null,
    },
  ]
  const pedido_parcelas = pedidos_compra.flatMap((pedido) =>
    pedido.pedido_parcelas.map((boleto) => ({
      ...boleto,
      pedidos_compra: {
        id: pedido.id,
        status: pedido.status,
        numero_nota: pedido.numero_nota,
        fornecedores: { nome: pedido.fornecedores.nome },
      },
    })),
  )

  const cot = (id, cid, veid, status, itens, dias, motivo_perda = null) => {
    const its = itens.map(([pid, q], k) => ({
      id: id * 10 + k,
      cotacao_id: id,
      produto_id: pid,
      codigo: PROD[pid].codigo,
      descricao: PROD[pid].descricao,
      quantidade: q,
      preco_unitario: PROD[pid].preco_venda,
    }))
    const tot = its.reduce((s, x) => s + x.quantidade * x.preco_unitario, 0)
    return {
      id,
      cliente_id: cid,
      veiculo_id: veid,
      contato_nome: null,
      contato_telefone: null,
      subtotal: tot,
      desconto: 0,
      total: tot,
      status,
      valido_ate: null,
      motivo_perda,
      observacao: null,
      venda_id: null,
      usuario_id: VEND,
      criado_em: iso(new Date(+agora - dias * 864e5)),
      atualizado_em: iso(new Date(+agora - dias * 864e5)),
      fechada_em: null,
      clientes: CLI[cid] || null,
      veiculos: VEI[veid] || null,
      vendedor: { nome: 'Marcos' },
      cotacao_itens: its,
    }
  }
  const cotacoes = [
    cot(5, 2, 2, 'aberta', [[10, 1]], 1),
    cot(
      4,
      3,
      null,
      'aberta',
      [
        [4, 1],
        [11, 4],
      ],
      0.2,
    ),
    cot(
      3,
      1,
      1,
      'vendida',
      [
        [9, 2],
        [1, 2],
      ],
      4,
    ),
    cot(2, 4, null, 'perdida', [[8, 1]], 6, 'Preço alto'),
    {
      ...cot(1, null, null, 'perdida', [[6, 1]], 9, 'Não tinha a peça'),
      contato_nome: 'Sr. Antônio',
      contato_telefone: '(11) 93333-0000',
    },
  ]

  const extrato_bancario = [
    [1, 690, 'Venda Pix'],
    [2, 1250, 'Venda Pix'],
    [3, -1093, 'Pedido de compra #1'],
    [5, 980, 'Venda Pix'],
    [8, -3200, 'Aluguel do galpão'],
  ].map(([d, valor, descricao], i) => ({
    conta_bancaria_id: 1,
    data: emDias(-d),
    valor,
    descricao,
    origem: valor > 0 ? 'venda' : 'pedido',
    origem_id: i + 1,
    tipo: valor > 0 ? 'entrada' : 'saida',
  }))
  const auditoria = [
    {
      id: 1,
      tabela: 'produtos',
      registro_id: '4',
      descricao: 'PF-2210 · Pastilha de freio dianteira',
      campo: 'preco_venda',
      valor_antigo: '209',
      valor_novo: '219',
      usuario_id: ADMIN,
      em: iso(new Date(+agora - 2 * 36e5)),
      usuario: { nome: 'Caio' },
    },
    {
      id: 2,
      tabela: 'clientes',
      registro_id: '1',
      descricao: 'Transportes Rota Sul Ltda',
      campo: 'limite_credito',
      valor_antigo: '5000',
      valor_novo: '8000',
      usuario_id: ADMIN,
      em: iso(new Date(+agora - 864e5)),
      usuario: { nome: 'Caio' },
    },
  ]
  // uma garantia aberta, para a tela não começar vazia
  const pecaDaGarantia = produtos[1]
  const garantias = [
    {
      id: 900,
      fornecedor_id: 2,
      status: 'aberta',
      cfop: '5949',
      destacar_icms: false,
      incluir_despesas: false,
      transporte: 'Nosso carro',
      frete_por_conta: 'destinatario',
      frete: 0,
      seguro: 0,
      outras_despesas: 0,
      descontos: 0,
      nfe_referenciada: null,
      numero_nota: null,
      observacao: 'Aguardando retirada',
      baixou_estoque: false,
      resultado: null,
      criado_em: new Date(Date.now() - 3 * 864e5).toISOString(),
      fornecedores: { nome: 'Freios & Cia Atacado', cnpj: '55.666.777/0001-88', cidade: 'Campinas' },
      garantia_itens: [
        {
          id: 901,
          garantia_id: 900,
          produto_id: pecaDaGarantia.id,
          quantidade: 1,
          valor_unitario: 120,
          ncm: '87083090',
          cst: '000',
          icms_pct: 18,
          ipi_pct: 0,
          defeito: 'Chiando ao frear',
          produtos: { codigo: pecaDaGarantia.codigo, descricao: pecaDaGarantia.descricao, unidade: 'UN' },
        },
      ],
    },
  ]

  return {
    garantias,
    perfis: [
      { id: ADMIN, nome: 'Caio', email: 'caio@exemplo.com', papel: 'admin', ativo: true },
      { id: VEND, nome: 'Marcos', email: 'marcos@exemplo.com', papel: 'funcionario', ativo: true },
    ],
    produtos,
    clientes,
    veiculos,
    vendas,
    movimentacoes,
    despesas,
    despesa_categorias,
    despesas_fixas,
    contas_receber,
    fornecedores,
    pedidos_compra,
    cotacoes,
    pedido_parcelas,
    cotacao_itens: cotacoes.flatMap((c) => c.cotacao_itens),
    extrato_bancario,
    auditoria,
    recebimentos: [],
    lancamentos_bancarios: [],
    produto_fornecedores: [],
    // (v30) dados fiscais da loja (uma linha só) e notas emitidas (vazia: só o servidor grava)
    empresa_fiscal: [
      {
        id: 1,
        crt: 1,
        serie_nfce: 1,
        serie_nfe: 1,
        ambiente: 'homologacao',
        csosn_padrao: '102',
        pis_cofins_cst: '49',
        informacoes_complementares: 'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL.',
      },
    ],
    notas_fiscais: [],
    contas_bancarias: [
      {
        id: 1,
        nome: 'Bradesco',
        tipo: 'banco',
        padrao: true,
        ativo: true,
        saldo_inicial: 5000,
        saldo_inicial_em: emDias(-60),
      },
    ],
  }
}

let DB = criarDados()
let LOG = []
let ID = 1000
const proxId = () => ++ID

// ---------------- filtros do PostgREST (só os que o sistema usa)
function casa(linha, coluna, op) {
  if (op.startsWith('not.')) return !casa(linha, coluna, op.slice(4))
  const [operador, ...resto] = op.split('.')
  const valorFiltro = resto.join('.')
  let valorCelula = linha[coluna]
  if (operador === 'is') return valorFiltro === 'null' ? valorCelula == null : valorCelula === (valorFiltro === 'true')
  if (operador === 'in')
    return valorFiltro
      .replace(/^\(|\)$/g, '')
      .split(',')
      .map((s) => s.replace(/"/g, ''))
      .includes(String(valorCelula))
  if (valorCelula === undefined || valorCelula === null) return false
  if (typeof valorCelula === 'boolean') valorCelula = String(valorCelula)
  const numeroCelula = Number(valorCelula),
    numeroFiltro = Number(valorFiltro),
    num = !Number.isNaN(numeroCelula) && !Number.isNaN(numeroFiltro) && valorFiltro !== ''
  const [esquerda, direita] = num ? [numeroCelula, numeroFiltro] : [String(valorCelula), valorFiltro]
  return (
    {
      eq: esquerda === direita,
      neq: esquerda !== direita,
      gte: esquerda >= direita,
      gt: esquerda > direita,
      lte: esquerda <= direita,
      lt: esquerda < direita,
      ilike: String(valorCelula).toLowerCase().includes(valorFiltro.replace(/\*/g, '').toLowerCase()),
    }[operador] ?? true
  )
}
function filtrar(linhas, params) {
  let resultado = [...linhas]
  for (const [chave, valor] of params) {
    if (['select', 'order', 'limit', 'offset', 'or', 'on_conflict', 'columns'].includes(chave) || chave.includes('.'))
      continue
    resultado = resultado.filter((r) => casa(r, chave, valor))
  }
  return resultado
}
function ordenar(registros, order) {
  if (!order) return registros
  for (const parte of order.split(',').reverse()) {
    const [col, ...mods] = parte.split('.')
    const desc = mods.includes('desc')
    registros.sort((a, b) => {
      const valorA = a[col],
        valorB = b[col]
      if (valorA === valorB) return 0
      if (valorA == null) return 1
      if (valorB == null) return -1
      return (valorA < valorB ? -1 : 1) * (desc ? -1 : 1)
    })
  }
  return registros
}

// ---------------- funções do banco
function registrarVenda(argumentos) {
  for (const it of argumentos.p_itens) {
    const produto = DB.produtos.find((x) => x.id === it.produto_id)
    if (!produto || produto.estoque < it.quantidade)
      return {
        erro: {
          code: 'P0001',
          message: `Estoque insuficiente para "${produto?.descricao}": disponível ${produto?.estoque}, saída de ${it.quantidade}.`,
        },
      }
  }
  const ja = argumentos.p_id_offline && DB.vendas.find((v) => v.id_offline === argumentos.p_id_offline)
  if (ja) return { valor: ja.id }
  const id = proxId()
  const itens = argumentos.p_itens.map((it, indice) => {
    const produto = DB.produtos.find((x) => x.id === it.produto_id)
    produto.estoque -= it.quantidade
    return {
      id: id * 10 + indice,
      venda_id: id,
      produto_id: produto.id,
      quantidade: it.quantidade,
      preco_unitario: it.preco_unitario,
      custo_unitario: produto.custo,
      produtos: { codigo: produto.codigo, descricao: produto.descricao, unidade: produto.unidade },
    }
  })
  const subtotal = itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0)
  const cli = DB.clientes.find((c) => c.id === argumentos.p_cliente_id) || null
  DB.vendas.push({
    id,
    id_offline: argumentos.p_id_offline || null,
    criado_em: new Date().toISOString(),
    status: 'concluida',
    subtotal,
    desconto: argumentos.p_desconto,
    total: Math.round((subtotal - argumentos.p_desconto) * 100) / 100,
    forma_pagamento: argumentos.p_forma_pagamento,
    observacao: argumentos.p_observacao,
    vencimento: argumentos.p_vencimento,
    cliente_id: argumentos.p_cliente_id,
    veiculo_id: argumentos.p_veiculo_id,
    usuario_id: ADMIN,
    clientes: cli,
    veiculos: DB.veiculos.find((v) => v.id === argumentos.p_veiculo_id) || null,
    vendedor: { nome: 'Caio' },
    banco: argumentos.p_conta_bancaria_id ? { nome: 'Bradesco' } : null,
    venda_itens: itens,
  })
  return { valor: id }
}

// ---------------- servidor
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS,HEAD',
  'Access-Control-Expose-Headers': '*',
}
function responder(res, status, corpo, extra = {}) {
  const txt = corpo === undefined ? '' : JSON.stringify(corpo)
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json', ...extra })
  res.end(txt)
}
function sessao() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3 * 86400
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ADMIN, exp, role: 'authenticated' })}.sig`,
    refresh_token: 'r',
    expires_in: 3 * 86400,
    expires_at: exp,
    token_type: 'bearer',
    user: { id: ADMIN, email: 'caio@exemplo.com', aud: 'authenticated', role: 'authenticated' },
  }
}
export { sessao }

const servidor = http.createServer((req, res) => {
  let corpoTxt = ''
  req.on('data', (c) => {
    corpoTxt += c
  })
  req.on('end', () => {
    const endereco = new URL(req.url, 'http://x')
    let corpo = null
    try {
      corpo = corpoTxt ? JSON.parse(corpoTxt) : null
    } catch {
      corpo = null
    } // arquivo (PDF) não é JSON
    const umSo = (req.headers.accept || '').includes('vnd.pgrst.object')
    const devolver = (req.headers.prefer || '').includes('return=representation')
    if (req.method === 'OPTIONS') return responder(res, 204)
    if (endereco.pathname === '/test/reset') {
      DB = criarDados()
      LOG = []
      ID = 1000
      return responder(res, 200, { ok: true })
    }
    if (endereco.pathname === '/test/log') return responder(res, 200, LOG)
    if (endereco.pathname.startsWith('/auth/v1/token')) return responder(res, 200, sessao())
    if (endereco.pathname.startsWith('/auth/v1/user')) return responder(res, 200, sessao().user)
    if (endereco.pathname.startsWith('/auth/v1/logout')) return responder(res, 204)
    if (endereco.pathname.startsWith('/auth/v1')) return responder(res, 200, {})
    // Storage: guardar arquivo e criar link assinado (PDF do pedido)
    if (endereco.pathname.startsWith('/storage/v1/object/sign/')) {
      const caminho = endereco.pathname.slice('/storage/v1/object/sign/'.length)
      LOG.push({ link: caminho, expiresIn: corpo?.expiresIn })
      return responder(res, 200, { signedURL: `/object/sign/${caminho}?token=link-de-teste` })
    }
    if (endereco.pathname.startsWith('/storage/v1/object/') && req.method === 'POST') {
      const caminho = endereco.pathname.slice('/storage/v1/object/'.length)
      LOG.push({ upload: caminho, bytes: corpoTxt.length })
      return responder(res, 200, { Key: caminho, Id: 'arquivo-' + proxId() })
    }
    if (endereco.pathname.startsWith('/functions/v1/'))
      return responder(res, 503, { error: 'Função não disponível no Supabase falso.' })
    const rota = endereco.pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)/)
    if (!rota) return responder(res, 404, { message: 'não encontrado' })
    const [, rpc, nome] = rota
    const params = [...endereco.searchParams.entries()]

    if (rpc) {
      LOG.push({ rpc: nome, args: corpo })
      if (nome === 'registrar_venda') {
        const resultado = registrarVenda(corpo)
        return resultado.erro ? responder(res, 400, resultado.erro) : responder(res, 200, resultado.valor)
      }
      if (nome === 'listar_backups') return responder(res, 200, [])
      // (v29) o custo vem por estas funções (aqui o usuário é sempre o administrador)
      if (nome === 'custos') {
        const ids = corpo.p_ids ? new Set(corpo.p_ids.map(Number)) : null
        const linhas =
          corpo.p_tabela === 'produtos'
            ? DB.produtos.map((p) => ({ id: p.id, custo: p.custo }))
            : corpo.p_tabela === 'venda_itens'
              ? DB.vendas.flatMap((v) => v.venda_itens || []).map((i) => ({ id: i.id, custo: i.custo_unitario }))
              : DB.movimentacoes.map((m) => ({ id: m.id, custo: m.custo_unitario ?? null }))
        return responder(res, 200, ids ? linhas.filter((l) => ids.has(Number(l.id))) : linhas)
      }
      if (nome === 'custos_fornecedores')
        return responder(
          res,
          200,
          DB.produto_fornecedores
            .filter((v) => !corpo.p_produto_id || v.produto_id === corpo.p_produto_id)
            .map((v) => ({ produto_id: v.produto_id, fornecedor_id: v.fornecedor_id, custo: v.custo })),
        )
      if (nome === 'salvar_fornecedor_da_peca') {
        const vinculo = {
          produto_id: corpo.p_produto_id,
          fornecedor_id: corpo.p_fornecedor_id,
          codigo_fornecedor: corpo.p_codigo_fornecedor || null,
          custo: corpo.p_custo,
          preferencial: !!corpo.p_preferencial,
        }
        DB.produto_fornecedores = DB.produto_fornecedores.filter(
          (v) => !(v.produto_id === vinculo.produto_id && v.fornecedor_id === vinculo.fornecedor_id),
        )
        DB.produto_fornecedores.push(vinculo)
        return responder(res, 200, null)
      }
      if (nome === 'atualizar_fiscal_pecas') {
        const naoAchou = []
        let atualizadas = 0
        for (const item of corpo.p_itens) {
          const peca = DB.produtos.find((p) => p.codigo.toLowerCase() === String(item.codigo).toLowerCase())
          if (!peca) {
            naoAchou.push(item.codigo)
            continue
          }
          for (const campo of ['ncm', 'cest', 'csosn', 'cfop_venda']) if (item[campo]) peca[campo] = item[campo]
          if (item.origem !== '' && item.origem != null) peca.origem = Number(item.origem)
          atualizadas++
        }
        return responder(res, 200, { atualizadas, nao_encontradas: naoAchou })
      }
      if (nome === 'registrar_garantia' || nome === 'alterar_garantia') {
        const cab = corpo.p_garantia
        const fornecedor = DB.fornecedores.find((f) => f.id === cab.fornecedor_id)
        const garantia =
          nome === 'alterar_garantia'
            ? DB.garantias.find((g) => g.id === corpo.p_id)
            : {
                id: proxId(),
                status: 'aberta',
                criado_em: new Date().toISOString(),
                baixou_estoque: !!corpo.p_baixar_estoque,
              }
        Object.assign(garantia, cab, { fornecedores: { nome: fornecedor?.nome, cnpj: fornecedor?.cnpj } })
        if (corpo.p_itens)
          garantia.garantia_itens = corpo.p_itens.map((i) => {
            const peca = DB.produtos.find((p) => p.id === i.produto_id)
            return {
              id: proxId(),
              garantia_id: garantia.id,
              ...i,
              produtos: { codigo: peca.codigo, descricao: peca.descricao, unidade: peca.unidade },
            }
          })
        if (nome === 'registrar_garantia') {
          DB.garantias.unshift(garantia)
          if (garantia.baixou_estoque)
            for (const i of garantia.garantia_itens)
              DB.produtos.find((p) => p.id === i.produto_id).estoque -= i.quantidade
          return responder(res, 200, garantia.id)
        }
        return responder(res, 200, null)
      }
      if (nome === 'cancelar_garantia') {
        const garantia = DB.garantias.find((g) => g.id === corpo.p_id)
        if (garantia.baixou_estoque)
          for (const i of garantia.garantia_itens)
            DB.produtos.find((p) => p.id === i.produto_id).estoque += i.quantidade
        garantia.status = 'cancelada'
        return responder(res, 200, null)
      }
      if (nome === 'receber_pedido') {
        const ped = DB.pedidos_compra.find((x) => x.id === corpo.p_pedido_id)
        if (!ped) return responder(res, 400, { message: 'Pedido não encontrado.' })
        for (const it of corpo.p_itens)
          Object.assign(ped.pedido_itens.find((i) => i.id === it.item_id) || {}, {
            quantidade_recebida: it.quantidade_recebida,
            imposto_pct: it.imposto_pct,
          })
        Object.assign(ped, { status: 'recebido', recebido_em: new Date().toISOString() })
        return responder(res, 200, null)
      }
      if (nome === 'salvar_parcelas') {
        const ped = DB.pedidos_compra.find((x) => x.id === corpo.p_pedido_id)
        ped.numero_nota = corpo.p_numero_nota || null
        ped.pedido_parcelas = corpo.p_parcelas.map((b, k) => ({
          id: proxId(),
          pedido_id: ped.id,
          numero: k + 1,
          vencimento: b.vencimento,
          valor: b.valor,
          pago_em: null,
          valor_pago: null,
          banco: null,
        }))
        return responder(res, 200, null)
      }
      if (nome === 'pagar_despesa') {
        Object.assign(
          DB.despesas.find((d) => d.id === corpo.p_despesa_id),
          {
            pago: true,
            pago_em: corpo.p_data,
            pago_conta_bancaria_id: corpo.p_conta_bancaria_id,
            juros: corpo.p_juros,
          },
        )
        return responder(res, 200, null)
      }
      if (nome === 'desfazer_pagamento_despesa') {
        Object.assign(
          DB.despesas.find((d) => d.id === corpo.p_despesa_id),
          { pago: false, pago_em: null, pago_conta_bancaria_id: null, juros: 0 },
        )
        return responder(res, 200, null)
      }
      if (nome === 'pagar_parcela') {
        const ped = DB.pedidos_compra.find((x) => x.pedido_parcelas.some((b) => b.id === corpo.p_parcela_id))
        Object.assign(
          ped.pedido_parcelas.find((b) => b.id === corpo.p_parcela_id),
          { pago_em: corpo.p_data, valor_pago: corpo.p_valor, banco: { nome: 'Bradesco' } },
        )
        return responder(res, 200, null)
      }
      return responder(res, 200, null)
    }
    const tabela = DB[nome] || (DB[nome] = [])
    if (req.method === 'GET' || req.method === 'HEAD') {
      let registros = ordenar(filtrar(tabela, params), endereco.searchParams.get('order'))
      const range = req.headers.range
      if (range) {
        const [inicio, fim] = range.split('-').map(Number)
        registros = registros.slice(inicio, fim + 1)
      }
      if (endereco.searchParams.get('limit')) registros = registros.slice(0, Number(endereco.searchParams.get('limit')))
      if (umSo)
        return registros.length
          ? responder(res, 200, registros[0])
          : responder(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })
      return responder(res, 200, registros, { 'Content-Range': `0-${Math.max(registros.length - 1, 0)}/*` })
    }
    if (req.method === 'POST') {
      const linhas = (Array.isArray(corpo) ? corpo : [corpo]).map((x) => ({
        id: proxId(),
        criado_em: new Date().toISOString(),
        ...x,
      }))
      for (const linha of linhas) {
        if (nome === 'cotacoes')
          Object.assign(linha, {
            status: linha.status || 'aberta',
            cotacao_itens: [],
            clientes: DB.clientes.find((c) => c.id === linha.cliente_id) || null,
            veiculos: null,
            vendedor: { nome: 'Caio' },
          })
        if (nome === 'cotacao_itens') DB.cotacoes.find((c) => c.id === linha.cotacao_id)?.cotacao_itens.push(linha)
        tabela.push(linha)
      }
      LOG.push({ insert: nome, linhas })
      if (!devolver) return responder(res, 201)
      return responder(res, 201, umSo ? linhas[0] : linhas)
    }
    if (req.method === 'PATCH') {
      const alvo = filtrar(tabela, params)
      for (const registro of alvo) Object.assign(registro, corpo)
      LOG.push({ update: nome, filtro: Object.fromEntries(params), dados: corpo })
      return devolver ? responder(res, 200, umSo ? alvo[0] : alvo) : responder(res, 204)
    }
    if (req.method === 'DELETE') {
      const alvo = new Set(filtrar(tabela, params))
      DB[nome] = tabela.filter((r) => !alvo.has(r))
      LOG.push({ delete: nome, filtro: Object.fromEntries(params) })
      return responder(res, 204)
    }
    return responder(res, 405, {})
  })
})

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  servidor.listen(PORTA, () => console.log(`Supabase falso em http://localhost:${PORTA}`))
}
