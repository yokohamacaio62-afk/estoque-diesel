/*
 * GarantiaForm.jsx
 * ================
 * NOVA GARANTIA / EDITAR (só admin): o que a nota de garantia precisa.
 * - Cabeçalho: fornecedor, CFOP (padrão 5.949), Destacar ICMS, Incluir despesas no ICMS/IPI (os dois vêm
 *   do que o fornecedor exige, no cadastro dele), transporte, frete por conta, NF-e referenciada.
 * - Peças: quantidade, valor (padrão: custo da peça), NCM, CST, % ICMS, % IPI (do cadastro da peça) e o defeito.
 * - Frete, seguro, outras despesas, descontos e observações.
 * - "Dar baixa no estoque": escolhido ao registrar. Se a garantia deu baixa, as peças não mudam depois.
 * - Embaixo, a conta da nota (QuadroNota), atualizada a cada mudança.
 */
import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import RodapeForm from '../../components/ui/RodapeForm.jsx'
import BuscaPeca from '../../components/BuscaPeca.jsx'
import { mensagemErro } from '../../lib/supabase.js'
import { moeda, lerNumero, lerDinheiro, lerPorcentagem, numeroNaTela, plural } from '../../lib/formatos.js'
import { formatarCFOP, formatarNCM, limparCFOP, limparCST, limparNCM } from '../../lib/documentos.js'
import { calcularNotaGarantia, FRETE_POR_CONTA } from '../../lib/notaGarantia.js'
import { alterarGarantia, registrarGarantia } from '../../lib/api/garantias.js'
import QuadroNota from './QuadroNota.jsx'

const VALORES = ['frete', 'seguro', 'outras_despesas', 'descontos']
const soNumeros = (texto) => String(texto || '').replace(/\D/g, '')
// valor em R$ no campo: 38.5 → "38,50"
const dinheiroNaTela = (valor) =>
  valor === null || valor === undefined || valor === '' ? '' : Number(valor).toFixed(2).replace('.', ',')

// peça na tela (textos dos campos)
const itemNaTela = (produto, item = {}) => ({
  produto,
  quantidade: numeroNaTela(item.quantidade ?? 1),
  valor: dinheiroNaTela(item.valor_unitario ?? produto.custo ?? 0),
  ncm: formatarNCM(item.ncm ?? produto.ncm),
  cst: item.cst ?? produto.cst ?? '',
  icms: numeroNaTela(item.icms_pct ?? produto.icms_pct),
  ipi: numeroNaTela(item.ipi_pct ?? produto.ipi_pct),
  defeito: item.defeito || '',
})

export function GarantiaForm({ garantia, produtos, fornecedores, toasts, aoFechar, aoSalvar }) {
  const editando = !!garantia
  const pecasTravadas = editando && garantia.baixou_estoque
  const [cabecalho, setCabecalho] = useState(() => ({
    fornecedor_id: garantia?.fornecedor_id ? String(garantia.fornecedor_id) : '',
    cfop: formatarCFOP(garantia?.cfop || '5949'),
    destacar_icms: !!garantia?.destacar_icms,
    incluir_despesas: !!garantia?.incluir_despesas,
    transporte: garantia?.transporte || '',
    frete_por_conta: garantia?.frete_por_conta || 'destinatario',
    nfe_referenciada: garantia?.nfe_referenciada || '',
    observacao: garantia?.observacao || '',
    ...Object.fromEntries(VALORES.map((campo) => [campo, dinheiroNaTela(Number(garantia?.[campo]) || '')])),
  }))
  const [itens, setItens] = useState(() =>
    (garantia?.garantia_itens || []).map((i) =>
      itemNaTela(produtos.find((p) => p.id === i.produto_id) || i.produtos, i),
    ),
  )
  const [baixarEstoque, setBaixarEstoque] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const mudar = (campo, valor) => setCabecalho((atual) => ({ ...atual, [campo]: valor }))
  const alterarItem = (id, campo, valor) =>
    setItens((lista) => lista.map((i) => (i.produto.id === id ? { ...i, [campo]: valor } : i)))

  // ao escolher o fornecedor, já vem o que ele exige na nota de garantia
  function escolherFornecedor(id) {
    const fornecedor = fornecedores.find((f) => String(f.id) === id)
    setCabecalho((atual) => ({
      ...atual,
      fornecedor_id: id,
      ...(fornecedor && {
        destacar_icms: !!fornecedor.garantia_destacar_icms,
        incluir_despesas: !!fornecedor.garantia_incluir_despesas,
      }),
    }))
  }

  function adicionar(produto) {
    if (itens.some((i) => i.produto.id === produto.id)) return toasts.erro('Essa peça já está na garantia.')
    setItens((lista) => [...lista, itemNaTela(produto)])
  }

  // peças e valores no formato do banco (e da conta da nota)
  const linhas = itens.map((i) => ({
    produto_id: i.produto.id,
    quantidade: lerNumero(i.quantidade),
    valor_unitario: i.valor.trim() ? lerDinheiro(i.valor) : 0,
    ncm: limparNCM(i.ncm) || null,
    cst: limparCST(i.cst) || null,
    icms_pct: lerPorcentagem(i.icms),
    ipi_pct: lerPorcentagem(i.ipi),
    defeito: i.defeito.trim() || null,
  }))
  const valores = Object.fromEntries(
    VALORES.map((campo) => [campo, cabecalho[campo].trim() ? lerDinheiro(cabecalho[campo]) : 0]),
  )
  const nota = calcularNotaGarantia(linhas, { ...cabecalho, ...valores }) // recalcula a cada mudança da tela

  // o que está errado no formulário (ou null)
  function problema() {
    if (!cabecalho.fornecedor_id) return 'Escolha o fornecedor.'
    if (limparCFOP(cabecalho.cfop).length !== 4) return 'O CFOP precisa ter 4 números (ex.: 5.949).'
    const chave = soNumeros(cabecalho.nfe_referenciada)
    if (chave && chave.length !== 44) return 'A chave da NF-e referenciada tem 44 números.'
    if (VALORES.some((campo) => !(valores[campo] >= 0))) return 'Confira frete, seguro, outras despesas e descontos.'
    if (!linhas.length) return 'Coloque pelo menos uma peça.'
    for (const [k, l] of linhas.entries()) {
      const peca = itens[k].produto.codigo || 'uma peça'
      if (!(l.quantidade > 0) || !(l.valor_unitario >= 0)) return `Em ${peca}: confira quantidade e valor.`
      if (l.ncm && l.ncm.length !== 8) return `Em ${peca}: o NCM precisa ter 8 números.`
      if (l.cst && l.cst.length < 2) return `Em ${peca}: o CST precisa ter 2 ou 3 números.`
      if (Number.isNaN(l.icms_pct) || Number.isNaN(l.ipi_pct)) return `Em ${peca}: o ICMS e o IPI vão de 0 a 100%.`
    }
    return null
  }

  async function salvar(evento) {
    evento.preventDefault()
    const erro = problema()
    if (erro) return toasts.erro(erro)
    const dados = {
      ...cabecalho,
      ...valores,
      fornecedor_id: Number(cabecalho.fornecedor_id),
      cfop: limparCFOP(cabecalho.cfop),
      nfe_referenciada: soNumeros(cabecalho.nfe_referenciada) || null,
    }
    setSalvando(true)
    const resposta = editando
      ? await alterarGarantia(garantia.id, dados, pecasTravadas ? null : linhas)
      : await registrarGarantia(dados, linhas, baixarEstoque)
    setSalvando(false)
    if (resposta.error) return toasts.erro(mensagemErro(resposta.error))
    toasts.ok(
      editando
        ? `Garantia #${garantia.id} salva.`
        : `Garantia #${resposta.data} registrada${baixarEstoque ? ' e as peças saíram do estoque' : ''}.`,
    )
    aoSalvar(baixarEstoque)
  }

  const simNao = (campo) => (
    <select value={cabecalho[campo] ? 'sim' : 'nao'} onChange={(e) => mudar(campo, e.target.value === 'sim')}>
      <option value="nao">Não</option>
      <option value="sim">Sim</option>
    </select>
  )

  return (
    <Modal titulo={editando ? `Garantia #${garantia.id}` : 'Nova garantia'} aoFechar={aoFechar} largo>
      <form onSubmit={salvar} className="form">
        <div className="linha-form quatro">
          <label>
            Fornecedor *
            <select value={cabecalho.fornecedor_id} onChange={(e) => escolherFornecedor(e.target.value)} autoFocus>
              <option value="">Escolha…</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            CFOP
            <input
              className="mono"
              inputMode="numeric"
              value={cabecalho.cfop}
              onChange={(e) => mudar('cfop', formatarCFOP(e.target.value))}
            />
          </label>
          <label title="O fornecedor exige o ICMS destacado na nota?">
            Destacar ICMS
            {simNao('destacar_icms')}
          </label>
          <label title="Frete, seguro e outras despesas entram na base do ICMS e do IPI?">
            Incluir despesas no ICMS/IPI
            {simNao('incluir_despesas')}
          </label>
        </div>
        <div className="linha-form tres">
          <label>
            Transporte
            <input
              value={cabecalho.transporte}
              onChange={(e) => mudar('transporte', e.target.value)}
              placeholder="ex.: Nosso carro, transportadora"
            />
          </label>
          <label>
            Frete por conta
            <select value={cabecalho.frete_por_conta} onChange={(e) => mudar('frete_por_conta', e.target.value)}>
              {Object.entries(FRETE_POR_CONTA).map(([chave, nome]) => (
                <option key={chave} value={chave}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          <label title="Chave da nota da compra (44 números)">
            NF-e referenciada
            <input
              className="mono"
              inputMode="numeric"
              value={cabecalho.nfe_referenciada}
              onChange={(e) => mudar('nfe_referenciada', soNumeros(e.target.value).slice(0, 44))}
              placeholder="chave da nota da compra"
            />
          </label>
        </div>

        <h3 className="titulo-secao">Peças</h3>
        {pecasTravadas ? (
          <p className="caixa-info">
            Esta garantia deu baixa no estoque: as peças não mudam. Para trocar, cancele e faça outra.
          </p>
        ) : (
          <BuscaPeca
            produtos={produtos}
            aoEscolher={adicionar}
            mostrarPreco={false}
            placeholder="Adicionar peça à garantia…"
          />
        )}
        {itens.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead>
                <tr>
                  <th>Peça</th>
                  <th className="num">Qtd</th>
                  <th className="num">Valor un.</th>
                  <th className="num">Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {itens.map((i, k) => (
                  <PecaDaGarantia
                    key={i.produto.id}
                    item={i}
                    total={nota.itens[k]?.valor || 0}
                    travada={pecasTravadas}
                    alterar={(campo, valor) => alterarItem(i.produto.id, campo, valor)}
                    remover={() => setItens((lista) => lista.filter((x) => x.produto.id !== i.produto.id))}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="linha-form quatro">
          {[
            ['frete', 'Frete (R$)'],
            ['seguro', 'Seguro (R$)'],
            ['outras_despesas', 'Outras despesas (R$)'],
            ['descontos', 'Descontos (R$)'],
          ].map(([campo, rotulo]) => (
            <label key={campo}>
              {rotulo}
              <input
                inputMode="decimal"
                value={cabecalho[campo]}
                onChange={(e) => mudar(campo, e.target.value)}
                placeholder="0,00"
              />
            </label>
          ))}
        </div>
        <label>
          Observações
          <textarea rows={2} value={cabecalho.observacao} onChange={(e) => mudar('observacao', e.target.value)} />
        </label>
        {!editando && (
          <label className="check">
            <input type="checkbox" checked={baixarEstoque} onChange={(e) => setBaixarEstoque(e.target.checked)} />
            Dar baixa no estoque (as peças saem do estoque agora)
          </label>
        )}

        <QuadroNota nota={nota} />
        <p className="dica">
          {plural(itens.length, 'peça', 'peças')} · total da nota <b>{moeda(nota.totalNota)}</b>. A conta é para
          conferir: o valor oficial é o do emissor da NF-e.
        </p>
        <RodapeForm
          salvando={salvando}
          aoCancelar={aoFechar}
          textoSalvar={editando ? 'Salvar' : 'Registrar garantia'}
        />
      </form>
    </Modal>
  )
}

// Uma peça da garantia: quantidade, valor e, na linha de baixo, NCM, CST, % ICMS, % IPI e o defeito.
function PecaDaGarantia({ item, total, travada, alterar, remover }) {
  const campo = (nome, rotulo, extra = {}) => (
    <label>
      {rotulo}
      <input className="inline" value={item[nome]} onChange={(e) => alterar(nome, e.target.value)} {...extra} />
    </label>
  )
  return (
    <>
      <tr className="sem-borda">
        <td>
          <span className="codigo">{item.produto.codigo}</span> {item.produto.descricao}
        </td>
        <td className="num">
          <input
            className="inline num-input"
            inputMode="decimal"
            value={item.quantidade}
            disabled={travada}
            onChange={(e) => alterar('quantidade', e.target.value)}
            aria-label="Quantidade"
          />
        </td>
        <td className="num">
          <input
            className="inline num-input"
            inputMode="decimal"
            value={item.valor}
            onChange={(e) => alterar('valor', e.target.value)}
            aria-label="Valor unitário"
          />
        </td>
        <td className="num">{moeda(total)}</td>
        <td className="acoes">
          {!travada && (
            <button type="button" className="btn mini perigo" onClick={remover} aria-label="Tirar a peça">
              ✕
            </button>
          )}
        </td>
      </tr>
      <tr className="linha-fiscal">
        <td colSpan={5}>
          <div className="campos-fiscais">
            {campo('ncm', 'NCM', {
              className: 'inline mono',
              inputMode: 'numeric',
              placeholder: '—',
              onChange: (e) => alterar('ncm', formatarNCM(e.target.value)),
            })}
            {campo('cst', 'CST', {
              className: 'inline mono curto',
              inputMode: 'numeric',
              placeholder: '—',
              onChange: (e) => alterar('cst', limparCST(e.target.value)),
            })}
            {campo('icms', 'ICMS %', { className: 'inline num-input curto', inputMode: 'decimal', placeholder: '—' })}
            {campo('ipi', 'IPI %', { className: 'inline num-input curto', inputMode: 'decimal', placeholder: '—' })}
            {campo('defeito', 'Defeito', { className: 'inline defeito', placeholder: 'ex.: vazando, sem pressão' })}
          </div>
        </td>
      </tr>
    </>
  )
}
