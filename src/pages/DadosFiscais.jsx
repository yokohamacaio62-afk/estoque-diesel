/*
 * DadosFiscais.jsx
 * ================
 * DADOS FISCAIS DA LOJA (só administrador) — o que vai como EMITENTE em toda nota fiscal:
 * CNPJ, inscrição estadual, regime (Simples Nacional), endereço com o código do município (IBGE),
 * série e próximo número da NFC-e e da NF-e, ambiente (homologação = teste / produção = vale),
 * CSOSN padrão, CST de PIS/COFINS e o texto obrigatório do Simples.
 * Embaixo: "Fiscal das peças por planilha" — baixa a planilha com todas as peças (código, NCM, CEST,
 * CSOSN, CFOP, origem), o financeiro preenche e ela volta atualizando tudo de uma vez.
 *
 * O CERTIFICADO DIGITAL (A1) e o CSC NÃO ficam aqui: vão só no painel do serviço de emissão (V31).
 * Banco: supabase/migrations/20261228010000_v30_base_fiscal.sql · regras da nota: lib/notaFiscal.js
 */
import { useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../lib/supabase.js'
import CampoCNPJ from '../components/CampoCNPJ.jsx'
import CamposEndereco from '../components/CamposEndereco.jsx'
import { contatoEEnderecoDaEmpresa, formatarCEP, formatarCNPJ, limparCEP, limparCNPJ } from '../lib/documentos.js'
import { baixarArquivo, gerarCSV, lerCSV } from '../lib/arquivos.js'
import { textoOuNulo, plural } from '../lib/formatos.js'
import { CSOSNS, lerPlanilhaFiscal } from '../lib/notaFiscal.js'
import { atualizarFiscalPecas, lerEmpresaFiscal, salvarEmpresaFiscal } from '../lib/api/fiscal.js'
import Carregando from '../components/ui/Carregando.jsx'

const REGIMES = [
  { valor: '1', texto: 'Simples Nacional' },
  { valor: '4', texto: 'MEI' },
  { valor: '2', texto: 'Simples Nacional — excesso de sublimite' },
  { valor: '3', texto: 'Regime normal (Lucro Presumido/Real)' },
]

// número inteiro positivo digitado (vazio = null; inválido = NaN)
const lerInteiro = (texto) => {
  const t = String(texto ?? '').trim()
  if (!t) return null
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : NaN
}

const paraFormulario = (e) => ({
  razao_social: e?.razao_social ?? '',
  nome_fantasia: e?.nome_fantasia ?? '',
  cnpj: e?.cnpj ? formatarCNPJ(e.cnpj) : '',
  ie: e?.ie ?? '',
  crt: String(e?.crt ?? 1),
  cep: formatarCEP(e?.cep),
  logradouro: e?.logradouro ?? '',
  numero: e?.numero ?? '',
  complemento: e?.complemento ?? '',
  bairro: e?.bairro ?? '',
  cidade: e?.municipio ?? '',
  uf: e?.uf ?? '',
  codigo_municipio: e?.codigo_municipio ?? '',
  telefone: e?.telefone ?? '',
  email: e?.email ?? '',
  serie_nfce: String(e?.serie_nfce ?? 1),
  proximo_numero_nfce: e?.proximo_numero_nfce ? String(e.proximo_numero_nfce) : '',
  serie_nfe: String(e?.serie_nfe ?? 1),
  proximo_numero_nfe: e?.proximo_numero_nfe ? String(e.proximo_numero_nfe) : '',
  ambiente: e?.ambiente ?? 'homologacao',
  csosn_padrao: e?.csosn_padrao ?? '102',
  pis_cofins_cst: e?.pis_cofins_cst ?? '49',
  informacoes_complementares: e?.informacoes_complementares ?? '',
})

export default function DadosFiscais({ toasts, produtos = [], carregarProdutos }) {
  const [formulario, setFormulario] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setFormulario((a) => ({ ...a, [k]: e.target.value }))

  useEffect(() => {
    lerEmpresaFiscal().then(({ data, error }) => {
      if (error) toasts.erro(mensagemErro(error))
      setFormulario(paraFormulario(data))
    })
  }, [toasts])

  async function salvar(evento) {
    evento.preventDefault()
    const f = formulario
    const cnpj = limparCNPJ(f.cnpj)
    if (cnpj && cnpj.length !== 14) return toasts.erro('O CNPJ precisa ter 14 números.')
    const ie = f.ie.trim().toUpperCase() === 'ISENTO' ? 'ISENTO' : f.ie.replace(/\D/g, '')
    const numeros = {
      serie_nfce: lerInteiro(f.serie_nfce) ?? 1,
      serie_nfe: lerInteiro(f.serie_nfe) ?? 1,
      proximo_numero_nfce: lerInteiro(f.proximo_numero_nfce),
      proximo_numero_nfe: lerInteiro(f.proximo_numero_nfe),
    }
    if (Object.values(numeros).some(Number.isNaN)) return toasts.erro('Série e número: só números inteiros.')
    if (numeros.serie_nfce > 999 || numeros.serie_nfe > 999) return toasts.erro('A série vai de 1 a 999.')
    if (!/^\d{2}$/.test(f.pis_cofins_cst)) return toasts.erro('O CST de PIS/COFINS tem 2 números (ex.: 49).')
    if (f.ambiente === 'producao' && !confirm('Ambiente PRODUÇÃO: as notas passam a valer de verdade. Confirmar?'))
      return
    setSalvando(true)
    const { data, error } = await salvarEmpresaFiscal({
      razao_social: textoOuNulo(f.razao_social),
      nome_fantasia: textoOuNulo(f.nome_fantasia),
      cnpj: cnpj || null,
      ie: ie || null,
      crt: Number(f.crt),
      cep: limparCEP(f.cep) || null,
      logradouro: textoOuNulo(f.logradouro),
      numero: textoOuNulo(f.numero),
      complemento: textoOuNulo(f.complemento),
      bairro: textoOuNulo(f.bairro),
      municipio: textoOuNulo(f.cidade),
      uf: textoOuNulo(f.uf),
      codigo_municipio: textoOuNulo(f.codigo_municipio),
      telefone: textoOuNulo(f.telefone),
      email: textoOuNulo(f.email),
      ...numeros,
      ambiente: f.ambiente,
      csosn_padrao: f.csosn_padrao,
      pis_cofins_cst: f.pis_cofins_cst,
      informacoes_complementares: f.informacoes_complementares.trim(),
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    setFormulario(paraFormulario(data))
    toasts.ok('Dados fiscais da loja salvos.')
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Dados fiscais da loja</h1>
        </div>
      </header>

      <div className="caixa-info">
        Peça estes dados para o financeiro (Adriele). Estão no cadastro da Trillenium e no cartão CNPJ.{' '}
        <b>O certificado digital e o CSC não ficam aqui</b>: eles vão só no painel do serviço de emissão, cadastrados
        pela própria empresa. Nunca mande esses dados por mensagem.
      </div>

      {!formulario ? (
        <Carregando />
      ) : (
        <form className="form card" onSubmit={salvar}>
          <fieldset className="grupo">
            <legend>Empresa</legend>
            <div className="linha-form">
              <CampoCNPJ
                valor={formulario.cnpj}
                toasts={toasts}
                aoMudar={(v) => setFormulario((a) => ({ ...a, cnpj: v }))}
                aoAchar={(empresa) =>
                  setFormulario((a) => ({
                    ...a,
                    razao_social: empresa.razao_social || a.razao_social,
                    nome_fantasia: empresa.nome_fantasia || a.nome_fantasia,
                    ...contatoEEnderecoDaEmpresa(a, empresa),
                  }))
                }
              />
              <label>
                Inscrição estadual (IE)
                <input value={formulario.ie} onChange={set('ie')} inputMode="numeric" placeholder="só os números" />
              </label>
            </div>
            <div className="linha-form">
              <label>
                Razão social
                <input value={formulario.razao_social} onChange={set('razao_social')} />
              </label>
              <label>
                Nome fantasia
                <input value={formulario.nome_fantasia} onChange={set('nome_fantasia')} />
              </label>
            </div>
            <div className="linha-form tres">
              <label>
                Regime tributário
                <select value={formulario.crt} onChange={set('crt')}>
                  {REGIMES.map((r) => (
                    <option key={r.valor} value={r.valor}>
                      {r.texto}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Telefone
                <input value={formulario.telefone} onChange={set('telefone')} />
              </label>
              <label>
                E-mail
                <input type="email" value={formulario.email} onChange={set('email')} />
              </label>
            </div>
          </fieldset>

          <CamposEndereco formulario={formulario} setFormulario={setFormulario} toasts={toasts} comPais={false} />

          <fieldset className="grupo">
            <legend>Numeração das notas</legend>
            <p className="dica">
              Quem numera as notas é a <b>Focus NFe</b>. No dia da troca, anote aqui o seguinte ao ÚLTIMO número que a
              Trillenium emitiu em cada série e coloque os mesmos números no painel da Focus (Minhas empresas), antes da
              primeira nota de produção (a numeração não pode repetir nem pular).
            </p>
            <div className="linha-form quatro">
              <label>
                Série da NFC-e
                <input inputMode="numeric" value={formulario.serie_nfce} onChange={set('serie_nfce')} />
              </label>
              <label>
                Próximo nº da NFC-e
                <input
                  inputMode="numeric"
                  value={formulario.proximo_numero_nfce}
                  onChange={set('proximo_numero_nfce')}
                  placeholder="ex.: 15001"
                />
              </label>
              <label>
                Série da NF-e
                <input inputMode="numeric" value={formulario.serie_nfe} onChange={set('serie_nfe')} />
              </label>
              <label>
                Próximo nº da NF-e
                <input
                  inputMode="numeric"
                  value={formulario.proximo_numero_nfe}
                  onChange={set('proximo_numero_nfe')}
                  placeholder="ex.: 3201"
                />
              </label>
            </div>
            <label className="estreito">
              Ambiente
              <select value={formulario.ambiente} onChange={set('ambiente')}>
                <option value="homologacao">Homologação (teste, sem valor fiscal)</option>
                <option value="producao">Produção (nota de verdade)</option>
              </select>
            </label>
          </fieldset>

          <fieldset className="grupo">
            <legend>Impostos padrão (confirmar com o financeiro)</legend>
            <div className="linha-form">
              <label>
                CSOSN padrão (peça sem CSOSN próprio)
                <select value={formulario.csosn_padrao} onChange={set('csosn_padrao')}>
                  {CSOSNS.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.texto}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                CST de PIS e COFINS
                <input
                  className="mono"
                  inputMode="numeric"
                  maxLength={2}
                  value={formulario.pis_cofins_cst}
                  onChange={set('pis_cofins_cst')}
                />
              </label>
            </div>
            <label>
              Informações complementares (saem em toda nota)
              <textarea
                rows={3}
                value={formulario.informacoes_complementares}
                onChange={set('informacoes_complementares')}
              />
            </label>
          </fieldset>

          <div className="acoes-form">
            <span className="espaco" />
            <button className="btn primario" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar dados fiscais'}
            </button>
          </div>
        </form>
      )}

      <FiscalDasPecas produtos={produtos} toasts={toasts} carregarProdutos={carregarProdutos} />
    </section>
  )
}

// ------------------------------------------------------------ fiscal das peças por planilha

function FiscalDasPecas({ produtos, toasts, carregarProdutos }) {
  const [previa, setPrevia] = useState(null) // { itens, erros, arquivo }
  const [enviando, setEnviando] = useState(false)

  const contagem = useMemo(() => {
    const ativas = produtos.filter((p) => p.ativo !== false)
    return {
      total: ativas.length,
      semNCM: ativas.filter((p) => String(p.ncm || '').replace(/\D/g, '').length !== 8).length,
      comST: ativas.filter((p) => ['201', '202', '203', '500'].includes(p.csosn)).length,
      stSemCEST: ativas.filter((p) => ['201', '202', '203', '500'].includes(p.csosn) && !p.cest).length,
    }
  }, [produtos])

  function baixarPlanilha() {
    const colunas = [
      { titulo: 'codigo', valor: (p) => p.codigo },
      { titulo: 'descricao', valor: (p) => p.descricao },
      { titulo: 'ncm', valor: (p) => p.ncm || '' },
      { titulo: 'cest', valor: (p) => p.cest || '' },
      { titulo: 'csosn', valor: (p) => p.csosn || '' },
      { titulo: 'cfop', valor: (p) => p.cfop_venda || '' },
      { titulo: 'origem', valor: (p) => p.origem ?? 0 },
    ]
    const lista = [...produtos].filter((p) => p.ativo !== false).sort((a, b) => a.codigo.localeCompare(b.codigo))
    baixarArquivo(gerarCSV(lista, colunas), 'fiscal-das-pecas.csv')
  }

  async function lerArquivo(evento) {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    const { itens, erros } = lerPlanilhaFiscal(lerCSV(await arquivo.text()))
    setPrevia({ itens, erros, arquivo: arquivo.name })
  }

  async function enviar() {
    setEnviando(true)
    const { data, error } = await atualizarFiscalPecas(previa.itens)
    setEnviando(false)
    if (error) return toasts.erro(mensagemErro(error))
    const faltam = data?.nao_encontradas || []
    toasts.ok(
      `${plural(data?.atualizadas ?? 0, 'peça atualizada', 'peças atualizadas')}.` +
        (faltam.length
          ? ` Não achei ${plural(faltam.length, 'código', 'códigos')}: ${faltam.slice(0, 8).join(', ')}`
          : ''),
    )
    setPrevia(null)
    carregarProdutos?.()
  }

  return (
    <div className="card mt">
      <h2 className="titulo-secao">Fiscal das peças por planilha</h2>
      <p className="dica">
        {plural(contagem.total, 'peça ativa', 'peças ativas')} · <b>{contagem.semNCM}</b> sem NCM · {contagem.comST} com
        substituição tributária ({contagem.stSemCEST} sem CEST). Sem NCM a nota não sai.
      </p>
      <ol className="dica">
        <li>Baixe a planilha: vem com todas as peças e o que já está preenchido.</li>
        <li>
          O financeiro preenche NCM, CEST, CSOSN, CFOP (vazio = automático) e origem, ou exporte da Trillenium com as
          colunas <span className="mono">codigo;ncm;cest;csosn;cfop;origem</span>.
        </li>
        <li>Envie o arquivo (.csv) aqui. Campo vazio não apaga o que já existe.</li>
      </ol>
      <div className="acoes-form">
        <button type="button" className="btn" onClick={baixarPlanilha}>
          Baixar planilha das peças
        </button>
        <label className="btn">
          Enviar planilha preenchida
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={lerArquivo} />
        </label>
      </div>
      {previa && (
        <div className="previa-import">
          <p>
            <b>{previa.arquivo}</b>: {plural(previa.itens.length, 'linha pronta', 'linhas prontas')}
            {previa.erros.length ? `, ${plural(previa.erros.length, 'com problema', 'com problema')}` : ''}.
          </p>
          {previa.erros.length > 0 && (
            <ul className="caixa-erro lista-pendencias">
              {previa.erros.slice(0, 15).map((erro) => (
                <li key={erro}>{erro}</li>
              ))}
              {previa.erros.length > 15 && <li>… e mais {previa.erros.length - 15}.</li>}
            </ul>
          )}
          <div className="acoes-form">
            <button type="button" className="btn" onClick={() => setPrevia(null)}>
              Cancelar
            </button>
            <span className="espaco" />
            <button type="button" className="btn primario" disabled={enviando || !previa.itens.length} onClick={enviar}>
              {enviando ? 'Atualizando…' : `Atualizar ${plural(previa.itens.length, 'peça', 'peças')}`}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
