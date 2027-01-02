// TESTE DE FUMAÇA DAS TELAS: abre o sistema de verdade num navegador, ligado ao Supabase falso
// (e2e/supabase-falso.mjs, com dados de exemplo), e confere que nada quebra.
// Rodar: npm run test:e2e   (o GitHub roda a cada push, no CI)
import { test, expect } from '@playwright/test'

const SUPABASE_FALSO = 'http://localhost:54321'
const ADMIN = '11111111-1111-1111-1111-111111111111'

// Login de mentira: a sessão é colocada no navegador antes do sistema abrir.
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

const MENU = [
  'Painel',
  'Balcão',
  'Orçamentos',
  'Peças',
  'Clientes',
  'Contas a receber',
  'Movimentações',
  'Financeiro',
  'Bancos',
  'Pedidos de compra',
  'Fornecedores',
  'Relatórios',
  'Equipe',
  'Alterações',
  'Dados fiscais',
  'Backup',
]

let errosJS
test.beforeEach(async ({ page, request }) => {
  await request.post(SUPABASE_FALSO + '/test/reset')
  // fontes do Google: respondidas na hora (o teste não depende da internet)
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) =>
    r.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  )
  await page.addInitScript((sessaoFalsa) => {
    if (!localStorage.getItem('sb-localhost-auth-token'))
      localStorage.setItem('sb-localhost-auth-token', JSON.stringify(sessaoFalsa))
  }, sessao())
  errosJS = []
  page.on('pageerror', (e) => errosJS.push(e.message))
  page.on('dialog', (d) => d.accept())
})
test.afterEach(() => {
  expect(errosJS, 'erros de JavaScript na página').toEqual([])
})

const semTelaDeErro = (page) => expect(page.getByText('Algo deu errado nesta tela')).toHaveCount(0)
const ultimoLog = async (request) => await (await request.get(SUPABASE_FALSO + '/test/log')).json()

test('todas as telas do menu abrem sem erro e cada uma tem o seu endereço', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.nav-item').first()).toBeVisible()
  for (const nome of MENU) {
    await page.locator('.nav-item', { hasText: nome }).first().click()
    await expect(page.locator('main h1').first()).toBeVisible()
    await semTelaDeErro(page)
  }
  await expect(page).toHaveURL(/#\/backup$/)
})

test('o endereço abre a tela certa, o F5 mantém e o "voltar" funciona', async ({ page }) => {
  await page.goto('/#/financeiro')
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible()
  await page.locator('.nav-item', { hasText: 'Balcão' }).click()
  await expect(page).toHaveURL(/#\/balcao$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible()
  await page.goto('/#/nao-existe')
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()
})

test('venda no Balcão: carrinho, desconto, troco e registrar_venda()', async ({ page, request }) => {
  await page.goto('/#/balcao')
  const busca = page.locator('.balcao-itens input[type=search]')
  for (const cod of ['FO-950', 'FO-950', 'VE-500']) {
    await busca.fill(cod)
    await busca.press('Enter')
  }
  // FO-950 duas vezes = quantidade 2
  await expect(page.locator('.carrinho tbody tr')).toHaveCount(2)
  await expect(page.locator('.carrinho tbody tr').first().locator('input').first()).toHaveValue('2')
  await expect(page.locator('.linha-resumo.total')).toContainText('258,80') // 2 × 69,90 + 119,00
  await page.locator('.desc-campo input').fill('8,80')
  await expect(page.locator('.linha-resumo.total')).toContainText('250,00')
  await page.getByPlaceholder('0,00').last().fill('300')
  await expect(page.locator('.linha-resumo.troco')).toContainText('50,00')
  await page.getByRole('button', { name: /Finalizar venda/ }).click()
  await expect(page.getByRole('dialog')).toContainText(/Venda #\d+ concluída/)
  await expect(page.getByRole('dialog')).toContainText('250,00')
  const venda = (await ultimoLog(request)).find((l) => l.rpc === 'registrar_venda')
  expect(venda.args).toMatchObject({
    p_forma_pagamento: 'dinheiro',
    p_desconto: 8.8,
    p_itens: [
      { produto_id: 1, quantidade: 2, preco_unitario: 69.9 },
      { produto_id: 11, quantidade: 1, preco_unitario: 119 },
    ],
  })
})

test('Balcão não deixa vender mais do que tem em estoque', async ({ page }) => {
  await page.goto('/#/balcao')
  const busca = page.locator('.balcao-itens input[type=search]')
  await busca.fill('TC-311')
  await busca.press('Enter') // estoque 1
  await page.locator('.carrinho tbody tr input').first().fill('3')
  await expect(page.getByText('não tem estoque suficiente')).toBeVisible()
  await expect(page.getByRole('button', { name: /Finalizar venda/ })).toBeDisabled()
})

test('novo orçamento é gravado com as peças', async ({ page, request }) => {
  await page.goto('/#/cotacoes')
  await page.getByRole('button', { name: /Novo orçamento/ }).click()
  const janela = page.getByRole('dialog')
  const busca = janela.getByPlaceholder(/Código, peça ou veículo/)
  await busca.fill('PF-2210')
  await busca.press('Enter')
  await janela.getByPlaceholder('ex.: Seu Zé (oficina)').fill('Oficina Teste')
  await janela.getByRole('button', { name: 'Salvar orçamento' }).click()
  await expect.poll(async () => (await ultimoLog(request)).some((l) => l.insert === 'cotacao_itens')).toBe(true)
  const log = await ultimoLog(request)
  expect(log.find((l) => l.insert === 'cotacoes').linhas[0]).toMatchObject({
    contato_nome: 'Oficina Teste',
    total: 219,
  })
  expect(log.find((l) => l.insert === 'cotacao_itens').linhas[0]).toMatchObject({
    produto_id: 4,
    quantidade: 1,
    preco_unitario: 219,
  })
  await semTelaDeErro(page)
})

test('pedido de compra: marcador com cor embaixo do fornecedor e recebimento com imposto e NCM', async ({
  page,
  request,
}) => {
  await page.goto('/#/pedidos')
  const linha = page.locator('tr', { hasText: 'Freios & Cia Atacado' })
  await linha.getByRole('button', { name: 'Abrir' }).click()
  const janela = page.getByRole('dialog')
  await janela.getByLabel('Marcador').selectOption('urgente')
  await janela.getByLabel('Data').fill('2026-12-18')
  await janela.getByRole('button', { name: 'Salvar marcador' }).click()
  await expect
    .poll(async () => (await ultimoLog(request)).find((l) => l.update === 'pedidos_compra')?.dados)
    .toEqual({ marcador: 'urgente', marcador_data: '2026-12-18' })
  await expect(page.locator('tr', { hasText: 'Freios & Cia Atacado' }).locator('.marcador.urgente')).toHaveText(
    'Urgente · 18/12',
  )

  // receber a mercadoria com 10% de imposto e o NCM
  await janela.getByRole('button', { name: 'Receber mercadoria' }).click()
  const receber = page.getByRole('dialog').last()
  await receber.getByLabel('Imposto em %').fill('10')
  await expect(receber.locator('tbody tr').first()).toContainText('317,90') // 289,00 + 10%
  await receber.getByLabel('NCM').fill('87083090')
  await expect(receber.getByLabel('NCM')).toHaveValue('8708.30.90')
  await receber.getByRole('button', { name: 'Dar entrada no estoque' }).click()
  await expect
    .poll(async () => (await ultimoLog(request)).find((l) => l.rpc === 'receber_pedido')?.args.p_itens[0])
    .toMatchObject({ quantidade_recebida: 4, custo_unitario: 289, imposto_pct: 10, ncm: '87083090' })
})

test('pedido de compra: o texto do WhatsApp leva o código interno da peça', async ({ page }) => {
  await page.goto('/#/pedidos')
  await page
    .locator('tr', { hasText: 'Distribuidora Diesel Forte' })
    .first()
    .getByRole('button', { name: 'Abrir' })
    .click()
  const link = page.getByRole('dialog').getByRole('link', { name: 'WhatsApp (texto)' })
  const texto = decodeURIComponent((await link.getAttribute('href')).split('text=')[1])
  expect(texto).toContain('TC-311 · Tensor da correia')
})

test('pedido de compra: WhatsApp (PDF) guarda o PDF e abre a conversa do fornecedor com o link', async ({
  page,
  context,
  request,
}) => {
  await context.route(/wa\.me/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'whatsapp' }))
  await page.goto('/#/pedidos')
  await page.locator('tr', { hasText: 'Freios & Cia Atacado' }).first().getByRole('button', { name: 'Abrir' }).click()
  const [conversa] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('dialog').getByRole('button', { name: 'WhatsApp (PDF)' }).click(),
  ])
  await conversa.waitForURL(/wa\.me/)
  const url = new URL(conversa.url())
  expect(url.pathname).toBe('/5511940002000') // o WhatsApp do fornecedor do pedido
  const texto = url.searchParams.get('text')
  expect(texto).toContain('Segue o pedido de compra #2')
  expect(texto).toContain(
    'http://localhost:54321/storage/v1/object/sign/pedidos-pdf/pedido-2-freios-cia-atacado.pdf?token=',
  )
  const log = await ultimoLog(request)
  expect(log.find((l) => l.upload)?.upload).toBe('pedidos-pdf/pedido-2-freios-cia-atacado.pdf')
  expect(log.find((l) => l.link)?.expiresIn).toBe(30 * 86400)
})

test('pedido de compra: Baixar Excel e WhatsApp (Excel) com o link da planilha', async ({ page, context, request }) => {
  await context.route(/wa\.me/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'whatsapp' }))
  await page.goto('/#/pedidos')
  await page.locator('tr', { hasText: 'Freios & Cia Atacado' }).first().getByRole('button', { name: 'Abrir' }).click()
  const janela = page.getByRole('dialog')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    janela.getByRole('button', { name: 'Baixar Excel' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('pedido-2-freios-cia-atacado.xlsx')
  const [conversa] = await Promise.all([
    page.waitForEvent('popup'),
    janela.getByRole('button', { name: 'WhatsApp (Excel)' }).click(),
  ])
  await conversa.waitForURL(/wa\.me/)
  const url = new URL(conversa.url())
  expect(url.pathname).toBe('/5511940002000')
  expect(url.searchParams.get('text')).toContain('Segue o pedido de compra #2 (planilha Excel)')
  expect(url.searchParams.get('text')).toContain(
    '/storage/v1/object/sign/pedidos-pdf/pedido-2-freios-cia-atacado.xlsx?token=',
  )
  const log = await ultimoLog(request)
  expect(log.find((l) => l.upload)?.upload).toBe('pedidos-pdf/pedido-2-freios-cia-atacado.xlsx')
})

test('pedido enviado volta para rascunho', async ({ page, request }) => {
  await page.goto('/#/pedidos')
  await page.locator('tr', { hasText: 'Freios & Cia Atacado' }).first().getByRole('button', { name: 'Abrir' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Voltar para rascunho' }).click() // a confirmação é aceita no beforeEach
  await expect(page.getByText('Pedido #2: rascunho.')).toBeVisible()
  const log = await ultimoLog(request)
  expect(log.find((l) => l.update === 'pedidos_compra')?.dados).toEqual({ status: 'aberto', enviado_em: null })
})

test('pedido de compra: lançar boletos da nota e pagar um boleto', async ({ page, request }) => {
  await page.goto('/#/pedidos')
  await page.getByRole('button', { name: 'Recebidos' }).click()
  await page.locator('tr', { hasText: 'Distribuidora Diesel Forte' }).getByRole('button', { name: 'Abrir' }).click()
  const detalhe = page.getByRole('dialog')
  await detalhe.getByRole('button', { name: 'Lançar boletos' }).click()
  const form = page.getByRole('dialog').filter({ hasText: 'Boletos do pedido #1' })
  await form.getByLabel('Nº da nota').fill('46190')
  await form.getByLabel('Total da nota (R$)').fill('1093,00')
  await form.getByLabel('Quantos boletos').selectOption('2')
  await expect(form.getByLabel('Valor do boleto 2')).toHaveValue('546,50')
  await form.getByRole('button', { name: 'Salvar boletos' }).click()
  await expect(page.getByText('2 boletos lançados no pedido #1.')).toBeVisible()
  let log = await ultimoLog(request)
  const args = log.find((l) => l.rpc === 'salvar_parcelas').args
  expect(args.p_numero_nota).toBe('46190')
  expect(args.p_parcelas.map((b) => b.valor)).toEqual([546.5, 546.5])

  await expect(page.getByRole('dialog').getByText('46190/1')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Pagar pedido' })).toHaveCount(0) // com boletos, paga boleto por boleto
  await page.getByRole('dialog').locator('tr', { hasText: '46190/1' }).getByRole('button', { name: 'Pagar' }).click()
  await page
    .getByRole('dialog')
    .filter({ hasText: 'Pagar boleto 46190/1' })
    .getByRole('button', { name: 'Confirmar pagamento' })
    .click()
  await expect(page.getByText('Boleto 46190/1 pago: R$ 546,50 saiu do banco.')).toBeVisible()
  log = await ultimoLog(request)
  expect(log.find((l) => l.rpc === 'pagar_parcela').args).toMatchObject({ p_valor: 546.5, p_conta_bancaria_id: 1 })
})

test('financeiro: calendário de contas da semana que vem, a pagar e a receber, com PDF', async ({ page }) => {
  await page.goto('/#/financeiro')
  await page.getByRole('button', { name: 'Calendário de contas' }).click()
  const cal = page.getByRole('dialog').filter({ hasText: 'Calendário de contas' })
  await expect(cal.getByRole('button', { name: 'Semana que vem' })).toHaveClass(/ativa/)
  await expect(cal.locator('tr', { hasText: '46190/1' })).toContainText('Freios & Cia Atacado')
  await expect(cal.locator('tr.dia-total').first()).toContainText('acumulado')
  await cal.getByRole('button', { name: /Contas a receber/ }).click()
  await expect(cal.locator('.calendario-tabela, .dica').first()).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    cal.getByRole('button', { name: 'PDF contas a pagar' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^calendario-a-pagar-\d{4}-\d{2}-\d{2}-a-\d{4}-\d{2}-\d{2}\.pdf$/)
  const [download2] = await Promise.all([
    page.waitForEvent('download'),
    cal.getByRole('button', { name: 'PDF os dois' }).click(),
  ])
  expect(download2.suggestedFilename()).toMatch(/^calendario-contas-/)
})

test('financeiro: despesa "Paguei hoje" sai do banco padrão e "Pagar…" com data e juros', async ({ page, request }) => {
  await page.goto('/#/financeiro')
  const hoje = await page.evaluate(() => {
    const agora = new Date()
    agora.setMinutes(agora.getMinutes() - agora.getTimezoneOffset())
    return agora.toISOString().slice(0, 10)
  })
  await page.locator('tr', { hasText: 'Conta de água' }).getByRole('button', { name: 'Paguei hoje' }).click()
  await expect(page.getByText('Conta de água: paga hoje · saiu do Bradesco.')).toBeVisible()
  let log = await ultimoLog(request)
  expect(log.find((l) => l.rpc === 'pagar_despesa').args).toEqual({
    p_despesa_id: expect.any(Number),
    p_conta_bancaria_id: 1,
    p_data: hoje,
    p_juros: 0,
  })
  await expect(page.locator('tr', { hasText: 'Conta de água' })).toContainText('Bradesco')

  await page.locator('tr', { hasText: 'Internet da loja' }).getByRole('button', { name: 'Pagar…' }).click()
  const janela = page.getByRole('dialog').filter({ hasText: 'Pagar despesa' })
  await janela.getByLabel('Data do pagamento').fill('2027-01-10')
  await expect(janela).toContainText('dias de atraso')
  await janela.getByLabel('Juros / multa (R$)').fill('5,50')
  await expect(janela).toContainText('R$ 135,40')
  await janela.getByRole('button', { name: 'Confirmar pagamento' }).click()
  log = await ultimoLog(request)
  expect(log.filter((l) => l.rpc === 'pagar_despesa').pop().args).toMatchObject({
    p_conta_bancaria_id: 1,
    p_data: '2027-01-10',
    p_juros: 5.5,
  })
  await expect(page.locator('tr', { hasText: 'Internet da loja' })).toContainText('juros R$ 5,50')
})

test('fornecedor: o CNPJ preenche o cadastro completo (Receita + CEP)', async ({ page, request }) => {
  await page.route(/brasilapi\.com\.br\/api\/cnpj/, (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        cnpj: '11222333000181',
        razao_social: 'AUTO PECAS EXEMPLO LTDA',
        nome_fantasia: 'PECAS EXEMPLO',
        ddd_telefone_1: '1130001234',
        email: 'COMPRAS@EXEMPLO.COM',
        descricao_tipo_de_logradouro: 'RUA',
        logradouro: 'DAS FLORES',
        numero: '45',
        complemento: '',
        bairro: 'CENTRO',
        municipio: 'CAMPINAS',
        uf: 'SP',
        cep: '13010000',
        descricao_situacao_cadastral: 'ATIVA',
      }),
    }),
  )
  await page.route(/viacep\.com\.br/, (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        logradouro: 'Rua das Flores',
        bairro: 'Centro',
        localidade: 'Campinas',
        uf: 'SP',
        ibge: '3509502',
      }),
    }),
  )
  await page.goto('/#/fornecedores')
  await page.getByRole('button', { name: /Novo fornecedor/ }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('CNPJ').fill('11222333000181')
  await expect(form.getByLabel('CNPJ')).toHaveValue('11.222.333/0001-81')
  await expect(form.getByLabel('Razão social')).toHaveValue('AUTO PECAS EXEMPLO LTDA')
  await expect(form.getByLabel('Nome (como você chama) *')).toHaveValue('PECAS EXEMPLO')
  await expect(form.getByLabel('Telefone')).toHaveValue('(11) 3000-1234')
  await expect(form.getByLabel('Rua')).toHaveValue('Rua das Flores')
  await expect(form.getByLabel('Cidade')).toHaveValue('Campinas')
  await form.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Fornecedor cadastrado.')).toBeVisible()
  const log = await ultimoLog(request)
  expect(log.find((l) => l.insert === 'fornecedores').linhas[0]).toMatchObject({
    razao_social: 'AUTO PECAS EXEMPLO LTDA',
    cep: '13010000',
    numero: '45',
    uf: 'SP',
    email: 'compras@exemplo.com',
    codigo_municipio: '3509502',
  })
})

test('pedido de compra: dados fiscais (NCM, CST, CFOP, ICMS, IPI) e preço vão gravados no item', async ({
  page,
  request,
}) => {
  await page.goto('/#/pedidos')
  await page.getByRole('button', { name: '+ Novo pedido' }).click()
  const janela = page.getByRole('dialog')
  await janela.getByLabel('Fornecedor *').selectOption({ label: 'Distribuidora Diesel Forte' })
  await janela.getByPlaceholder('Adicionar peça ao pedido…').fill('FO-950')
  await janela.getByPlaceholder('Adicionar peça ao pedido…').press('Enter')
  await janela.getByRole('button', { name: 'Dados fiscais' }).click()
  await janela.getByLabel('NCM').fill('84212300')
  await expect(janela.getByLabel('NCM')).toHaveValue('8421.23.00')
  await janela.getByLabel('CST').fill('060')
  await janela.getByLabel('CFOP').fill('6102')
  await expect(janela.getByLabel('CFOP')).toHaveValue('6.102')
  await janela.getByLabel('ICMS %').fill('12')
  await janela.getByLabel('IPI %').fill('3,25')
  await janela.getByRole('button', { name: 'Salvar pedido' }).click()
  await expect
    .poll(async () => (await ultimoLog(request)).find((l) => l.insert === 'pedido_itens')?.linhas?.[0])
    .toMatchObject({ ncm: '84212300', cst: '060', cfop: '6102', icms_pct: 12, ipi_pct: 3.25 })
})

test('garantia: vem com o que o fornecedor exige, faz a conta da nota e registra com baixa no estoque', async ({
  page,
  request,
}) => {
  await page.goto('/#/garantias')
  await expect(page.getByText('Freios & Cia Atacado')).toBeVisible()
  await page.getByRole('button', { name: '+ Nova garantia' }).click()
  const janela = page.getByRole('dialog')
  await janela.getByLabel('Fornecedor *').selectOption({ label: 'Distribuidora Diesel Forte' })
  // a Diesel Forte exige ICMS destacado (cadastro do fornecedor)
  await expect(janela.getByLabel('Destacar ICMS')).toHaveValue('sim')
  await expect(janela.getByLabel('CFOP')).toHaveValue('5.949')
  await janela.getByPlaceholder('Adicionar peça à garantia…').fill('FO-950')
  await janela.getByPlaceholder('Adicionar peça à garantia…').press('Enter')
  await janela.getByLabel('Valor unitário').fill('100')
  await janela.getByLabel('ICMS %').fill('18')
  await janela.getByLabel('Defeito').fill('Vazando')
  await janela.getByLabel('Frete (R$)').fill('20')
  await expect(janela.locator('.quadro-nota .total b')).toHaveText(/R\$\s120,00/)
  await expect(janela.locator('.quadro-nota div', { hasText: 'Valor ICMS' }).locator('b')).toHaveText(/R\$\s18,00/)
  await janela.getByLabel(/Dar baixa no estoque/).check()
  await janela.getByRole('button', { name: 'Registrar garantia' }).click()
  await expect
    .poll(async () => (await ultimoLog(request)).find((l) => l.rpc === 'registrar_garantia')?.args)
    .toMatchObject({
      p_baixar_estoque: true,
      p_garantia: { cfop: '5949', destacar_icms: true, incluir_despesas: false, frete: 20 },
      p_itens: [{ quantidade: 1, valor_unitario: 100, icms_pct: 18, defeito: 'Vazando' }],
    })
})

test('dados fiscais da loja: o CNPJ preenche, o CEP traz o código do município e grava', async ({ page, request }) => {
  await page.route(/brasilapi\.com\.br\/api\/cnpj/, (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        razao_social: 'YOKOHAMA PECAS EXEMPLO LTDA',
        nome_fantasia: 'YOKOHAMA PECAS',
        logradouro: 'DA SE',
        numero: '100',
        bairro: 'SE',
        municipio: 'SAO PAULO',
        uf: 'SP',
        cep: '01001000',
        descricao_situacao_cadastral: 'ATIVA',
      }),
    }),
  )
  await page.route(/viacep\.com\.br/, (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        logradouro: 'Praça da Sé',
        bairro: 'Sé',
        localidade: 'São Paulo',
        uf: 'SP',
        ibge: '3550308',
      }),
    }),
  )
  await page.goto('/#/fiscal')
  await expect(page.locator('main h1')).toHaveText('Dados fiscais da loja')
  await page.getByLabel('CNPJ').fill('11222333000181')
  await expect(page.getByLabel('Razão social')).toHaveValue('YOKOHAMA PECAS EXEMPLO LTDA')
  await expect(page.getByText('3550308')).toBeVisible()
  await page.getByLabel('Inscrição estadual (IE)').fill('123456789012')
  await page.getByLabel('Próximo nº da NFC-e').fill('15001')
  await page.getByRole('button', { name: 'Salvar dados fiscais' }).click()
  await expect(page.getByText('Dados fiscais da loja salvos.')).toBeVisible()
  const log = await ultimoLog(request)
  expect(log.find((l) => l.update === 'empresa_fiscal').dados).toMatchObject({
    cnpj: '11222333000181',
    ie: '123456789012',
    codigo_municipio: '3550308',
    municipio: 'São Paulo',
    proximo_numero_nfce: 15001,
    ambiente: 'homologacao',
  })
})

test('dados fiscais: planilha do fiscal das peças atualiza pelo código', async ({ page, request }) => {
  await page.goto('/#/fiscal')
  await expect(page.getByText(/sem NCM/)).toBeVisible()
  const csv = 'codigo;ncm;cest;csosn;cfop;origem\nTC-311;8421.23.00;;102;;0\nNAO-EXISTE;84099190;;;;\nRUIM;123;;;;\n'
  await page
    .getByText('Enviar planilha preenchida')
    .locator('input')
    .setInputFiles({
      name: 'fiscal.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    })
  await expect(page.getByText('NCM precisa de 8 números')).toBeVisible()
  await page.getByRole('button', { name: 'Atualizar 2 peças' }).click()
  await expect(page.getByText(/Não achei 1 código: NAO-EXISTE/)).toBeVisible()
  const log = await ultimoLog(request)
  expect(log.find((l) => l.rpc === 'atualizar_fiscal_pecas').args.p_itens[0]).toMatchObject({
    codigo: 'TC-311',
    ncm: '84212300',
    csosn: '102',
  })
})

test('venda: a nota fiscal mostra a nota e o que falta para emitir', async ({ page }) => {
  await page.goto('/#/balcao')
  await page.getByRole('button', { name: 'Vendas realizadas' }).click()
  await page.locator('table').getByRole('button', { name: 'Abrir', exact: true }).first().click()
  await page.getByRole('button', { name: 'Nota fiscal', exact: true }).click()
  const nota = page.getByRole('dialog')
  await expect(nota.getByText('Falta resolver para emitir')).toBeVisible()
  await expect(nota.getByText(/Loja: CNPJ vazio ou inválido/)).toBeVisible()
  await expect(nota.getByText(/HOMOLOGAÇÃO/)).toBeVisible()
  await expect(nota.getByRole('button', { name: /Emitir/ })).toBeDisabled()
  await nota.getByRole('combobox').selectOption('55')
  await expect(nota.getByRole('button', { name: 'Emitir NF-e' })).toBeVisible()
  await nota.getByText('Fechar', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Nota fiscal', exact: true })).toBeVisible()
})

test('peças: clicar na linha abre a peça (e o admin edita dali); os botões da linha continuam', async ({ page }) => {
  await page.goto('/#/pecas')
  await page.locator('tr', { hasText: 'TC-311' }).getByText('Tensor da correia').click()
  const janela = page.getByRole('dialog')
  await expect(janela).toContainText('Histórico · TC-311')
  await janela.getByRole('button', { name: 'Editar peça' }).click()
  await expect(page.getByRole('dialog')).toContainText('Editar TC-311')
  await page.keyboard.press('Escape')
  // botão de dentro da linha faz a ação dele, não abre a peça
  await page.locator('tr', { hasText: 'TC-311' }).getByRole('button', { name: 'Editar' }).click()
  await expect(page.getByRole('dialog')).toContainText('Editar TC-311')
  await page.keyboard.press('Escape')
  // pelo teclado: foco na linha + Enter
  await page.locator('tr', { hasText: 'FO-950' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Histórico · FO-950')
  await page.keyboard.press('Escape')
  for (const nome of ['Etiquetas', 'Exportar CSV', 'Importar', '+ Nova peça'])
    await expect(page.getByRole('button', { name: nome, exact: true })).toBeVisible()
})
