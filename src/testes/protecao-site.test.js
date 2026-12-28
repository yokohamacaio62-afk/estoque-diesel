// Testes da PROTEÇÃO DO SITE (public/_headers e index.html): se alguém apagar ou afrouxar sem querer, o teste avisa.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// (os testes rodam a partir da pasta do projeto)
const raiz = (arquivo) => resolve(process.cwd(), arquivo)

const cabecalhos = readFileSync(raiz('public/_headers'), 'utf8')
const csp = cabecalhos.match(/^\s+Content-Security-Policy:\s*(.+)$/m)?.[1] || ''

describe('proteção do site', () => {
  it('nenhum outro site pode abrir o sistema dentro dele (clickjacking)', () => {
    expect(csp).toContain("frame-ancestors 'none'")
    expect(cabecalhos).toMatch(/X-Frame-Options:\s*DENY/)
  })
  it('só roda código do próprio site (nada de código solto nem eval)', () => {
    expect(csp).toMatch(/script-src 'self'(;|$)/)
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain("object-src 'none'")
  })
  it('o index.html não tem código solto (senão a proteção bloquearia o tema)', () => {
    const html = readFileSync(raiz('index.html'), 'utf8')
    expect(html).not.toMatch(/<script>(?!\s*<\/script>)/)
    expect(html).not.toMatch(/\son[a-z]+=/i)
  })
})
