/*
 * ProdutoForm.jsx
 * ===============
 * Cadastro / edição de PEÇA (só administrador).
 * - CATEGORIAS: lista de sugestões de categoria de peça (pode digitar outras).
 * - Para acrescentar um CAMPO NOVO na peça: 1) crie a coluna no banco (SQL: alter table
 *   public.produtos add column ...; e grant insert/update dessa coluna para authenticated),
 *   2) coloque o campo em VAZIO, no formulário abaixo e no objeto "dados" do salvar().
 * - Na edição, mostra embaixo as seções extras (foto, equivalentes, fornecedores).
 */
import { useState } from 'react'
import Modal from './ui/Modal.jsx'
import RodapeForm from './ui/RodapeForm.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { centavos, lerNumero, lerPorcentagem, numeroNaTela } from '../lib/formatos.js'
import { formatarCFOP, formatarNCM, limparCFOP, limparCST, limparNCM } from '../lib/documentos.js'
import { CSOSNS, ORIGENS } from '../lib/notaFiscal.js'
import ProdutoExtras from './ProdutoExtras.jsx'
import { registrarMovimentacao } from '../lib/api/movimentacoes.js'
import { alterarPeca, criarPeca, excluirPeca } from '../lib/api/pecas.js'
import { useFormulario } from '../lib/formulario.js'

// 12,5 → "12,5" · 80 → "80" (até 2 casas, com vírgula)
const formatarPct = (n) => (Math.round(n * 100) / 100).toString().replace('.', ',')

export const CATEGORIAS = [
  'Motor',
  'Injeção / Combustível',
  'Filtros',
  'Arrefecimento',
  'Embreagem',
  'Câmbio / Transmissão',
  'Freios',
  'Suspensão',
  'Direção',
  'Elétrica',
  'Iluminação',
  'Carroceria',
  'Ar-condicionado',
  'Óleos e fluidos',
  'Correias',
  'Rolamentos',
  'Escapamento',
  'Outros',
]

const VAZIO = {
  codigo: '',
  codigo_original: '',
  codigo_fabricante: '',
  descricao: '',
  marca: '',
  categoria: '',
  aplicacao: '',
  localizacao: '',
  unidade: 'UN',
  custo: '',
  preco_venda: '',
  estoque_minimo: '',
  observacoes: '',
  ativo: true,
  ncm: '',
  cst: '',
  cfop: '',
  icms_pct: '',
  ipi_pct: '',
  cest: '',
  origem: '0',
  csosn: '',
  cfop_venda: '',
  altura_cm: '',
  largura_cm: '',
  comprimento_cm: '',
  peso_kg: '',
}

// Medidas e peso: vazio = não informado; aceita vírgula (12,5)
const MEDIDAS = ['altura_cm', 'largura_cm', 'comprimento_cm', 'peso_kg']

export default function ProdutoForm({
  produto,
  produtos = [],
  recarregar,
  toasts,
  aoFechar,
  aoSalvar,
  sugestaoCodigo,
}) {
  const novo = !produto
  const [formulario, setFormulario, set] = useFormulario(() =>
    produto
      ? {
          ...VAZIO,
          ...Object.fromEntries(Object.entries(produto).map(([k, v]) => [k, v ?? ''])),
          custo: Number(produto.custo || 0)
            .toFixed(2)
            .replace('.', ','),
          preco_venda: Number(produto.preco_venda || 0)
            .toFixed(2)
            .replace('.', ','),
          estoque_minimo: String(produto.estoque_minimo ?? '').replace('.', ','),
          ncm: formatarNCM(produto.ncm),
          cfop: formatarCFOP(produto.cfop),
          icms_pct: numeroNaTela(produto.icms_pct),
          ipi_pct: numeroNaTela(produto.ipi_pct),
          origem: String(produto.origem ?? 0),
          cfop_venda: formatarCFOP(produto.cfop_venda),
          ...Object.fromEntries(MEDIDAS.map((k) => [k, numeroNaTela(produto[k])])),
        }
      : { ...VAZIO, codigo: sugestaoCodigo || '' },
  )
  // % sobre o custo (markup): preço de venda = custo × (1 + % ÷ 100). Não é gravado: sai do custo e do preço.
  const [markup, setMarkup] = useState(() => {
    const custoAtual = Number(produto?.custo || 0),
      precoVenda = Number(produto?.preco_venda || 0)
    return custoAtual > 0 && precoVenda > 0 ? formatarPct((precoVenda / custoAtual - 1) * 100) : ''
  })
  const [estoqueInicial, setEstoqueInicial] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Custo, % e preço de venda andam juntos
  const precoPeloMarkup = (custoTxt, pctTxt) => {
    const custoDigitado = lerNumero(custoTxt),
      margemPct = lerNumero(pctTxt)
    if (!(custoDigitado >= 0) || !Number.isFinite(margemPct) || String(pctTxt).trim() === '') return null
    return centavos(custoDigitado * (1 + margemPct / 100))
      .toFixed(2)
      .replace('.', ',')
  }
  function mudarCusto(evento) {
    const custo = evento.target.value
    const preco = precoPeloMarkup(custo, markup)
    setFormulario({ ...formulario, custo, ...(preco !== null ? { preco_venda: preco } : {}) })
  }
  function mudarMarkup(evento) {
    const pct = evento.target.value
    setMarkup(pct)
    const preco = precoPeloMarkup(formulario.custo, pct)
    if (preco !== null) setFormulario({ ...formulario, preco_venda: preco })
  }
  function mudarPreco(evento) {
    const preco_venda = evento.target.value
    setFormulario({ ...formulario, preco_venda })
    const custoInformado = lerNumero(formulario.custo),
      precoInformado = lerNumero(preco_venda)
    if (custoInformado > 0 && precoInformado >= 0) setMarkup(formatarPct((precoInformado / custoInformado - 1) * 100))
  }
  const custoNum = lerNumero(formulario.custo),
    precoNum = lerNumero(formulario.preco_venda)
  const margemVenda = precoNum > 0 && custoNum >= 0 ? (precoNum - custoNum) / precoNum : null

  async function salvar(evento) {
    evento.preventDefault()
    const medidasNumericas = {
      custo: lerNumero(formulario.custo),
      preco_venda: lerNumero(formulario.preco_venda),
      estoque_minimo: lerNumero(formulario.estoque_minimo),
    }
    if (Object.values(medidasNumericas).some((n) => !Number.isFinite(n) || n < 0))
      return toasts.erro('Confira os valores de custo, preço e estoque mínimo.')
    const ncm = limparNCM(formulario.ncm)
    if (ncm && ncm.length !== 8) return toasts.erro('O NCM precisa ter 8 números (ex.: 8421.23.00).')
    const cst = limparCST(formulario.cst)
    if (cst && cst.length < 2) return toasts.erro('O CST precisa ter 2 ou 3 números (ex.: 000, 060, 102).')
    const cfop = limparCFOP(formulario.cfop)
    if (cfop && cfop.length !== 4) return toasts.erro('O CFOP precisa ter 4 números (ex.: 5.102).')
    const cest = String(formulario.cest).replace(/\D/g, '')
    if (cest && cest.length !== 7) return toasts.erro('O CEST precisa ter 7 números (ex.: 01.001.00).')
    const cfopVenda = limparCFOP(formulario.cfop_venda)
    if (cfopVenda && !/^[5-7]\d{3}$/.test(cfopVenda))
      return toasts.erro('O CFOP de venda tem 4 números e começa com 5, 6 ou 7 (ex.: 5.405).')
    if (['201', '202', '203', '500'].includes(formulario.csosn) && !cest)
      return toasts.erro('Peça com substituição tributária precisa do CEST (a nota não sai sem ele).')
    const aliquotas = { icms_pct: lerPorcentagem(formulario.icms_pct), ipi_pct: lerPorcentagem(formulario.ipi_pct) }
    if (Number.isNaN(aliquotas.icms_pct) || Number.isNaN(aliquotas.ipi_pct))
      return toasts.erro('O ICMS e o IPI vão de 0 a 100%.')
    const medidas = {}
    for (const medida of MEDIDAS) {
      if (String(formulario[medida]).trim() === '') {
        medidas[medida] = null
        continue
      }
      // medida e peso são pequenos: "1.250" é 1,25 kg (o ponto aqui é sempre decimal, nunca milhar)
      const textoMedida = String(formulario[medida])
      const valorMedida = lerNumero(textoMedida.includes(',') ? textoMedida : textoMedida.replace('.', ','))
      if (!Number.isFinite(valorMedida) || valorMedida < 0)
        return toasts.erro('Confira as medidas e o peso (use números, ex.: 12,5).')
      medidas[medida] = valorMedida
    }
    const estoqueInicialNum = lerNumero(estoqueInicial)
    if (novo && (!Number.isFinite(estoqueInicialNum) || estoqueInicialNum < 0))
      return toasts.erro('Estoque inicial inválido.')

    const textoLimpo = (v) => (String(v).trim() === '' ? null : String(v).trim())
    const dados = {
      codigo: formulario.codigo.trim().toUpperCase(),
      codigo_original: textoLimpo(formulario.codigo_original),
      codigo_fabricante: textoLimpo(formulario.codigo_fabricante),
      descricao: formulario.descricao.trim(),
      marca: textoLimpo(formulario.marca),
      categoria: textoLimpo(formulario.categoria),
      aplicacao: textoLimpo(formulario.aplicacao),
      localizacao: textoLimpo(formulario.localizacao),
      unidade: formulario.unidade.trim().toUpperCase() || 'UN',
      observacoes: textoLimpo(formulario.observacoes),
      ativo: formulario.ativo,
      ncm: ncm || null,
      cst: cst || null,
      cfop: cfop || null,
      cest: cest || null,
      origem: Number(formulario.origem) || 0,
      csosn: formulario.csosn || null,
      cfop_venda: cfopVenda || null,
      ...aliquotas,
      ...medidas,
      ...medidasNumericas,
    }

    setSalvando(true)
    if (novo) {
      const { data, error } = await criarPeca(dados)
      if (error) {
        setSalvando(false)
        return toasts.erro(mensagemErro(error))
      }
      if (estoqueInicialNum > 0) {
        const resposta = await registrarMovimentacao({
          produto_id: data.id,
          tipo: 'entrada',
          quantidade: estoqueInicialNum,
          observacao: 'Estoque inicial',
        })
        if (resposta.error) toasts.erro('Peça criada, mas o estoque inicial falhou: ' + mensagemErro(resposta.error))
      }
      toasts.ok('Peça cadastrada.')
    } else {
      const { error } = await alterarPeca(produto.id, dados)
      if (error) {
        setSalvando(false)
        return toasts.erro(mensagemErro(error))
      }
      toasts.ok('Peça atualizada.')
    }
    setSalvando(false)
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir a peça ${produto.codigo}? Isso não pode ser desfeito.`)) return
    const { error } = await excluirPeca(produto.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Peça excluída.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Nova peça' : `Editar ${produto.codigo}`} aoFechar={aoFechar} largo>
      <form onSubmit={salvar} className="form">
        <div className="linha-form tres">
          <label>
            Código interno *
            <input value={formulario.codigo} onChange={set('codigo')} required autoFocus={novo} className="mono" />
          </label>
          <label>
            Código original (montadora)
            <input
              value={formulario.codigo_original}
              onChange={set('codigo_original')}
              className="mono"
              placeholder="ex.: A6511800109"
            />
          </label>
          <label>
            Código do fabricante
            <input
              value={formulario.codigo_fabricante}
              onChange={set('codigo_fabricante')}
              className="mono"
              placeholder="ex.: Mann W 712/80"
            />
          </label>
        </div>

        <label>
          Descrição *
          <input
            value={formulario.descricao}
            onChange={set('descricao')}
            required
            placeholder="ex.: Filtro de óleo lubrificante"
          />
        </label>

        <label>
          Aplicação (veículos) — um por linha
          <textarea
            rows={4}
            value={formulario.aplicacao}
            onChange={set('aplicacao')}
            placeholder={'ex.:\nSprinter 415/515 CDI 2012+\nVolare W9\nMaster 2.3'}
          />
        </label>

        <div className="linha-form tres">
          <label>
            Marca
            <input value={formulario.marca} onChange={set('marca')} placeholder="Bosch, Mann, Fras-le…" />
          </label>
          <label>
            Categoria
            <input value={formulario.categoria} onChange={set('categoria')} list="categorias" />
            <datalist id="categorias">
              {CATEGORIAS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Localização
            <input value={formulario.localizacao} onChange={set('localizacao')} placeholder="Prateleira B3" />
          </label>
        </div>

        <div className="linha-form quatro">
          <label>
            Custo (R$)
            <input inputMode="decimal" value={formulario.custo} onChange={mudarCusto} placeholder="0,00" />
          </label>
          <label>
            % sobre o custo
            <input inputMode="decimal" value={markup} onChange={mudarMarkup} placeholder="ex.: 80" />
          </label>
          <label>
            Preço de venda (R$)
            <input inputMode="decimal" value={formulario.preco_venda} onChange={mudarPreco} placeholder="0,00" />
            {margemVenda !== null && (
              <small className={'dica-campo' + (margemVenda < 0 ? ' txt-erro' : '')}>
                margem sobre a venda: {formatarPct(margemVenda * 100)}%
              </small>
            )}
          </label>
          <label>
            Unidade
            <input value={formulario.unidade} onChange={set('unidade')} list="unidades" />
            <datalist id="unidades">
              {['UN', 'PC', 'JG', 'KIT', 'PAR', 'L', 'M', 'KG', 'CX'].map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </label>
        </div>

        <div className="linha-form quatro">
          <label>
            Estoque mínimo
            <input
              inputMode="decimal"
              value={formulario.estoque_minimo}
              onChange={set('estoque_minimo')}
              placeholder="0"
            />
          </label>
          {novo && (
            <label>
              Estoque inicial (que já tem)
              <input
                inputMode="decimal"
                value={estoqueInicial}
                onChange={(e) => setEstoqueInicial(e.target.value)}
                placeholder="0"
              />
            </label>
          )}
        </div>

        <fieldset className="grupo">
          <legend>Fiscal e medidas</legend>
          <p className="dica">
            <b>Na nota de venda da loja</b> (CSOSN e CFOP vazios = o sistema escolhe pelos Dados fiscais da loja)
          </p>
          <label className="estreito">
            NCM (classificação fiscal)
            <input
              value={formulario.ncm}
              onChange={(e) => setFormulario({ ...formulario, ncm: formatarNCM(e.target.value) })}
              className="mono"
              inputMode="numeric"
              placeholder="0000.00.00"
            />
          </label>
          <div className="linha-form quatro">
            <label title="Código Especificador da Substituição Tributária: obrigatório quando a peça tem ST">
              CEST
              <input
                value={formulario.cest}
                onChange={(e) => setFormulario({ ...formulario, cest: e.target.value.replace(/[^\d.]/g, '') })}
                className="mono"
                inputMode="numeric"
                maxLength={9}
                placeholder="0000000"
              />
            </label>
            <label>
              Origem
              <select value={formulario.origem} onChange={set('origem')}>
                {ORIGENS.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.texto}
                  </option>
                ))}
              </select>
            </label>
            <label>
              CSOSN na venda
              <select value={formulario.csosn} onChange={set('csosn')}>
                <option value="">padrão da loja</option>
                {CSOSNS.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.texto}
                  </option>
                ))}
              </select>
            </label>
            <label>
              CFOP na venda
              <input
                value={formulario.cfop_venda}
                onChange={(e) => setFormulario({ ...formulario, cfop_venda: formatarCFOP(e.target.value) })}
                className="mono"
                inputMode="numeric"
                placeholder="automático"
              />
            </label>
          </div>
          <p className="dica">
            <b>Na compra</b> (como vem na nota do fornecedor — vai no pedido de compra)
          </p>
          <div className="linha-form quatro">
            <label title="CST (ou CSOSN, no Simples Nacional) que o fornecedor usa na nota">
              CST / CSOSN
              <input
                value={formulario.cst}
                onChange={(e) => setFormulario({ ...formulario, cst: limparCST(e.target.value) })}
                className="mono"
                inputMode="numeric"
                placeholder="ex.: 000"
              />
            </label>
            <label>
              CFOP
              <input
                value={formulario.cfop}
                onChange={(e) => setFormulario({ ...formulario, cfop: formatarCFOP(e.target.value) })}
                className="mono"
                inputMode="numeric"
                placeholder="ex.: 5.102"
              />
            </label>
            <label>
              ICMS (%)
              <input inputMode="decimal" value={formulario.icms_pct} onChange={set('icms_pct')} placeholder="—" />
            </label>
            <label>
              IPI (%)
              <input inputMode="decimal" value={formulario.ipi_pct} onChange={set('ipi_pct')} placeholder="—" />
            </label>
          </div>
          <div className="linha-form quatro">
            <label>
              Altura (cm)
              <input inputMode="decimal" value={formulario.altura_cm} onChange={set('altura_cm')} placeholder="0" />
            </label>
            <label>
              Largura (cm)
              <input inputMode="decimal" value={formulario.largura_cm} onChange={set('largura_cm')} placeholder="0" />
            </label>
            <label>
              Comprimento (cm)
              <input
                inputMode="decimal"
                value={formulario.comprimento_cm}
                onChange={set('comprimento_cm')}
                placeholder="0"
              />
            </label>
            <label>
              Peso (kg)
              <input inputMode="decimal" value={formulario.peso_kg} onChange={set('peso_kg')} placeholder="0,000" />
            </label>
          </div>
        </fieldset>

        <label>
          Observações
          <textarea rows={2} value={formulario.observacoes} onChange={set('observacoes')} />
        </label>

        {!novo && (
          <label className="check">
            <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} />
            Peça ativa (desmarque para esconder sem apagar o histórico)
          </label>
        )}

        {!novo && <ProdutoExtras produto={produto} produtos={produtos} admin toasts={toasts} recarregar={recarregar} />}

        <RodapeForm salvando={salvando} aoCancelar={aoFechar} aoExcluir={!novo ? excluir : null} />
      </form>
    </Modal>
  )
}
