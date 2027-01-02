/*
 * ContasReceber.jsx
 * =================
 * CONTAS A RECEBER: tudo que foi vendido a prazo ou no boleto.
 * - A conta é criada sozinha pelo banco quando a venda é registrada (migração v8).
 * - "Receber": registra um pagamento, total ou parcial (função registrar_recebimento).
 * - Administrador pode desfazer um recebimento lançado errado e mudar o vencimento.
 * - "Cobrar": abre o WhatsApp do cliente com a mensagem pronta.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'

import { LOJA } from '../../lib/config.js'

import { moeda, plural } from '../../lib/formatos.js'
import { normalizar } from '../../lib/busca.js'
import { hojeISO, somarDias, dataCurta } from '../../lib/datas.js'
import { gerarCSV, baixarArquivo } from '../../lib/arquivos.js'
import { linkWhatsApp } from '../../lib/documentos.js'
import { listarEquipe } from '../../lib/api/equipe.js'
import { listarContasReceber } from '../../lib/api/financeiro.js'
import ReceberConta from './ReceberConta.jsx'
import DetalheConta from './DetalheConta.jsx'
import { situacao, saldo } from './comum.js'
import { linhaClicavel } from '../../lib/linhaClicavel.js'
import Carregando from '../../components/ui/Carregando.jsx'

export default function ContasReceber({ admin, perfil, toasts }) {
  const [contas, setContas] = useState(null)
  const [equipe, setEquipe] = useState([])
  const [filtro, setFiltro] = useState('aberta') // aberta | atrasada | paga | cancelada | todas
  const [vendedor, setVendedor] = useState('')
  const [busca, setBusca] = useState('')
  const [recebendo, setRecebendo] = useState(null)
  const [detalhe, setDetalhe] = useState(null)
  const hoje = hojeISO()

  const carregar = useCallback(async () => {
    try {
      const [contasLista, recebimentosLista] = await Promise.all([listarContasReceber(), listarEquipe()])
      setContas(contasLista)
      setEquipe(recebimentosLista.data || [])
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setContas([])
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  const lista = useMemo(() => {
    if (!contas) return []
    const termo = normalizar(busca).trim()
    return contas.filter((conta) => {
      if (filtro === 'aberta' && conta.status !== 'aberta') return false
      if (filtro === 'atrasada' && !(conta.status === 'aberta' && conta.vencimento < hoje)) return false
      if (filtro === 'paga' && conta.status !== 'paga') return false
      if (filtro === 'cancelada' && conta.status !== 'cancelada') return false
      const vid = conta.clientes?.vendedor_id
      if (vendedor === 'meus' && vid !== perfil?.id) return false
      if (vendedor && vendedor !== 'meus' && vid !== vendedor) return false
      if (
        termo &&
        !normalizar(
          [conta.clientes?.nome, conta.clientes?.contato, conta.clientes?.documento, '#' + conta.venda_id].join(' '),
        ).includes(termo)
      )
        return false
      return true
    })
  }, [contas, filtro, vendedor, busca, hoje, perfil?.id])

  const resumo = useMemo(() => {
    const abertas = (contas || []).filter((c) => c.status === 'aberta')
    const mes = hoje.slice(0, 8) + '01'
    const recebidoMes = (contas || [])
      .flatMap((c) => c.recebimentos || [])
      .filter((r) => r.recebido_em >= mes)
      .reduce((s, r) => s + Number(r.valor), 0)
    const soma = (l) => l.reduce((s, c) => s + saldo(c), 0)
    return {
      aberto: soma(abertas),
      nAberto: abertas.length,
      atrasado: soma(abertas.filter((c) => c.vencimento < hoje)),
      nAtrasado: abertas.filter((c) => c.vencimento < hoje).length,
      semana: soma(abertas.filter((c) => c.vencimento >= hoje && c.vencimento <= somarDias(hoje, 7))),
      recebidoMes,
    }
  }, [contas, hoje])

  function exportar() {
    baixarArquivo(
      gerarCSV(lista, [
        { titulo: 'venda', valor: (c) => c.venda_id },
        { titulo: 'cliente', valor: (c) => c.clientes?.nome },
        { titulo: 'data da venda', valor: (c) => dataCurta(c.vendas?.criado_em) },
        { titulo: 'vencimento', valor: (c) => dataCurta(c.vencimento) },
        { titulo: 'valor', valor: (c) => String(c.valor).replace('.', ',') },
        { titulo: 'pago', valor: (c) => String(c.valor_pago).replace('.', ',') },
        { titulo: 'saldo', valor: (c) => String(saldo(c)).replace('.', ',') },
        { titulo: 'situacao', valor: (c) => situacao(c, hoje).texto },
      ]),
      `contas-a-receber-${hoje}.csv`,
    )
  }

  function cobrar(conta) {
    const texto =
      `Olá${conta.clientes?.contato ? ', ' + conta.clientes.contato : ''}! Aqui é da ${LOJA.nome}. ` +
      `Consta em aberto ${moeda(saldo(conta))} referente à compra #${conta.venda_id} de ${dataCurta(conta.vendas?.criado_em)}, ` +
      `com vencimento em ${dataCurta(conta.vencimento)}. Qualquer dúvida, estamos à disposição. Obrigado!`
    const link = linkWhatsApp(conta.clientes?.telefone, texto)
    if (!link) return toasts.erro('Este cliente não tem telefone cadastrado.')
    window.open(link, '_blank', 'noopener')
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Contas a receber</h1>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!lista.length}>
            Exportar CSV
          </button>
        </div>
      </header>

      {!contas ? (
        <Carregando />
      ) : (
        <>
          <div className="cards">
            <div className="card">
              <small>Em aberto</small>
              <strong>{moeda(resumo.aberto)}</strong>
              <span>{plural(resumo.nAberto, 'conta', 'contas')}</span>
            </div>
            <div className={'card ' + (resumo.atrasado > 0 ? 'alerta-ruim' : 'alerta-ok')}>
              <small>Atrasado</small>
              <strong>{moeda(resumo.atrasado)}</strong>
              <span>{resumo.nAtrasado ? plural(resumo.nAtrasado, 'conta', 'contas') : 'nada atrasado'}</span>
            </div>
            <div className="card">
              <small>Vence em 7 dias</small>
              <strong>{moeda(resumo.semana)}</strong>
              <span>a partir de hoje</span>
            </div>
            <div className="card">
              <small>Recebido no mês</small>
              <strong>{moeda(resumo.recebidoMes)}</strong>
              <span>pagamentos lançados</span>
            </div>
          </div>

          <div className="filtros">
            <input
              className="busca"
              type="search"
              placeholder="Buscar cliente, contato, CNPJ ou nº da venda…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="aberta">Em aberto</option>
              <option value="atrasada">Atrasadas</option>
              <option value="paga">Pagas</option>
              <option value="cancelada">Canceladas</option>
              <option value="todas">Todas</option>
            </select>
            <select value={vendedor} onChange={(e) => setVendedor(e.target.value)}>
              <option value="">Todos os vendedores</option>
              <option value="meus">Meus clientes</option>
              {equipe
                .filter((p) => p.ativo)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome || 'sem nome'}
                  </option>
                ))}
            </select>
          </div>

          {lista.length === 0 ? (
            <div className="vazio">
              {contas.length
                ? 'Nenhuma conta neste filtro.'
                : 'Nenhuma venda a prazo ainda. Ela aparece aqui quando o Balcão vende "A prazo" ou "Boleto".'}
            </div>
          ) : (
            <div className="tabela-rolagem">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Venda</th>
                    <th>Cliente</th>
                    <th>Vencimento</th>
                    <th className="num">Valor</th>
                    <th className="num">Saldo</th>
                    <th>Situação</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((item) => {
                    const situacaoConta = situacao(item, hoje)
                    return (
                      <tr
                        key={item.id}
                        {...linhaClicavel(() => setDetalhe(item), item.status === 'cancelada' ? 'inativo' : '')}
                      >
                        <td data-r="Venda" className="mono">
                          #{item.venda_id}
                          <small className="sub">{dataCurta(item.vendas?.criado_em)}</small>
                        </td>
                        <td data-r="Cliente" className="col-desc">
                          <strong>{item.clientes?.nome || 'cliente excluído'}</strong>
                          {item.clientes?.contato && <small className="sub">{item.clientes.contato}</small>}
                        </td>
                        <td data-r="Vencimento" className={situacaoConta.atrasada ? 'txt-erro' : ''}>
                          {dataCurta(item.vencimento)}
                        </td>
                        <td data-r="Valor" className="num">
                          {moeda(item.valor)}
                          {Number(item.valor_pago) > 0 && item.status !== 'paga' && (
                            <small className="sub">pago {moeda(item.valor_pago)}</small>
                          )}
                        </td>
                        <td data-r="Saldo" className="num">
                          <b>{item.status === 'aberta' ? moeda(saldo(item)) : '—'}</b>
                        </td>
                        <td data-r="Situação">
                          <span className={'tag ' + situacaoConta.classe}>{situacaoConta.texto}</span>
                        </td>
                        <td className="acoes">
                          <div className="acoes-linha">
                            {item.status === 'aberta' && (
                              <button className="btn mini" onClick={() => setRecebendo(item)}>
                                Receber
                              </button>
                            )}
                            {item.status === 'aberta' && item.clientes?.telefone && (
                              <button className="btn mini" onClick={() => cobrar(item)}>
                                Cobrar
                              </button>
                            )}
                            <button className="btn mini" onClick={() => setDetalhe(item)}>
                              Abrir
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {recebendo && (
        <ReceberConta
          conta={recebendo}
          toasts={toasts}
          aoFechar={() => setRecebendo(null)}
          aoSalvar={() => {
            setRecebendo(null)
            carregar()
          }}
        />
      )}
      {detalhe && (
        <DetalheConta
          conta={(contas || []).find((c) => c.id === detalhe.id) || detalhe}
          admin={admin}
          toasts={toasts}
          hoje={hoje}
          aoFechar={() => setDetalhe(null)}
          recarregar={carregar}
          aoReceber={(c) => {
            setDetalhe(null)
            setRecebendo(c)
          }}
        />
      )}
    </section>
  )
}
