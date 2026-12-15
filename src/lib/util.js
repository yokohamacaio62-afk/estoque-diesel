/*
 * util.js
 * =======
 * Funções pequenas usadas em várias telas (formatação, busca, CSV, impressão, datas, placas).
 *
 * ÍNDICE
 * - moeda / qtd / quando ............ formatam R$, quantidades e data/hora no padrão brasileiro
 * - lerNumero ....................... lê "1.234,56", "1234,56" ou "1234.56" como número
 * - normalizar / soAlfanum / combinaBusca ... a BUSCA de peças (ignora acentos, pontos e traços)
 * - estoqueBaixo .................... regra do alerta: estoque <= mínimo (e mínimo > 0)
 * - NOME_TIPO / plural / FORMAS_PAGAMENTO ... textos (mude aqui o nome das formas de pagamento)
 * - gerarCSV / baixarArquivo / lerCSV ....... exportar e importar planilhas (padrão Excel BR: ";")
 * - escHTML / imprimirHTML .......... abre uma janela de impressão (recibo, orçamento, etiquetas)
 * - hojeISO / diasAtrasISO / periodoISO ..... datas no fuso do computador
 * - limparPlaca / placaValida / formatarPlaca ... placas antigas (ABC1234) e Mercosul (ABC1D23)
 * - pct / diaMes / textoOuNulo / linkWhatsApp ... porcentagem, data curta, campo vazio vira nulo, link do WhatsApp
 */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export const moeda = (v) => brl.format(Number(v || 0))
export const qtd = (v) => num.format(Number(v || 0))
export const quando = (v) => (v ? dataHora.format(new Date(v)) : '')

// Aceita "1.234,56", "1234,56" ou "1234.56"
export function lerNumero(v) {
  if (v === null || v === undefined) return 0
  let s = String(v).trim().replace(/[R$\s]/g, '')
  if (!s) return 0
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}

// Remove acentos e deixa minúsculo, para a busca achar "oleo" em "Óleo".
export const normalizar = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

// Para códigos: ignora pontos, traços e espaços ("A 651 180 01 09" = "A6511800109").
export const soAlfanum = (s) => normalizar(s).replace(/[^a-z0-9]/g, '')

export function combinaBusca(produto, termo) {
  if (!termo) return true
  const t = normalizar(termo).trim()
  const tc = soAlfanum(termo)
  const texto = normalizar(
    [produto.codigo, produto.codigo_original, produto.codigo_fabricante, produto.descricao,
     produto.marca, produto.categoria, produto.aplicacao, produto.localizacao].join(' ')
  )
  const palavras = t.split(/\s+/).filter(Boolean)
  if (palavras.every((p) => texto.includes(p))) return true
  if (tc.length >= 3) {
    return [produto.codigo, produto.codigo_original, produto.codigo_fabricante, produto.ncm]
      .some((c) => soAlfanum(c).includes(tc))
  }
  return false
}

export const NOME_TIPO = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste' }
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

export const estoqueBaixo = (p) => Number(p.estoque) <= Number(p.estoque_minimo) && Number(p.estoque_minimo) > 0

// ---------- CSV (padrão Excel Brasil: separador ";" e BOM) ----------
export function gerarCSV(linhas, colunas) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const cab = colunas.map((c) => esc(c.titulo)).join(';')
  const corpo = linhas.map((l) => colunas.map((c) => esc(c.valor(l))).join(';')).join('\r\n')
  return '\uFEFF' + cab + '\r\n' + corpo
}

export function baixarArquivo(conteudo, nome, tipo = 'text/csv;charset=utf-8') {
  const blob = new Blob([conteudo], { type: tipo })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function lerCSV(texto) {
  texto = texto.replace(/^\uFEFF/, '')
  const primeira = texto.split(/\r?\n/)[0] || ''
  const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ','
  const linhas = []
  let campo = ''
  let linha = []
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++ }
      else if (c === '"') aspas = false
      else campo += c
    } else if (c === '"') aspas = true
    else if (c === sep) { linha.push(campo); campo = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      linha.push(campo); campo = ''
      if (linha.some((x) => x.trim() !== '')) linhas.push(linha)
      linha = []
    } else campo += c
  }
  linha.push(campo)
  if (linha.some((x) => x.trim() !== '')) linhas.push(linha)
  return linhas
}

export const FORMAS_PAGAMENTO = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
  boleto: 'Boleto',
  prazo: 'A prazo',
}

// "Pix · Bradesco": forma de pagamento + banco que recebeu (quando houver)
export const nomePagamento = (v) =>
  (FORMAS_PAGAMENTO[v?.forma_pagamento] || v?.forma_pagamento || '') + (v?.banco?.nome ? ' · ' + v.banco.nome : '')

export const escHTML = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// Abre uma janela só com o conteúdo e manda imprimir (recibo, etiquetas, pedido).
export function imprimirHTML(corpo, { titulo = 'Imprimir', css = '' } = {}) {
  const w = window.open('', '_blank', 'width=900,height=700')
  if (!w) { alert('O navegador bloqueou a janela de impressão. Permita pop-ups para este site.'); return }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escHTML(titulo)}</title>
<style>
*{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#000;margin:16px}
table{border-collapse:collapse;width:100%} th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #ccc;font-size:13px}
.num{text-align:right} h1,h2,h3{margin:0 0 6px} .muted{color:#555}
@media print{body{margin:0} .nao-imprimir{display:none}}
${css}
</style></head><body>
<div class="nao-imprimir" style="margin-bottom:12px"><button onclick="window.print()" style="padding:8px 16px;font-size:15px">Imprimir</button></div>
${corpo}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`)
  w.document.close()
}

export const hojeISO = () => {
  const x = new Date(); x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 10)
}
export const diasAtrasISO = (n) => {
  const x = new Date(Date.now() - n * 864e5); x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 10)
}
// [início, fim) do período em ISO, a partir de datas "AAAA-MM-DD" locais
export const periodoISO = (de, ate) => {
  const ini = new Date(de + 'T00:00:00')
  const fim = new Date(ate + 'T00:00:00'); fim.setDate(fim.getDate() + 1)
  return [ini.toISOString(), fim.toISOString()]
}

// Placas: antiga (ABC1234) ou Mercosul (ABC1D23)
export const limparPlaca = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
export const placaValida = (p) => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(limparPlaca(p))
export const formatarPlaca = (p) => {
  const x = limparPlaca(p)
  return /^[A-Z]{3}[0-9]{4}$/.test(x) ? `${x.slice(0, 3)}-${x.slice(3)}` : x
}

// CEP: guarda só os 8 números e mostra como 00000-000
export const limparCEP = (c) => String(c || '').replace(/\D/g, '').slice(0, 8)
export const formatarCEP = (c) => {
  const x = limparCEP(c)
  return x.length > 5 ? `${x.slice(0, 5)}-${x.slice(5)}` : x
}

// Busca rua, bairro, cidade e estado pelo CEP (ViaCEP, serviço gratuito e sem chave).
// Devolve null se o CEP não existir ou se não houver internet.
export async function buscarCEP(cep) {
  const x = limparCEP(cep)
  if (x.length !== 8) return null
  try {
    const r = await fetch(`https://viacep.com.br/ws/${x}/json/`)
    if (!r.ok) return null
    const d = await r.json()
    if (d.erro) return null
    return { logradouro: d.logradouro || '', bairro: d.bairro || '', cidade: d.localidade || '', uf: d.uf || '' }
  } catch {
    return null
  }
}

// ---- CNPJ: limpar, formatar (00.000.000/0000-00), conferir os dígitos e buscar o cadastro na Receita
export const limparCNPJ = (c) => String(c || '').replace(/\D/g, '').slice(0, 14)
export const formatarCNPJ = (c) => {
  const x = limparCNPJ(c)
  if (x.length <= 2) return x
  if (x.length <= 5) return `${x.slice(0, 2)}.${x.slice(2)}`
  if (x.length <= 8) return `${x.slice(0, 2)}.${x.slice(2, 5)}.${x.slice(5)}`
  if (x.length <= 12) return `${x.slice(0, 2)}.${x.slice(2, 5)}.${x.slice(5, 8)}/${x.slice(8)}`
  return `${x.slice(0, 2)}.${x.slice(2, 5)}.${x.slice(5, 8)}/${x.slice(8, 12)}-${x.slice(12)}`
}
export function cnpjValido(c) {
  const x = limparCNPJ(c)
  if (x.length !== 14 || /^(\d)\1+$/.test(x)) return false
  const dv = (n) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const r = pesos.reduce((s, p, i) => s + Number(x[i]) * p, 0) % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(x[12]) && dv(13) === Number(x[13])
}
// "0113000-0000" / "1130000000" → "(11) 3000-0000"
const formatarFone = (t) => {
  const x = String(t || '').replace(/\D/g, '')
  if (x.length < 10) return x
  return `(${x.slice(0, 2)}) ${x.slice(2, x.length - 4)}-${x.slice(-4)}`
}
// "SAO PAULO" → "Sao Paulo" (quando não dá para pegar o nome certo pelo CEP)
const capitalizar = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/\b(Da|De|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase())

// Busca o cadastro da empresa pelo CNPJ (BrasilAPI: dados públicos da Receita Federal, grátis e sem chave).
// Rua, bairro e cidade vêm do CEP (ViaCEP), que tem acentos; se o CEP falhar, usa o da Receita.
// Devolve null se o CNPJ não existir; lança erro se o serviço não responder.
export async function buscarCNPJ(cnpj) {
  const x = limparCNPJ(cnpj)
  if (!cnpjValido(x)) return null
  const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${x}`)
  if (r.status === 404 || r.status === 400) return null
  if (!r.ok) throw new Error('O serviço de consulta de CNPJ não respondeu. Tente de novo em instantes.')
  const d = await r.json()
  const cep = limparCEP(d.cep)
  const viaCep = cep.length === 8 ? await buscarCEP(cep) : null
  const tipoRua = d.descricao_tipo_de_logradouro && !String(d.logradouro || '').toUpperCase().startsWith(String(d.descricao_tipo_de_logradouro).toUpperCase())
    ? d.descricao_tipo_de_logradouro + ' ' : ''
  return {
    razao_social: d.razao_social || '',
    nome_fantasia: d.nome_fantasia || '',
    telefone: formatarFone(d.ddd_telefone_1),
    email: String(d.email || '').toLowerCase(),
    cep: cep ? formatarCEP(cep) : '',
    logradouro: viaCep?.logradouro || capitalizar(tipoRua + (d.logradouro || '')),
    numero: d.numero || '',
    complemento: capitalizar(d.complemento || ''),
    bairro: viaCep?.bairro || capitalizar(d.bairro || ''),
    cidade: viaCep?.cidade || capitalizar(d.municipio || ''),
    uf: viaCep?.uf || d.uf || '',
    situacao: d.descricao_situacao_cadastral || '',
  }
}

// Endereço do cliente em uma linha: "Rua X, 123 — Sala 2 — Bairro, Cidade - UF, CEP 00000-000"
export function enderecoCliente(c) {
  if (!c) return ''
  const rua = [c.logradouro, c.numero].filter(Boolean).join(', ')
  const cidadeUF = [c.cidade, c.uf].filter(Boolean).join(' - ')
  const partes = [rua, c.complemento, [c.bairro, cidadeUF].filter(Boolean).join(', ')].filter(Boolean)
  const cep = c.cep ? `CEP ${formatarCEP(c.cep)}` : ''
  return [partes.join(' — '), cep].filter(Boolean).join(', ')
}

// Chassi em maiúsculas e sem espaços
export const limparChassi = (s) => String(s || '').toUpperCase().replace(/\s/g, '').slice(0, 17)

// NCM (classificação fiscal): guarda os 8 números e mostra como 0000.00.00
export const limparNCM = (n) => String(n || '').replace(/\D/g, '').slice(0, 8)
export const formatarNCM = (n) => {
  const x = limparNCM(n)
  if (x.length <= 4) return x
  if (x.length <= 6) return `${x.slice(0, 4)}.${x.slice(4)}`
  return `${x.slice(0, 4)}.${x.slice(4, 6)}.${x.slice(6)}`
}

// Datas simples (AAAA-MM-DD): soma dias e mostra como DD/MM/AAAA
export const somarDias = (iso, dias) => {
  const [a, m, d] = String(iso).split('-').map(Number)
  const x = new Date(Date.UTC(a, m - 1, d + Number(dias || 0)))
  return x.toISOString().slice(0, 10)
}
export const dataCurta = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '')
export const diasEntre = (deISO, ateISO) =>
  Math.round((Date.parse(ateISO + 'T00:00:00Z') - Date.parse(deISO + 'T00:00:00Z')) / 86400000)

// 0,253 → "25,3%". Valor inválido (divisão por zero) mostra `vazio`. No PDF use pct(v, '-'): a fonte do PDF não tem "—".
export const pct = (v, vazio = '—') => (Number.isFinite(v) ? (v * 100).toFixed(1).replace('.', ',') + '%' : vazio)
// "2026-12-15" → "15/12"
export const diaMes = (iso) => (iso ? String(iso).slice(5, 10).split('-').reverse().join('/') : '')
// Campo de formulário: texto vazio (ou só espaços) vira null, para gravar "sem valor" no banco
export const textoOuNulo = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim())
// Link do WhatsApp com o número (DDD + número; põe o 55 do Brasil se faltar) e a mensagem pronta
export const linkWhatsApp = (numero, texto = '') => {
  let n = String(numero || '').replace(/\D/g, '')
  if (!n) return null
  if (n.length <= 11) n = '55' + n
  return `https://wa.me/${n}${texto ? '?text=' + encodeURIComponent(texto) : ''}`
}
