/*
 * Fornecedores.jsx
 * ================
 * FORNECEDORES (só admin): cadastro e lista das peças de cada um.
 * - linkWhatsApp(): monta o link wa.me (acrescenta 55 se o número não tiver DDI).
 * - CNPJ (v23): ao digitar os 14 números (ou "Buscar CNPJ"), preenche razão social, telefone, e-mail e o
 *   endereço completo pela Receita (components/CampoCNPJ.jsx). O CEP também busca a rua (CamposEndereco.jsx).
 * - Garantia (v27): o que o fornecedor exige na nota de garantia (Destacar ICMS, Incluir despesas no ICMS/IPI).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../lib/supabase.js'
import Modal from '../components/ui/Modal.jsx'
import RodapeForm from '../components/ui/RodapeForm.jsx'
import CampoCNPJ from '../components/CampoCNPJ.jsx'
import CamposEndereco from '../components/CamposEndereco.jsx'
import { moeda, plural, qtd, textoOuNulo } from '../lib/formatos.js'
import { normalizar } from '../lib/busca.js'
import { linkWhatsApp, limparCEP, formatarCEP, contatoEEnderecoDaEmpresa } from '../lib/documentos.js'
import { alterarFornecedor, criarFornecedor, excluirFornecedor, listarFornecedores } from '../lib/api/fornecedores.js'
import { listarVinculosPecaFornecedor } from '../lib/api/pecas.js'
import { useFormulario } from '../lib/formulario.js'
import Carregando from '../components/ui/Carregando.jsx'
import { linhaClicavel } from '../lib/linhaClicavel.js'

export default function Fornecedores({ toasts, produtos }) {
  const [lista, setLista] = useState(null)
  const [vinculos, setVinculos] = useState([])
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState(null)

  const carregar = useCallback(async () => {
    try {
      const [fornecedoresLista, vinculosLista] = await Promise.all([
        listarFornecedores(),
        listarVinculosPecaFornecedor(),
      ])
      setLista(fornecedoresLista)
      setVinculos(vinculosLista)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setLista([])
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  const qtdPecas = useMemo(
    () => vinculos.reduce((m, v) => ({ ...m, [v.fornecedor_id]: (m[v.fornecedor_id] || 0) + 1 }), {}),
    [vinculos],
  )
  const filtrados = (lista || []).filter((f) =>
    normalizar([f.nome, f.cnpj, f.contato, f.cidade].join(' ')).includes(normalizar(busca).trim()),
  )

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Fornecedores</h1>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setEditando('novo')}>
            + Novo fornecedor
          </button>
        </div>
      </header>
      <div className="filtros">
        <input
          className="busca"
          type="search"
          placeholder="Buscar fornecedor…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>
      {!lista ? (
        <Carregando />
      ) : filtrados.length === 0 ? (
        <div className="vazio">
          {lista.length
            ? 'Nenhum fornecedor encontrado.'
            : 'Nenhum fornecedor cadastrado ainda. Use + Novo fornecedor.'}
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Fornecedor</th>
                <th>Contato</th>
                <th>Prazo</th>
                <th className="num">Peças</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((fornecedor) => (
                <tr
                  key={fornecedor.id}
                  {...linhaClicavel(() => setEditando(fornecedor), !fornecedor.ativo ? 'inativo' : '')}
                >
                  <td data-r="Fornecedor" className="col-desc">
                    <strong>{fornecedor.nome}</strong>
                    <small className="sub">
                      {[fornecedor.cnpj, [fornecedor.cidade, fornecedor.uf].filter(Boolean).join(' - ')]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </td>
                  <td data-r="Contato">
                    {fornecedor.contato}
                    <small className="sub">
                      {fornecedor.whatsapp ? (
                        <a href={linkWhatsApp(fornecedor.whatsapp)} target="_blank" rel="noreferrer">
                          WhatsApp {fornecedor.whatsapp}
                        </a>
                      ) : (
                        fornecedor.telefone
                      )}
                    </small>
                  </td>
                  <td data-r="Prazo">
                    {fornecedor.prazo_entrega_dias != null ? plural(fornecedor.prazo_entrega_dias, 'dia', 'dias') : '—'}
                  </td>
                  <td data-r="Peças" className="num">
                    {qtdPecas[fornecedor.id] || 0}
                  </td>
                  <td className="acoes">
                    <button className="btn mini" onClick={() => setEditando(fornecedor)}>
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && (
        <FornecedorForm
          fornecedor={editando === 'novo' ? null : editando}
          produtos={produtos}
          vinculos={vinculos.filter((v) => editando !== 'novo' && v.fornecedor_id === editando.id)}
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

function FornecedorForm({ fornecedor, produtos, vinculos, toasts, aoFechar, aoSalvar }) {
  const novo = !fornecedor
  const [formulario, setFormulario, set] = useFormulario(() => ({
    nome: '',
    cnpj: '',
    contato: '',
    telefone: '',
    whatsapp: '',
    email: '',
    cidade: '',
    prazo_entrega_dias: '',
    observacoes: '',
    ativo: true,
    garantia_destacar_icms: false,
    garantia_incluir_despesas: false,
    razao_social: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    uf: '',
    codigo_municipio: '',
    ...Object.fromEntries(Object.entries(fornecedor || {}).map(([k, v]) => [k, v ?? ''])),
    cep: formatarCEP(fornecedor?.cep),
  }))
  // CNPJ achado na Receita: razão social e endereço sempre; nome, telefone e e-mail só se estiverem vazios
  const preencher = (empresa) =>
    setFormulario((atual) => ({
      ...atual,
      nome: atual.nome.trim() ? atual.nome : empresa.nome_fantasia || empresa.razao_social,
      razao_social: empresa.razao_social || atual.razao_social,
      ...contatoEEnderecoDaEmpresa(atual, empresa),
    }))
  const [salvando, setSalvando] = useState(false)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  async function salvar(evento) {
    evento.preventDefault()
    const prazo =
      String(formulario.prazo_entrega_dias).trim() === '' ? null : parseInt(formulario.prazo_entrega_dias, 10)
    if (prazo !== null && (!Number.isFinite(prazo) || prazo < 0)) return toasts.erro('Prazo inválido.')
    setSalvando(true)
    const dados = {
      nome: formulario.nome.trim(),
      cnpj: textoOuNulo(formulario.cnpj),
      contato: textoOuNulo(formulario.contato),
      telefone: textoOuNulo(formulario.telefone),
      whatsapp: textoOuNulo(formulario.whatsapp),
      email: textoOuNulo(formulario.email),
      cidade: textoOuNulo(formulario.cidade),
      prazo_entrega_dias: prazo,
      observacoes: textoOuNulo(formulario.observacoes),
      ativo: formulario.ativo,
      garantia_destacar_icms: !!formulario.garantia_destacar_icms,
      garantia_incluir_despesas: !!formulario.garantia_incluir_despesas,
      razao_social: textoOuNulo(formulario.razao_social),
      cep: limparCEP(formulario.cep) || null,
      logradouro: textoOuNulo(formulario.logradouro),
      numero: textoOuNulo(formulario.numero),
      complemento: textoOuNulo(formulario.complemento),
      bairro: textoOuNulo(formulario.bairro),
      uf: textoOuNulo(formulario.uf),
      codigo_municipio: textoOuNulo(formulario.codigo_municipio),
    }
    const { error } = novo ? await criarFornecedor(dados) : await alterarFornecedor(fornecedor.id, dados)
    setSalvando(false)
    if (error)
      return toasts.erro(
        /razao_social|logradouro|schema cache/i.test(error.message || '')
          ? 'O banco ainda não tem o endereço do fornecedor: falta aplicar a atualização v23 (npx supabase db push).'
          : mensagemErro(error),
      )
    toasts.ok(novo ? 'Fornecedor cadastrado.' : 'Fornecedor atualizado.')
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir ${fornecedor.nome}? Os vínculos com peças também serão removidos.`)) return
    const { error } = await excluirFornecedor(fornecedor.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Fornecedor excluído.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Novo fornecedor' : fornecedor.nome} aoFechar={aoFechar} largo>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <CampoCNPJ
            valor={formulario.cnpj}
            toasts={toasts}
            autoFocus={novo}
            aoMudar={(v) => setFormulario((a) => ({ ...a, cnpj: v }))}
            aoAchar={preencher}
          />
          <label>
            Nome (como você chama) *<input value={formulario.nome} onChange={set('nome')} required />
          </label>
        </div>
        <label>
          Razão social
          <input
            value={formulario.razao_social}
            onChange={set('razao_social')}
            placeholder="vem da Receita ao buscar o CNPJ"
          />
        </label>
        <div className="linha-form tres">
          <label>
            Vendedor / contato
            <input value={formulario.contato} onChange={set('contato')} />
          </label>
          <label>
            Telefone
            <input value={formulario.telefone} onChange={set('telefone')} />
          </label>
          <label>
            WhatsApp
            <input value={formulario.whatsapp} onChange={set('whatsapp')} placeholder="(11) 99999-9999" />
          </label>
        </div>
        <div className="linha-form tres">
          <label>
            E-mail
            <input type="email" value={formulario.email} onChange={set('email')} />
          </label>
          <label>
            Prazo de entrega (dias)
            <input inputMode="numeric" value={formulario.prazo_entrega_dias} onChange={set('prazo_entrega_dias')} />
          </label>
        </div>
        <CamposEndereco formulario={formulario} setFormulario={setFormulario} toasts={toasts} comPais={false} />
        <label>
          Observações
          <input
            value={formulario.observacoes}
            onChange={set('observacoes')}
            placeholder="pedido mínimo, condição de pagamento…"
          />
        </label>
        <fieldset className="grupo">
          <legend>Na nota de garantia, este fornecedor exige</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={!!formulario.garantia_destacar_icms}
              onChange={set('garantia_destacar_icms')}
            />{' '}
            Destacar ICMS
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={!!formulario.garantia_incluir_despesas}
              onChange={set('garantia_incluir_despesas')}
            />{' '}
            Incluir despesas (frete, seguro, outras) no ICMS/IPI
          </label>
        </fieldset>
        {!novo && (
          <label className="check">
            <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} /> Fornecedor ativo
          </label>
        )}

        {!novo && (
          <>
            <h3 className="titulo-secao">Peças deste fornecedor ({vinculos.length})</h3>
            {vinculos.length === 0 ? (
              <p className="dica">
                Para ligar peças a este fornecedor, abra a peça em <b>Peças › Editar</b>, seção <b>Fornecedores</b>.
              </p>
            ) : (
              <div className="tabela-rolagem">
                <table className="tabela compacta">
                  <thead>
                    <tr>
                      <th>Peça</th>
                      <th>Cód. no fornecedor</th>
                      <th className="num">Custo</th>
                      <th className="num">Estoque</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vinculos.map((vinculo) => {
                      const produto = porId[vinculo.produto_id]
                      return (
                        <tr key={vinculo.produto_id}>
                          <td>
                            <span className="codigo">{produto?.codigo}</span> {produto?.descricao}{' '}
                            {vinculo.preferencial && <span className="tag entrada">preferencial</span>}
                          </td>
                          <td className="mono">{vinculo.codigo_fornecedor}</td>
                          <td className="num">{vinculo.custo != null ? moeda(vinculo.custo) : '—'}</td>
                          <td className="num">{produto ? qtd(produto.estoque) : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <RodapeForm salvando={salvando} aoCancelar={aoFechar} aoExcluir={!novo ? excluir : null} />
      </form>
    </Modal>
  )
}
