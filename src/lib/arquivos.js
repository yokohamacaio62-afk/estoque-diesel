/*
 * arquivos.js
 * ===========
 * PLANILHAS e IMPRESSÃO.
 * - gerarCSV / lerCSV: planilha no padrão do Excel no Brasil (separador ";" e acentos corretos)
 * - baixarArquivo: faz o navegador baixar um texto ou arquivo gerado aqui
 * - escHTML / imprimirHTML: abre uma janela só com o conteúdo e manda imprimir (recibo, etiquetas, pedido)
 * - paraNomeDeArquivo / nomeArquivoPedido: nomes de arquivo sem acento nem símbolo
 * - baixarArquivoPronto: baixa um arquivo já gerado (PDF do pedido, da garantia)
 */

/** Texto para usar em nome de arquivo: "Freios & Cia Atacado" → "freios-cia-atacado" (até 40 letras). */
export const paraNomeDeArquivo = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 40)

/** Baixa um arquivo já pronto (File), ex.: o PDF do pedido ou da garantia. */
export function baixarArquivoPronto(arquivo) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(arquivo)
  link.download = arquivo.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

/** Nome do arquivo do pedido de compra: pedido-12-freios-cia-atacado.pdf (ou .xlsx). */
export const nomeArquivoPedido = (pedido, extensao) =>
  `pedido-${pedido.id}${pedido.fornecedores?.nome ? '-' + paraNomeDeArquivo(pedido.fornecedores.nome) : ''}.${extensao}`

/**
 * Monta o texto de um CSV.
 * linhas  = os registros (ex.: as peças)
 * colunas = [{ titulo: 'Código', valor: (peca) => peca.codigo }, ...]
 * O "\uFEFF" no começo faz o Excel abrir com os acentos certos.
 */
export function gerarCSV(linhas, colunas) {
  const protegerCelula = (valor) => {
    let texto = valor === null || valor === undefined ? '' : String(valor)
    // Texto que começa com = + @ (ou - seguido de letra) o Excel trata como FÓRMULA: alguém poderia cadastrar
    // um cliente "=HYPERLINK(...)" e criar um link de golpe na planilha. O apóstrofo na frente faz virar texto.
    // (número negativo, como -12,50, continua número)
    if (/^[=+@\t\r]/.test(texto) || /^-(?![\d,.])/.test(texto)) texto = "'" + texto
    return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
  }
  const cabecalho = colunas.map((coluna) => protegerCelula(coluna.titulo)).join(';')
  const corpo = linhas
    .map((linha) => colunas.map((coluna) => protegerCelula(coluna.valor(linha))).join(';'))
    .join('\r\n')
  return '\uFEFF' + cabecalho + '\r\n' + corpo
}

/** Faz o navegador baixar `conteudo` com o nome `nomeArquivo` (padrão: CSV). */
export function baixarArquivo(conteudo, nomeArquivo, tipo = 'text/csv;charset=utf-8') {
  const arquivo = new Blob([conteudo], { type: tipo })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(arquivo)
  link.download = nomeArquivo
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

/**
 * Lê um CSV (do Excel ou do Google Planilhas) e devolve as linhas como listas de textos.
 * Descobre sozinho se o separador é ";" ou "," e entende campos entre aspas (com ; ou quebra de linha dentro).
 * Linhas totalmente vazias são ignoradas.
 */
export function lerCSV(texto) {
  texto = texto.replace(/^\uFEFF/, '')
  const primeiraLinha = texto.split(/\r?\n/)[0] || ''
  const pontoEVirgulas = (primeiraLinha.match(/;/g) || []).length
  const virgulas = (primeiraLinha.match(/,/g) || []).length
  const separador = pontoEVirgulas >= virgulas ? ';' : ','

  // tira o apóstrofo que o gerarCSV pôs na frente de "=…", "+…", "@…" (a planilha exportada volta igual)
  const semApostrofo = (celula) => (/^'[=+@\-\t\r]/.test(celula) ? celula.slice(1) : celula)
  const linhas = []
  let campo = ''
  let linha = []
  let dentroDeAspas = false
  const fecharLinha = () => {
    linha.push(semApostrofo(campo))
    campo = ''
    if (linha.some((celula) => celula.trim() !== '')) linhas.push(linha)
    linha = []
  }

  for (let posicao = 0; posicao < texto.length; posicao++) {
    const caractere = texto[posicao]
    if (dentroDeAspas) {
      if (caractere === '"' && texto[posicao + 1] === '"') {
        campo += '"' // aspas dobradas = uma aspa dentro do texto
        posicao++
      } else if (caractere === '"') {
        dentroDeAspas = false
      } else {
        campo += caractere
      }
    } else if (caractere === '"') {
      dentroDeAspas = true
    } else if (caractere === separador) {
      linha.push(semApostrofo(campo))
      campo = ''
    } else if (caractere === '\n' || caractere === '\r') {
      if (caractere === '\r' && texto[posicao + 1] === '\n') posicao++
      fecharLinha()
    } else {
      campo += caractere
    }
  }
  fecharLinha()
  return linhas
}

/** Protege um texto para colocar dentro de HTML (evita que "<" ou aspas quebrem a página). */
export const escHTML = (texto) =>
  String(texto ?? '').replace(
    /[&<>"']/g,
    (caractere) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caractere],
  )

/** Abre uma janela só com o conteúdo (HTML) e manda imprimir: recibo, etiquetas, pedido. */
export function imprimirHTML(corpo, { titulo = 'Imprimir', css = '' } = {}) {
  const janela = window.open('', '_blank', 'width=900,height=700')
  if (!janela) {
    alert('O navegador bloqueou a janela de impressão. Permita pop-ups para este site.')
    return
  }
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escHTML(titulo)}</title>
<style>
*{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#000;margin:16px}
table{border-collapse:collapse;width:100%} th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #ccc;font-size:13px}
.num{text-align:right} h1,h2,h3{margin:0 0 6px} .muted{color:#555}
@media print{body{margin:0} .nao-imprimir{display:none}}
${css}
</style></head><body>
<div class="nao-imprimir" style="margin-bottom:12px"><button type="button" style="padding:8px 16px;font-size:15px">Imprimir</button></div>
${corpo}
</body></html>`)
  janela.document.close()
  // o botão e a impressão automática são ligados daqui (a proteção do site proíbe código dentro da janela)
  janela.document.querySelector('.nao-imprimir button')?.addEventListener('click', () => janela.print())
  janela.focus()
  setTimeout(() => janela.print(), 300)
}
