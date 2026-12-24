// mensagemErro: o que aparece na tela quando algo dá errado.
import { describe, it, expect } from 'vitest'
import { mensagemErro } from '../lib/supabase.js'

const erroBanco = (code, message) => ({ code, message })

describe('mensagemErro', () => {
  it('cadastro repetido diz o que repetiu', () => {
    expect(
      mensagemErro(erroBanco('23505', 'duplicate key value violates unique constraint "produtos_codigo_key"')),
    ).toBe('Já existe uma peça com esse código.')
    expect(mensagemErro(erroBanco('23505', 'duplicate key ... "veiculos_placa_unica"'))).toBe(
      'Já existe um veículo com essa placa.',
    )
    expect(mensagemErro(erroBanco('23505', 'duplicate key ... "outra_regra"'))).toBe(
      'Já existe um cadastro com esses dados.',
    )
  })

  it('excluir algo em uso', () => {
    expect(mensagemErro(erroBanco('23503', 'update or delete on table "produtos" violates foreign key'))).toMatch(
      /peça/,
    )
    expect(mensagemErro(erroBanco('23503', 'update or delete on table "clientes" violates foreign key'))).toBe(
      'Este cadastro está sendo usado em outros registros e não pode ser excluído.',
    )
  })

  it('texto grande demais diz qual campo', () => {
    const msg = (tab, col) => `new row for relation "${tab}" violates check constraint "${tab}_${col}_tamanho"`
    expect(mensagemErro(erroBanco('23514', msg('clientes', 'observacoes')))).toBe(
      'O campo "observações" está grande demais.',
    )
    expect(mensagemErro(erroBanco('23514', msg('produto_fornecedores', 'codigo_fornecedor')))).toBe(
      'O campo "código fornecedor" está grande demais.',
    )
  })

  it('regra do sistema (raise exception) aparece como está', () => {
    expect(mensagemErro(erroBanco('P0001', 'Estoque insuficiente para FILTRO-1'))).toBe(
      'Estoque insuficiente para FILTRO-1',
    )
  })

  it('erro técnico do banco NÃO aparece na tela', () => {
    const tecnico = mensagemErro(erroBanco('42703', 'column produtos.custo_x does not exist'))
    expect(tecnico).not.toMatch(/column|produtos/)
    expect(tecnico).toMatch(/Não foi possível concluir/)
    expect(mensagemErro(erroBanco('PGRST204', "Could not find the 'x' column of 'vendas'"))).toMatch(/Não foi possível/)
  })

  it('erros comuns em português', () => {
    expect(mensagemErro(erroBanco('42501', 'permission denied for table vendas'))).toBe(
      'Você não tem permissão para fazer isso.',
    )
    expect(mensagemErro(new Error('Invalid login credentials'))).toBe('E-mail ou senha incorretos.')
    expect(mensagemErro(new Error('Request rate limit reached'))).toMatch(/Muitas tentativas/)
    expect(mensagemErro(new TypeError('Failed to fetch'))).toMatch(/Sem internet/)
  })

  it('mensagem escrita pelo próprio sistema continua igual', () => {
    expect(mensagemErro(new Error('Escolha o banco.'))).toBe('Escolha o banco.')
  })
})
