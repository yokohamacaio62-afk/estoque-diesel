/*
 * Fornecedores.jsx
 * ================
 * FORNECEDORES (só admin): cadastro e lista das peças de cada um.
 * - linkWhatsApp(): monta o link wa.me (acrescenta 55 se o número não tiver DDI).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../supabase.js'
import Modal from '../components/Modal.jsx'
import { moeda, normalizar, qtd } from '../util.js'

const txt = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim())
export const linkWhatsApp = (numero, texto = '') => {
  let n = String(numero || '').replace(/\D/g, '')
  if (!n) return null
  if (n.length <= 11) n = '55' + n
  return `https://wa.me/${n}${texto ? '?text=' + encodeURIComponent(texto) : ''}`
}

export default function Fornecedores({ toasts, produtos }) {
  const [lista, setLista] = useState(null)
  const [vinculos, setVinculos] = useState([])
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState(null)

  const carregar = useCallback(async () => {
    try {
      const [f, v] = await Promise.all([
        buscarTudo(() => supabase.from('fornecedores').select('*').order('nome')),
        buscarTudo(() => supabase.from('produto_fornecedores').select('*')),
      ])
      setLista(f); setVinculos(v)
    } catch (e) { toasts.erro(mensagemErro(e)); setLista([]) }
  }, [toasts])
  useEffect(() => { carregar() }, [carregar])

  const qtdPecas = useMemo(() => vinculos.reduce((m, v) => ({ ...m, [v.fornecedor_id]: (m[v.fornecedor_id] || 0) + 1 }), {}), [vinculos])
  const filtrados = (lista || []).filter((f) => normalizar([f.nome, f.cnpj, f.contato, f.cidade].join(' ')).includes(normalizar(busca).trim()))

  return (
    <section>
      <header className="topo-pagina">
        <div><h1>Fornecedores</h1><p className="sub-titulo">Quem vende cada peça para a loja</p></div>
        <div className="botoes-topo"><button className="btn primario" onClick={() => setEditando('novo')}>+ Novo fornecedor</button></div>
      </header>
      <div className="filtros">
        <input className="busca" type="search" placeholder="Buscar fornecedor…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {!lista ? <p>Carregando…</p> : filtrados.length === 0 ? (
        <div className="vazio">{lista.length ? 'Nenhum fornecedor encontrado.' : 'Nenhum fornecedor cadastrado ainda.'}</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Fornecedor</th><th>Contato</th><th>Prazo</th><th className="num">Peças</th><th></th></tr></thead>
            <tbody>
              {filtrados.map((f) => (
                <tr key={f.id} className={!f.ativo ? 'inativo' : ''}>
                  <td data-r="Fornecedor" className="col-desc"><strong>{f.nome}</strong><small className="sub">{[f.cnpj, f.cidade].filter(Boolean).join(' · ')}</small></td>
                  <td data-r="Contato">
                    {f.contato}
                    <small className="sub">
                      {f.whatsapp ? <a href={linkWhatsApp(f.whatsapp)} target="_blank" rel="noreferrer">WhatsApp {f.whatsapp}</a> : f.telefone}
                    </small>
                  </td>
                  <td data-r="Prazo">{f.prazo_entrega_dias != null ? `${f.prazo_entrega_dias} dias` : '—'}</td>
                  <td data-r="Peças" className="num">{qtdPecas[f.id] || 0}</td>
                  <td className="acoes"><button className="btn mini" onClick={() => setEditando(f)}>Abrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && (
        <FornecedorForm fornecedor={editando === 'novo' ? null : editando} produtos={produtos}
          vinculos={vinculos.filter((v) => editando !== 'novo' && v.fornecedor_id === editando.id)}
          toasts={toasts} aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar() }} />
      )}
    </section>
  )
}

function FornecedorForm({ fornecedor, produtos, vinculos, toasts, aoFechar, aoSalvar }) {
  const novo = !fornecedor
  const [f, setF] = useState(() => ({
    nome: '', cnpj: '', contato: '', telefone: '', whatsapp: '', email: '', cidade: '', prazo_entrega_dias: '', observacoes: '', ativo: true,
    ...Object.fromEntries(Object.entries(fornecedor || {}).map(([k, v]) => [k, v ?? ''])),
  }))
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  async function salvar(e) {
    e.preventDefault()
    const prazo = String(f.prazo_entrega_dias).trim() === '' ? null : parseInt(f.prazo_entrega_dias, 10)
    if (prazo !== null && (!Number.isFinite(prazo) || prazo < 0)) return toasts.erro('Prazo inválido.')
    setSalvando(true)
    const dados = {
      nome: f.nome.trim(), cnpj: txt(f.cnpj), contato: txt(f.contato), telefone: txt(f.telefone), whatsapp: txt(f.whatsapp),
      email: txt(f.email), cidade: txt(f.cidade), prazo_entrega_dias: prazo, observacoes: txt(f.observacoes), ativo: f.ativo,
    }
    const { error } = novo
      ? await supabase.from('fornecedores').insert(dados)
      : await supabase.from('fornecedores').update(dados).eq('id', fornecedor.id)
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(novo ? 'Fornecedor cadastrado.' : 'Fornecedor atualizado.')
    aoSalvar()
  }

  async function excluir() {
    if (!confirm(`Excluir ${fornecedor.nome}? Os vínculos com peças também serão removidos.`)) return
    const { error } = await supabase.from('fornecedores').delete().eq('id', fornecedor.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Fornecedor excluído.')
    aoSalvar()
  }

  return (
    <Modal titulo={novo ? 'Novo fornecedor' : fornecedor.nome} aoFechar={aoFechar} largo>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>Nome *<input value={f.nome} onChange={set('nome')} required autoFocus={novo} /></label>
          <label>CNPJ<input value={f.cnpj} onChange={set('cnpj')} /></label>
        </div>
        <div className="linha-form tres">
          <label>Vendedor / contato<input value={f.contato} onChange={set('contato')} /></label>
          <label>Telefone<input value={f.telefone} onChange={set('telefone')} /></label>
          <label>WhatsApp<input value={f.whatsapp} onChange={set('whatsapp')} placeholder="(11) 99999-9999" /></label>
        </div>
        <div className="linha-form tres">
          <label>E-mail<input type="email" value={f.email} onChange={set('email')} /></label>
          <label>Cidade<input value={f.cidade} onChange={set('cidade')} /></label>
          <label>Prazo de entrega (dias)<input inputMode="numeric" value={f.prazo_entrega_dias} onChange={set('prazo_entrega_dias')} /></label>
        </div>
        <label>Observações<input value={f.observacoes} onChange={set('observacoes')} placeholder="pedido mínimo, condição de pagamento…" /></label>
        {!novo && <label className="check"><input type="checkbox" checked={f.ativo} onChange={set('ativo')} /> Fornecedor ativo</label>}

        {!novo && (
          <>
            <h3 className="titulo-secao">Peças deste fornecedor ({vinculos.length})</h3>
            {vinculos.length === 0 ? (
              <p className="dica">Para ligar peças a este fornecedor, abra a peça em <b>Peças › Editar</b>, seção <b>Fornecedores</b>.</p>
            ) : (
              <div className="tabela-rolagem">
                <table className="tabela compacta">
                  <thead><tr><th>Peça</th><th>Cód. no fornecedor</th><th className="num">Custo</th><th className="num">Estoque</th></tr></thead>
                  <tbody>
                    {vinculos.map((v) => {
                      const p = porId[v.produto_id]
                      return (
                        <tr key={v.produto_id}>
                          <td><span className="codigo">{p?.codigo}</span> {p?.descricao} {v.preferencial && <span className="tag entrada">preferencial</span>}</td>
                          <td className="mono">{v.codigo_fornecedor}</td>
                          <td className="num">{v.custo != null ? moeda(v.custo) : '—'}</td>
                          <td className="num">{p ? qtd(p.estoque) : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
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
