// Testes do MODO OFFLINE (src/lib/offline.js): cópia guardada, fila e envio quando a internet volta.
// Cada teste começa com um banco IndexedDB vazio e o módulo carregado do zero.
import { describe, it, expect, beforeEach, afterEach, onTestFinished, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'

let off
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  vi.resetModules()
  off = await import('../lib/offline.js')
})
afterEach(() => vi.unstubAllGlobals())

const semInternet = () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
const comInternet = () => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200 })))

describe('percebe quando a internet cai e volta', () => {
  it('chamada que falha por rede deixa "sem internet"; o teste de conexão traz de volta', async () => {
    semInternet()
    await expect(off.fetchMonitorado('https://x/rest/v1/produtos')).rejects.toThrow()
    expect(off.estaOnline()).toBe(false)
    comInternet()
    expect(await off.testarConexao()).toBe(true)
    expect(off.estaOnline()).toBe(true)
  })
  it('erro do banco (com código) não é confundido com falta de internet', () => {
    expect(off.ehErroDeRede({ message: 'Estoque insuficiente', code: 'P0001' })).toBe(false)
    expect(off.ehErroDeRede({ message: 'TypeError: Failed to fetch', code: '' })).toBe(true)
  })
})

describe('cópia guardada (comCache)', () => {
  it('com internet: busca no servidor e guarda a cópia', async () => {
    const resultado = await off.comCache('pecas', async () => [{ id: 1 }])
    expect(resultado).toEqual([{ id: 1 }])
    expect(await off.lerCache('pecas')).toEqual([{ id: 1 }])
  })
  it('a internet caiu no meio: devolve a cópia guardada', async () => {
    await off.comCache('pecas', async () => [{ id: 1 }])
    const resultado = await off.comCache('pecas', async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(resultado).toEqual([{ id: 1 }])
  })
  it('sem internet e sem cópia: avisa para abrir a tela uma vez com internet', async () => {
    semInternet()
    await off.fetchMonitorado('https://x').catch(() => {})
    await expect(off.comCache('nunca-aberta', async () => [])).rejects.toThrow(/sem cópia guardada/i)
  })
  it('erro do banco não vira cópia: o erro aparece', async () => {
    await off.comCache('pecas', async () => [{ id: 1 }])
    await expect(
      off.comCache('pecas', async () => {
        throw Object.assign(new Error('permissão negada'), { code: '42501' })
      }),
    ).rejects.toThrow('permissão negada')
  })
})

describe('fila e envio', () => {
  it('envia na ordem e troca o número provisório do cliente pelo número real', async () => {
    // relógio de mentira só para o setTimeout: o envio automático (300 ms depois de enfileirar)
    // roda na hora, sem o teste esperar de verdade
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    onTestFinished(() => vi.useRealTimers())
    const enviados = []
    off.registrarExecutores({
      cliente: async (d) => {
        enviados.push(['cliente', d.dados.nome])
        return 51
      },
      venda: async (d, resolver) => {
        enviados.push(['venda', await resolver(d.args.p_cliente_id)])
        return 900
      },
    })
    await off.enfileirar(
      'cliente',
      { id_offline: 'c1', id_local: 'off:c1', dados: { nome: 'Oficina do Zé' } },
      { titulo: 'Oficina do Zé' },
    )
    await off.enfileirar('venda', { id_offline: 'v1', args: { p_cliente_id: 'off:c1' } }, { titulo: 'Venda' })
    await off.sincronizar()
    await vi.advanceTimersByTimeAsync(300) // dispara o envio automático: ele não pode duplicar
    await off.sincronizar() // espera esse envio automático terminar
    expect(enviados).toEqual([
      ['cliente', 'Oficina do Zé'],
      ['venda', 51],
    ])
    expect(await off.listarFila()).toEqual([])
  })

  it('recusa do banco (ex.: estoque) fica com ERRO na fila; o resto continua', async () => {
    off.registrarExecutores({
      venda: async (d) => {
        if (d.id_offline === 'v1') throw { message: 'Estoque insuficiente', code: 'P0001' }
        return 1
      },
    })
    await off.enfileirar('venda', { id_offline: 'v1', args: {} }, {})
    await off.enfileirar('venda', { id_offline: 'v2', args: {} }, {})
    await off.sincronizar()
    const fila = await off.listarFila()
    expect(fila).toHaveLength(1)
    expect(fila[0]).toMatchObject({ id: 'v1', status: 'erro', erro: 'Estoque insuficiente' })
  })

  it('a internet cai durante o envio: para e mantém tudo na fila', async () => {
    off.registrarExecutores({
      venda: async () => {
        throw new TypeError('Failed to fetch')
      },
    })
    await off.enfileirar('venda', { id_offline: 'v1', args: {} }, {})
    await off.sincronizar()
    const fila = await off.listarFila()
    expect(fila).toHaveLength(1)
    expect(fila[0].status).toBe('pendente')
  })

  it('venda de cliente que ainda não subiu fica esperando (não vai com número errado)', async () => {
    off.registrarExecutores({ venda: async (d, resolver) => resolver(d.args.p_cliente_id) })
    await off.enfileirar('venda', { id_offline: 'v1', args: { p_cliente_id: 'off:nao-enviado' } }, {})
    await off.sincronizar()
    expect((await off.listarFila())[0]).toMatchObject({ status: 'erro' })
  })

  it('número provisório que aparece no recibo', () => {
    expect(off.numeroProvisorio('off:3f2a9c00-0000')).toBe('OFF-3F2A')
    expect(off.ehProvisorio('off:x')).toBe(true)
    expect(off.ehProvisorio(12)).toBe(false)
  })
})
