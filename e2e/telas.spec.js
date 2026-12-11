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
    refresh_token: 'r', expires_in: 3 * 86400, expires_at: exp, token_type: 'bearer',
    user: { id: ADMIN, email: 'caio@exemplo.com', aud: 'authenticated', role: 'authenticated' },
  }
}

const MENU = ['Painel', 'Balcão', 'Orçamentos', 'Peças', 'Clientes', 'Contas a receber', 'Movimentações',
  'Financeiro', 'Bancos', 'Pedidos de compra', 'Fornecedores', 'Relatórios', 'Equipe', 'Alterações', 'Backup']

let errosJS
test.beforeEach(async ({ page, request }) => {
  await request.post(SUPABASE_FALSO + '/test/reset')
  // fontes do Google: respondidas na hora (o teste não depende da internet)
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.addInitScript((s) => {
    if (!localStorage.getItem('sb-localhost-auth-token')) localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s))
  }, sessao())
  errosJS = []
  page.on('pageerror', (e) => errosJS.push(e.message))
  page.on('dialog', (d) => d.accept())
})
test.afterEach(() => { expect(errosJS, 'erros de JavaScript na página').toEqual([]) })

const semTelaDeErro = (page) => expect(page.getByText('Algo deu errado nesta tela')).toHaveCount(0)
const ultimoLog = async (request) => (await (await request.get(SUPABASE_FALSO + '/test/log')).json())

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
  for (const cod of ['FO-950', 'FO-950', 'VE-500']) { await busca.fill(cod); await busca.press('Enter') }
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
    p_forma_pagamento: 'dinheiro', p_desconto: 8.8,
    p_itens: [{ produto_id: 1, quantidade: 2, preco_unitario: 69.9 }, { produto_id: 11, quantidade: 1, preco_unitario: 119 }],
  })
})

test('Balcão não deixa vender mais do que tem em estoque', async ({ page }) => {
  await page.goto('/#/balcao')
  const busca = page.locator('.balcao-itens input[type=search]')
  await busca.fill('TC-311'); await busca.press('Enter') // estoque 1
  await page.locator('.carrinho tbody tr input').first().fill('3')
  await expect(page.getByText('não tem estoque suficiente')).toBeVisible()
  await expect(page.getByRole('button', { name: /Finalizar venda/ })).toBeDisabled()
})

test('novo orçamento é gravado com as peças', async ({ page, request }) => {
  await page.goto('/#/cotacoes')
  await page.getByRole('button', { name: /Novo orçamento/ }).click()
  const janela = page.getByRole('dialog')
  const busca = janela.getByPlaceholder(/Digite código/)
  await busca.fill('PF-2210'); await busca.press('Enter')
  await janela.getByPlaceholder('ex.: Seu Zé (oficina)').fill('Oficina Teste')
  await janela.getByRole('button', { name: 'Salvar orçamento' }).click()
  await expect.poll(async () => (await ultimoLog(request)).some((l) => l.insert === 'cotacao_itens')).toBe(true)
  const log = await ultimoLog(request)
  expect(log.find((l) => l.insert === 'cotacoes').linhas[0]).toMatchObject({ contato_nome: 'Oficina Teste', total: 219 })
  expect(log.find((l) => l.insert === 'cotacao_itens').linhas[0]).toMatchObject({ produto_id: 4, quantidade: 1, preco_unitario: 219 })
  await semTelaDeErro(page)
})
