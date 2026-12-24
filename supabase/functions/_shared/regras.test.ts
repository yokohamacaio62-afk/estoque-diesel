// Testes das regras das funções do servidor (rodam no npm test).
import { it, expect } from 'vitest'
import { origemPermitida, problemaNaSenha } from './regras.ts'

const assertEquals = (valor: unknown, esperado: unknown) => expect(valor).toBe(esperado)

it('CORS: só o site da loja, versões de teste do Netlify e o computador local', () => {
  assertEquals(origemPermitida('https://yokohama-pecas.netlify.app'), true)
  assertEquals(origemPermitida('https://deploy-preview-3--yokohama-pecas.netlify.app'), true)
  assertEquals(origemPermitida('http://localhost:5173'), true)
  assertEquals(origemPermitida('http://127.0.0.1:4173'), true)
  assertEquals(origemPermitida('https://site-malicioso.com'), false)
  assertEquals(origemPermitida('https://yokohama-pecas.netlify.app.golpe.com'), false)
  assertEquals(origemPermitida('http://localhost.golpe.com'), false)
  assertEquals(origemPermitida(null), false)
  assertEquals(origemPermitida('https://loja.com.br', ['https://loja.com.br']), true)
})

it('senha: 8+ caracteres, com letra e número', () => {
  assertEquals(problemaNaSenha('abc123'), 'A senha precisa ter pelo menos 8 caracteres.')
  assertEquals(problemaNaSenha('abcdefgh'), 'A senha precisa ter letras e números.')
  assertEquals(problemaNaSenha('12345678'), 'A senha precisa ter letras e números.')
  assertEquals(problemaNaSenha('diesel2026'), null)
  assertEquals(problemaNaSenha('a1'.repeat(40)), 'A senha pode ter no máximo 72 caracteres.')
})
