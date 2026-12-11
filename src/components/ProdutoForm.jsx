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
import Modal from './Modal.jsx'
import { supabase, mensagemErro } from '../lib/supabase.js'
import { lerNumero, limparNCM, formatarNCM } from '../lib/util.js'
import ProdutoExtras from './ProdutoExtras.jsx'

// 12,5 → "12,5" · 80 → "80" (até 2 casas, com vírgula)
const formatarPct = (n) => (Math.round(n * 100) / 100).toString().replace('.', ',')

export const CATEGORIAS = [
  'Motor', 'Injeção / Combustível', 'Filtros', 'Arrefecimento', 'Embreagem', 'Câmbio / Transmissão',
  'Freios', 'Suspensão', 'Direção', 'Elétrica', 'Iluminação', 'Carroceria', 'Ar-condicionado',
  'Óleos e fluidos', 'Correias', 'Rolamentos', 'Escapamento', 'Outros',
]

const VAZIO = {
  codigo: '', codigo_original: '', codigo_fabricante: '', descricao: '', marca: '', categoria: '',
  aplicacao: '', localizacao: '', unidade: 'UN', custo: '', preco_venda: '', estoque_minimo: '',
  observacoes: '', ativo: true,
  ncm: '', altura_cm: '', largura_cm: '', comprimento_cm: '', peso_kg: '',
}

// Medidas e peso: vazio = não informado; aceita vírgula (12,5)
const MEDIDAS = ['altura_cm', 'largura_cm', 'comprimento_cm', 'peso_kg']
const paraTela = (v) => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','))

export default function ProdutoForm({ produto, produtos = [], recarregar, toasts, aoFechar, aoSalvar, sugestaoCodigo }) {
  const novo = !produto
  const [f, setF] = useState(() =>
    produto
      ? {
          ...VAZIO,
          ...Object.fromEntries(Object.entries(produto).map(([k, v]) => [k, v ?? ''])),
          custo: Number(produto.custo || 0).toFixed(2).replace('.', ','),
          preco_venda: Number(produto.preco_venda || 0).toFixed(2).replace('.', ','),
          estoque_minimo: String(produto.estoque_minimo ?? '').replace('.', ','),
          ncm: formatarNCM(produto.ncm),
          ...Object.fromEntries(MEDIDAS.map((k) => [k, paraTela(produto[k])])),
        }
      : { ...VAZIO, codigo: sugestaoCodigo || '' }
  )
  // % sobre o custo (markup): preço de venda = custo × (1 + % ÷ 100). Não é gravado: sai do custo e do preço.
  const [markup, setMarkup] = useState(() => {
    const c = Number(produto?.custo || 0), pv = Number(produto?.preco_venda || 0)
    return c > 0 && pv > 0 ? formatarPct((pv / c - 1) * 100) : ''
  })
  const [estoqueInicial, setEstoqueInicial] = useState('')
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  // Custo, % e preço de venda andam juntos
  const precoPeloMarkup = (custoTxt, pctTxt) => {
    const c = lerNumero(custoTxt), m = lerNumero(pctTxt)
    if (!(c >= 0) || !Number.isFinite(m) || String(pctTxt).trim() === '') return null
    return (Math.round(c * (1 + m / 100) * 100) / 100).toFixed(2).replace('.', ',')
  }
  function mudarCusto(e) {
    const custo = e.target.value
    const preco = precoPeloMarkup(custo, markup)
    setF({ ...f, custo, ...(preco !== null ? { preco_venda: preco } : {}) })
  }
  function mudarMarkup(e) {
    const pct = e.target.value
    setMarkup(pct)
    const preco = precoPeloMarkup(f.custo, pct)
    if (preco !== null) setF({ ...f, preco_venda: preco })
  }
  function mudarPreco(e) {
    const preco_venda = e.target.value
    setF({ ...f, preco_venda })
    const c = lerNumero(f.custo), pv = lerNumero(preco_venda)
    if (c > 0 && pv >= 0) setMarkup(formatarPct((pv / c - 1) * 100))
  }
  const custoNum = lerNumero(f.custo), precoNum = lerNumero(f.preco_venda)
  const margemVenda = precoNum > 0 && custoNum >= 0 ? (precoNum - custoNum) / precoNum : null

  async function salvar(e) {
    e.preventDefault()
    const nums = {
      custo: lerNumero(f.custo),
      preco_venda: lerNumero(f.preco_venda),
      estoque_minimo: lerNumero(f.estoque_minimo),
    }
    if (Object.values(nums).some((n) => !Number.isFinite(n) || n < 0))
      return toasts.erro('Confira os valores de custo, preço e estoque mínimo.')
    const ncm = limparNCM(f.ncm)
    if (ncm && ncm.length !== 8) return toasts.erro('O NCM precisa ter 8 números (ex.: 8421.23.00).')
    const medidas = {}
    for (const k of MEDIDAS) {
      if (String(f[k]).trim() === '') { medidas[k] = null; continue }
      const n = lerNumero(f[k])
      if (!Number.isFinite(n) || n < 0) return toasts.erro('Confira as medidas e o peso (use números, ex.: 12,5).')
      medidas[k] = n
    }
    const ini = lerNumero(estoqueInicial)
    if (novo && (!Number.isFinite(ini) || ini < 0)) return toasts.erro('Estoque inicial inválido.')

    const txt = (v) => (String(v).trim() === '' ? null : String(v).trim())
    const dados = {
      codigo: f.codigo.trim().toUpperCase(),
      codigo_original: txt(f.codigo_original),
      codigo_fabricante: txt(f.codigo_fabricante),
      descricao: f.descricao.trim(),
      marca: txt(f.marca),
      categoria: txt(f.categoria),
      aplicacao: txt(f.aplicacao),
      localizacao: txt(f.localizacao),
      unidade: f.unidade.trim().toUpperCase() || 'UN',
      observacoes: txt(f.observacoes),
      ativo: f.ativo,
      ncm: ncm || null,
      ...medidas,
      ...nums,
    }

    setSalvando(true)
    if (novo) {
      const { data, error } = await supabase.from('produtos').insert(dados).select('id').single()
      if (error) { setSalvando(false); return toasts.erro(mensagemErro(error)) }
      if (ini > 0) {
        const r = await supabase.from('movimentacoes').insert({
          produto_id: data.id, tipo: 'entrada', quantidade: ini, observacao: 'Estoque inicial',
        })
        if (r.error) toasts.erro('Peça criada, mas o estoque inicial falhou: ' + mensagemErro(r.error))
      }
      toasts.ok('Peça cadastrada.')
    } else {
      const { error } = await supabase.from('produtos').update(dados).eq('id', produto.id)
      if (error) { setSalvando(false); return toasts.erro(mensagemErro(error)) }
      toasts.ok('Peça atualizada.')
    }
    setSalvando(false)
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir a peça ${produto.codigo}? Isso não pode ser desfeito.`)) return
    const { error } = await supabase.from('produtos').delete().eq('id', produto.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Peça excluída.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Nova peça' : `Editar ${produto.codigo}`} aoFechar={aoFechar} largo>
      <form onSubmit={salvar} className="form">
        <div className="linha-form tres">
          <label>Código interno *
            <input value={f.codigo} onChange={set('codigo')} required autoFocus={novo} className="mono" />
          </label>
          <label>Código original (montadora)
            <input value={f.codigo_original} onChange={set('codigo_original')} className="mono"
              placeholder="ex.: A6511800109" />
          </label>
          <label>Código do fabricante
            <input value={f.codigo_fabricante} onChange={set('codigo_fabricante')} className="mono"
              placeholder="ex.: Mann W 712/80" />
          </label>
        </div>

        <label>Descrição *
          <input value={f.descricao} onChange={set('descricao')} required
            placeholder="ex.: Filtro de óleo lubrificante" />
        </label>

        <label>Aplicação (veículos) — um por linha
          <textarea rows={4} value={f.aplicacao} onChange={set('aplicacao')}
            placeholder={'ex.:\nSprinter 415/515 CDI 2012+\nVolare W9\nMaster 2.3'} />
        </label>

        <div className="linha-form tres">
          <label>Marca
            <input value={f.marca} onChange={set('marca')} placeholder="Bosch, Mann, Fras-le…" />
          </label>
          <label>Categoria
            <input value={f.categoria} onChange={set('categoria')} list="categorias" />
            <datalist id="categorias">
              {CATEGORIAS.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <label>Localização
            <input value={f.localizacao} onChange={set('localizacao')} placeholder="Prateleira B3" />
          </label>
        </div>

        <div className="linha-form quatro">
          <label>Custo (R$)
            <input inputMode="decimal" value={f.custo} onChange={mudarCusto} placeholder="0,00" />
          </label>
          <label>% sobre o custo
            <input inputMode="decimal" value={markup} onChange={mudarMarkup} placeholder="ex.: 80" />
          </label>
          <label>Preço de venda (R$)
            <input inputMode="decimal" value={f.preco_venda} onChange={mudarPreco} placeholder="0,00" />
            {margemVenda !== null && <small className={'dica-campo' + (margemVenda < 0 ? ' txt-erro' : '')}>margem sobre a venda: {formatarPct(margemVenda * 100)}%</small>}
          </label>
          <label>Unidade
            <input value={f.unidade} onChange={set('unidade')} list="unidades" />
            <datalist id="unidades">
              {['UN', 'PC', 'JG', 'KIT', 'PAR', 'L', 'M', 'KG', 'CX'].map((u) => <option key={u} value={u} />)}
            </datalist>
          </label>
        </div>

        <div className="linha-form quatro">
          <label>Estoque mínimo
            <input inputMode="decimal" value={f.estoque_minimo} onChange={set('estoque_minimo')} placeholder="0" />
          </label>
          {novo && (
            <label>Estoque inicial (que já tem)
              <input inputMode="decimal" value={estoqueInicial}
                onChange={(e) => setEstoqueInicial(e.target.value)} placeholder="0" />
            </label>
          )}
        </div>

        <fieldset className="grupo">
          <legend>Fiscal e medidas</legend>
          <label className="estreito">NCM (classificação fiscal)
            <input value={f.ncm} onChange={(e) => setF({ ...f, ncm: formatarNCM(e.target.value) })}
              className="mono" inputMode="numeric" placeholder="0000.00.00" />
          </label>
          <div className="linha-form quatro">
            <label>Altura (cm)
              <input inputMode="decimal" value={f.altura_cm} onChange={set('altura_cm')} placeholder="0" />
            </label>
            <label>Largura (cm)
              <input inputMode="decimal" value={f.largura_cm} onChange={set('largura_cm')} placeholder="0" />
            </label>
            <label>Comprimento (cm)
              <input inputMode="decimal" value={f.comprimento_cm} onChange={set('comprimento_cm')} placeholder="0" />
            </label>
            <label>Peso (kg)
              <input inputMode="decimal" value={f.peso_kg} onChange={set('peso_kg')} placeholder="0,000" />
            </label>
          </div>
        </fieldset>

        <label>Observações
          <textarea rows={2} value={f.observacoes} onChange={set('observacoes')} />
        </label>

        {!novo && (
          <label className="check">
            <input type="checkbox" checked={f.ativo} onChange={set('ativo')} />
            Peça ativa (desmarque para esconder sem apagar o histórico)
          </label>
        )}

        {!novo && (
          <ProdutoExtras produto={produto} produtos={produtos} admin toasts={toasts} recarregar={recarregar} />
        )}

        <div className="acoes-form">
          {!novo && <button type="button" className="btn perigo" onClick={excluir}>Excluir</button>}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}
