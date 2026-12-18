/*
 * Bancos.jsx
 * ==========
 * BANCOS / CONTAS que recebem o dinheiro (Bradesco, Mercado Pago, Nubank...). Só administrador.
 * - No Balcão e em Contas a receber, quando o pagamento é PIX, escolhe-se o banco que recebeu.
 * - "Padrão": já vem escolhido no Pix (só um banco pode ser o padrão).
 * - Banco que já recebeu dinheiro não pode ser excluído (para não perder o histórico): desative.
 * - SALDO (v12): saldo inicial + tudo que entrou e saiu depois da data do saldo inicial.
 *   Entradas: Pix das vendas e de contas a receber. Saídas: pedidos de compra pagos.
 *   Lançamentos avulsos (tarifa, depósito, transferência…) no botão "Extrato".
 *   O extrato vem da view extrato_bancario (migração supabase/migrations/20261112000000_v12_saldo_bancos.sql).
 * - Tabela contas_bancarias, criada na migração supabase/migrations/20261111000000_v11_bancos.sql.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import Modal from '../components/Modal.jsx'
import { carregarSaldos } from '../lib/bancos.js'
import { moeda, lerNumero } from '../lib/formatos.js'
import { hojeISO, dataCurta } from '../lib/datas.js'

export const TIPOS_BANCO = { banco: 'Banco', carteira: 'Carteira digital', maquininha: 'Maquininha', outro: 'Outro' }

export default function Bancos({ toasts }) {
  const [lista, setLista] = useState(null)
  const [editando, setEditando] = useState(null) // banco | 'novo'
  const [saldos, setSaldos] = useState({}) // { banco_id: saldo atual }
  const [extrato, setExtrato] = useState(null) // banco aberto no extrato

  const carregar = useCallback(async () => {
    const { data, error } = await supabase
      .from('contas_bancarias')
      .select('*')
      .order('ativo', { ascending: false })
      .order('nome')
    if (error) {
      toasts.erro(mensagemErro(error))
      setLista([])
      return
    }
    setLista(data || [])
    try {
      setSaldos(await carregarSaldos())
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Bancos</h1>
          <p className="sub-titulo">
            Saldo de cada conta: entra o Pix das vendas, sai o pagamento dos pedidos de compra
          </p>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setEditando('novo')}>
            + Novo banco
          </button>
        </div>
      </header>

      {!lista ? (
        <p>Carregando…</p>
      ) : lista.length === 0 ? (
        <div className="vazio">
          Nenhum banco cadastrado. Clique em <b>+ Novo banco</b> (ex.: Bradesco, Mercado Pago).
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Banco / conta</th>
                <th>Tipo</th>
                <th>Detalhes</th>
                <th className="num">Saldo atual</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => (
                <tr key={item.id} className={!item.ativo ? 'inativo' : ''}>
                  <td data-r="Banco" className="col-desc">
                    <strong>{item.nome}</strong>
                    {item.padrao && <span className="tag entrada">padrão</span>}
                    {!item.ativo && <span className="tag ajuste">desativado</span>}
                  </td>
                  <td data-r="Tipo">{TIPOS_BANCO[item.tipo] || item.tipo}</td>
                  <td data-r="Detalhes" className="txt-sub">
                    {item.detalhes}
                  </td>
                  <td data-r="Saldo" className={'num' + ((saldos[item.id] || 0) < 0 ? ' txt-erro' : '')}>
                    <b>{moeda(saldos[item.id] || 0)}</b>
                  </td>
                  <td className="acoes">
                    <button className="btn mini primario" onClick={() => setExtrato(item)}>
                      Extrato
                    </button>
                    <button className="btn mini" onClick={() => setEditando(item)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lista && lista.length > 0 && (
        <p className="dica">
          Saldo total: <b>{moeda(lista.filter((b) => b.ativo).reduce((s, b) => s + (saldos[b.id] || 0), 0))}</b>. O
          saldo só bate com o do banco se tudo for lançado aqui — confira de vez em quando e use “Extrato › +
          Lançamento” para acertar.
        </p>
      )}

      {extrato && <Extrato banco={extrato} toasts={toasts} aoFechar={() => setExtrato(null)} aoMudar={carregar} />}

      {editando && (
        <BancoForm
          banco={editando === 'novo' ? null : editando}
          toasts={toasts}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null)
            carregar()
          }}
        />
      )}
    </section>
  )
}

function BancoForm({ banco, toasts, aoFechar, aoSalvar }) {
  const novo = !banco
  const [formulario, setFormulario] = useState({
    nome: banco?.nome ?? '',
    tipo: banco?.tipo ?? 'banco',
    detalhes: banco?.detalhes ?? '',
    padrao: banco?.padrao ?? false,
    ativo: banco?.ativo ?? true,
    saldo_inicial: banco ? String(banco.saldo_inicial ?? 0).replace('.', ',') : '',
    saldo_inicial_em: banco?.saldo_inicial_em ?? hojeISO(),
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) =>
    setFormulario({ ...formulario, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function salvar(evento) {
    evento.preventDefault()
    if (!formulario.nome.trim()) return toasts.erro('Informe o nome do banco.')
    const saldoIni = String(formulario.saldo_inicial).trim() === '' ? 0 : lerNumero(formulario.saldo_inicial)
    if (!Number.isFinite(saldoIni)) return toasts.erro('Saldo inicial inválido.')
    if (!formulario.saldo_inicial_em) return toasts.erro('Informe a data do saldo inicial.')
    setSalvando(true)
    // Só um banco pode ser o padrão: tira o padrão dos outros antes
    if (formulario.padrao && formulario.ativo) {
      const desmarcado = await supabase
        .from('contas_bancarias')
        .update({ padrao: false })
        .eq('padrao', true)
        .neq('id', banco?.id ?? 0)
      if (desmarcado.error) {
        setSalvando(false)
        return toasts.erro(mensagemErro(desmarcado.error))
      }
    }
    const dados = {
      nome: formulario.nome.trim(),
      tipo: formulario.tipo,
      detalhes: formulario.detalhes.trim() || null,
      padrao: formulario.padrao && formulario.ativo,
      ativo: formulario.ativo,
      saldo_inicial: Math.round(saldoIni * 100) / 100,
      saldo_inicial_em: formulario.saldo_inicial_em,
    }
    const resposta = novo
      ? await supabase.from('contas_bancarias').insert(dados)
      : await supabase.from('contas_bancarias').update(dados).eq('id', banco.id)
    setSalvando(false)
    if (resposta.error)
      return toasts.erro(
        resposta.error.code === '23505' ? 'Já existe um banco com esse nome.' : mensagemErro(resposta.error),
      )
    toasts.ok(novo ? 'Banco cadastrado.' : 'Banco atualizado.')
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir o banco ${banco.nome}?`)) return
    const { error } = await supabase.from('contas_bancarias').delete().eq('id', banco.id)
    if (error) {
      return toasts.erro(
        error.code === '23503'
          ? 'Este banco já recebeu pagamentos e não pode ser excluído. Desmarque "Ativo" para escondê-lo.'
          : mensagemErro(error),
      )
    }
    toasts.ok('Banco excluído.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Novo banco' : `Editar ${banco.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>
            Nome *
            <input
              value={formulario.nome}
              onChange={set('nome')}
              autoFocus
              required
              placeholder="ex.: Bradesco, Mercado Pago"
            />
          </label>
          <label>
            Tipo
            <select value={formulario.tipo} onChange={set('tipo')}>
              {Object.entries(TIPOS_BANCO).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Detalhes
          <input
            value={formulario.detalhes}
            onChange={set('detalhes')}
            placeholder="agência/conta, chave Pix… (opcional)"
          />
        </label>
        <div className="linha-form">
          <label>
            Saldo inicial (R$)
            <input
              inputMode="decimal"
              value={formulario.saldo_inicial}
              onChange={set('saldo_inicial')}
              placeholder="o que tem hoje na conta"
            />
          </label>
          <label>
            Data do saldo inicial
            <input type="date" value={formulario.saldo_inicial_em} onChange={set('saldo_inicial_em')} />
          </label>
        </div>
        <p className="dica">
          O saldo atual = saldo inicial + tudo que entrou e saiu <b>a partir dessa data</b>.
        </p>
        <label className="check">
          <input type="checkbox" checked={formulario.padrao} onChange={set('padrao')} disabled={!formulario.ativo} />{' '}
          Padrão (já vem escolhido no Pix)
        </label>
        {!novo && (
          <label className="check">
            <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} /> Ativo
          </label>
        )}
        <div className="acoes-form">
          {!novo && (
            <button type="button" className="btn perigo" onClick={excluir}>
              Excluir
            </button>
          )}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// Extrato do banco: movimentos desde o saldo inicial, com saldo linha a linha, e lançamentos avulsos.
const ORIGENS = {
  venda: 'Venda (Pix)',
  recebimento: 'Conta a receber (Pix)',
  pedido: 'Pedido de compra',
  boleto: 'Boleto de fornecedor',
  despesa: 'Despesa',
  lancamento: 'Lançamento',
}

function Extrato({ banco, toasts, aoFechar, aoMudar }) {
  const [movimentos, setMovimentos] = useState(null)
  const [lancando, setLancando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const lancamentos = await buscarTudo(() =>
        supabase
          .from('extrato_bancario')
          .select('*')
          .eq('conta_bancaria_id', banco.id)
          .gte('data', banco.saldo_inicial_em)
          .order('data')
          .order('origem'),
      )
      setMovimentos(lancamentos)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setMovimentos([])
    }
  }, [banco.id, banco.saldo_inicial_em, toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  // saldo linha a linha (do mais antigo ao mais novo); mostra o mais novo em cima
  let saldo = Number(banco.saldo_inicial || 0)
  const linhas = (movimentos || []).map((m) => ({ ...m, saldo: (saldo += Number(m.valor)) })).reverse()

  async function excluir(lancamento) {
    if (!confirm(`Excluir o lançamento "${lancamento.descricao}" de ${moeda(Math.abs(lancamento.valor))}?`)) return
    const { error } = await supabase.from('lancamentos_bancarios').delete().eq('id', lancamento.origem_id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Lançamento excluído.')
    carregar()
    aoMudar()
  }

  return (
    <Modal titulo={`Extrato — ${banco.nome}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div>
          <small>Saldo inicial ({dataCurta(banco.saldo_inicial_em)})</small>
          <b>{moeda(banco.saldo_inicial)}</b>
        </div>
        <div>
          <small>Entradas</small>
          <b className="txt-ok-escuro">
            {moeda((movimentos || []).filter((m) => m.valor > 0).reduce((s, m) => s + Number(m.valor), 0))}
          </b>
        </div>
        <div>
          <small>Saídas</small>
          <b className="txt-erro">
            {moeda(-(movimentos || []).filter((m) => m.valor < 0).reduce((s, m) => s + Number(m.valor), 0))}
          </b>
        </div>
        <div>
          <small>Saldo atual</small>
          <b>{moeda(saldo)}</b>
        </div>
        <div>
          <button className="btn mini primario" onClick={() => setLancando(true)}>
            + Lançamento
          </button>
        </div>
      </div>
      {!movimentos ? (
        <p>Carregando…</p>
      ) : linhas.length === 0 ? (
        <p className="dica">Nada lançado desde {dataCurta(banco.saldo_inicial_em)}.</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Origem</th>
                <th className="num">Valor</th>
                <th className="num">Saldo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha) => (
                <tr key={linha.origem + linha.origem_id}>
                  <td data-r="Data">{dataCurta(linha.data)}</td>
                  <td data-r="Descrição">{linha.descricao}</td>
                  <td data-r="Origem" className="txt-sub">
                    {ORIGENS[linha.origem] || linha.origem}
                  </td>
                  <td data-r="Valor" className={'num ' + (linha.valor < 0 ? 'txt-erro' : 'txt-ok-escuro')}>
                    {linha.valor < 0 ? '− ' : '+ '}
                    {moeda(Math.abs(linha.valor))}
                  </td>
                  <td data-r="Saldo" className="num">
                    {moeda(linha.saldo)}
                  </td>
                  <td className="acoes">
                    {linha.origem === 'lancamento' && (
                      <button className="btn mini perigo" onClick={() => excluir(linha)}>
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lancando && (
        <Lancamento
          banco={banco}
          toasts={toasts}
          aoFechar={() => setLancando(false)}
          aoSalvar={() => {
            setLancando(false)
            carregar()
            aoMudar()
          }}
        />
      )}
    </Modal>
  )
}

function Lancamento({ banco, toasts, aoFechar, aoSalvar }) {
  const [formulario, setFormulario] = useState({ tipo: 'saida', valor: '', descricao: '', data: hojeISO() })
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setFormulario({ ...formulario, [k]: e.target.value })

  async function salvar(evento) {
    evento.preventDefault()
    const valor = Math.round(lerNumero(formulario.valor) * 100) / 100
    if (!(valor > 0)) return toasts.erro('Informe o valor.')
    if (!formulario.descricao.trim()) return toasts.erro('Descreva o lançamento (ex.: tarifa, depósito).')
    setSalvando(true)
    const { error } = await supabase.from('lancamentos_bancarios').insert({
      conta_bancaria_id: banco.id,
      tipo: formulario.tipo,
      valor,
      descricao: formulario.descricao.trim(),
      data: formulario.data,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Lançamento salvo.')
    aoSalvar()
  }

  return (
    <Modal titulo={`Lançamento — ${banco.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form tres">
          <label>
            Tipo
            <select value={formulario.tipo} onChange={set('tipo')}>
              <option value="saida">Saída (sai do banco)</option>
              <option value="entrada">Entrada (entra no banco)</option>
            </select>
          </label>
          <label>
            Valor (R$)
            <input inputMode="decimal" value={formulario.valor} onChange={set('valor')} autoFocus placeholder="0,00" />
          </label>
          <label>
            Data
            <input type="date" value={formulario.data} onChange={set('data')} />
          </label>
        </div>
        <label>
          Descrição
          <input
            value={formulario.descricao}
            onChange={set('descricao')}
            placeholder="ex.: tarifa do banco, depósito do caixa, transferência para o Mercado Pago"
          />
        </label>
        <p className="dica">
          Use para o que não passa pelo sistema: tarifas, depósitos do dinheiro do caixa, transferências entre contas,
          outros pagamentos.
        </p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
