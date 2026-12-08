/*
 * App.jsx
 * =======
 * Estrutura principal do sistema: login, menu lateral e troca de telas.
 *
 * O QUE FICA AQUI
 * - PAGINAS: a lista do menu. Para criar uma tela nova: crie o arquivo em src/pages/,
 *   importe aqui em cima, acrescente um item em PAGINAS e uma linha em <main> lá embaixo.
 *   "soAdmin: true" esconde o item de quem não é administrador.
 *   "grupo" mostra um subtítulo no menu (ex.: GESTÃO) antes daquele item.
 * - Estado global: sessão de login, perfil do usuário, lista de PEÇAS (carregada uma vez
 *   e compartilhada com todas as telas) e a cotação que está sendo transformada em venda.
 * - props: tudo que é passado para as telas (perfil, admin, produtos, toasts, irPara…).
 *
 * IMPORTANTE: esconder um menu é só aparência. Quem realmente bloqueia o acesso são as
 * regras do banco (RLS) nos arquivos supabase/*.sql.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, configurado, buscarTudo, mensagemErro } from './supabase.js'
import Login from './pages/Login.jsx'
import Painel from './pages/Painel.jsx'
import Pecas from './pages/Pecas.jsx'
import Movimentacoes from './pages/Movimentacoes.jsx'
import Usuarios from './pages/Usuarios.jsx'
import Balcao from './pages/Balcao.jsx'
import Clientes from './pages/Clientes.jsx'
import Fornecedores from './pages/Fornecedores.jsx'
import Pedidos from './pages/Pedidos.jsx'
import Relatorios from './pages/Relatorios.jsx'
import Backup from './pages/Backup.jsx'
import Cotacoes from './pages/Cotacoes.jsx'
import Financeiro from './pages/Financeiro.jsx'
import ContasReceber from './pages/ContasReceber.jsx'
import Bancos from './pages/Bancos.jsx'
import MovForm from './components/MovForm.jsx'
import { Toasts, useToasts } from './components/Toasts.jsx'
import { estoqueBaixo } from './util.js'
import { LOJA } from './config.js'

// Itens do menu lateral, na ordem em que aparecem.
// id = nome interno da tela · titulo = texto do menu · icone = símbolo à esquerda
const PAGINAS = [
  { id: 'painel', titulo: 'Painel', icone: '◧' },
  { id: 'balcao', titulo: 'Balcão', icone: '$' },
  { id: 'cotacoes', titulo: 'Orçamentos', icone: '✎' },
  { id: 'pecas', titulo: 'Peças', icone: '⚙' },
  { id: 'clientes', titulo: 'Clientes', icone: '⛟' },
  { id: 'receber', titulo: 'Contas a receber', icone: '⇲' },
  { id: 'movimentacoes', titulo: 'Movimentações', icone: '⇅' },
  { id: 'financeiro', titulo: 'Financeiro', icone: '¤', soAdmin: true, grupo: 'Gestão' },
  { id: 'bancos', titulo: 'Bancos', icone: '▣', soAdmin: true },
  { id: 'pedidos', titulo: 'Pedidos de compra', icone: '⎘', soAdmin: true },
  { id: 'fornecedores', titulo: 'Fornecedores', icone: '⌂', soAdmin: true },
  { id: 'relatorios', titulo: 'Relatórios', icone: '▤', soAdmin: true },
  { id: 'usuarios', titulo: 'Equipe', icone: '☺', soAdmin: true },
  { id: 'backup', titulo: 'Backup', icone: '⛁', soAdmin: true },
]

export default function App() {
  const [sessao, setSessao] = useState(undefined)       // undefined = ainda verificando; null = não logado
  const [perfil, setPerfil] = useState(null)
  const [produtos, setProdutos] = useState([])          // todas as peças (usadas em quase todas as telas)
  const [carregando, setCarregando] = useState(false)
  const [pagina, setPagina] = useState('painel')
  const [mov, setMov] = useState(null) // janela de entrada/saída aberta: { produto, tipo }
  const [versaoMov, setVersaoMov] = useState(0)         // muda a cada movimentação → telas recarregam
  const [cotacaoEmVenda, setCotacaoEmVenda] = useState(null)
  const [avisos, toasts] = useToasts()

  useEffect(() => {
    if (!configurado) return
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const carregarProdutos = useCallback(async () => {
    try {
      const lista = await buscarTudo(() =>
        supabase.from('produtos').select('*').order('descricao', { ascending: true })
      )
      setProdutos(lista)
    } catch (e) {
      toasts.erro(mensagemErro(e))
    }
  }, [toasts])

  const userId = sessao?.user?.id
  useEffect(() => {
    if (!userId) { setPerfil(null); setProdutos([]); return }
    let ativo = true
    setCarregando(true)
    ;(async () => {
      const { data, error } = await supabase
        .from('perfis').select('*').eq('id', userId).maybeSingle()
      if (!ativo) return
      if (error) toasts.erro(mensagemErro(error))
      setPerfil(data || { ativo: false })
      if (data?.ativo) await carregarProdutos()
      setCarregando(false)
    })()
    return () => { ativo = false }
  }, [userId, carregarProdutos, toasts])

  if (!configurado) return <NaoConfigurado />
  if (sessao === undefined) return <div className="tela-cheia">Carregando…</div>
  if (!sessao) return <><Login toasts={toasts} /><Toasts itens={avisos} remover={toasts.remover} /></>
  if (carregando || !perfil) return <div className="tela-cheia">Carregando estoque…</div>
  if (!perfil.ativo) {
    return (
      <div className="tela-cheia">
        <div className="caixa-aviso">
          <h2>Acesso desativado</h2>
          <p>Seu usuário está inativo. Fale com o administrador da loja.</p>
          <button className="btn" onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </div>
    )
  }

  const admin = perfil.papel === 'admin'
  const qtdBaixo = produtos.filter((p) => p.ativo && estoqueBaixo(p)).length

  const abrirMov = (produto, tipo) => setMov({ produto, tipo })
  const aoSalvarMov = async () => {
    setMov(null)
    await carregarProdutos()
    setVersaoMov((v) => v + 1)
  }

  const venderCotacao = (c) => { setCotacaoEmVenda(c); setPagina('balcao') }
  const props = {
    perfil, admin, produtos, carregarProdutos, abrirMov, toasts, versaoMov, irPara: setPagina,
    venderCotacao, cotacaoEmVenda, limparCotacaoEmVenda: () => setCotacaoEmVenda(null),
  }

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <span className="marca-icone">⛽</span>
          <div>
            <strong className="marca-nome">{LOJA.nome}</strong>
            <small>Linha Diesel</small>
          </div>
        </div>
        <nav>
          {PAGINAS.filter((p) => !p.soAdmin || admin).map((p) => [
            p.grupo && <span key={'g' + p.id} className="nav-grupo">{p.grupo}</span>,
            <button
              key={p.id}
              className={'nav-item' + (pagina === p.id ? ' ativo' : '')}
              onClick={() => setPagina(p.id)}
            >
              <span className="nav-icone">{p.icone}</span>
              <span>{p.titulo}</span>
              {p.id === 'pecas' && qtdBaixo > 0 && <span className="selo">{qtdBaixo}</span>}
            </button>,
          ])}
        </nav>
        <div className="usuario">
          <div>
            <strong>{perfil.nome || perfil.email}</strong>
            <small>{admin ? 'Administrador' : 'Funcionário'}</small>
          </div>
          <button className="btn-link" onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </aside>

      <main className="conteudo">
        {pagina === 'painel' && <Painel {...props} />}
        {pagina === 'pecas' && <Pecas {...props} />}
        {pagina === 'movimentacoes' && <Movimentacoes {...props} />}
        {pagina === 'balcao' && <Balcao {...props} />}
        {pagina === 'cotacoes' && <Cotacoes {...props} />}
        {pagina === 'clientes' && <Clientes {...props} />}
        {pagina === 'receber' && <ContasReceber {...props} />}
        {pagina === 'bancos' && admin && <Bancos {...props} />}
        {pagina === 'pedidos' && admin && <Pedidos {...props} />}
        {pagina === 'fornecedores' && admin && <Fornecedores {...props} />}
        {pagina === 'relatorios' && admin && <Relatorios {...props} />}
        {pagina === 'financeiro' && admin && <Financeiro {...props} />}
        {pagina === 'usuarios' && admin && <Usuarios {...props} />}
        {pagina === 'backup' && admin && <Backup {...props} />}
      </main>

      {mov && (
        <MovForm
          produto={mov.produto}
          tipoInicial={mov.tipo}
          admin={admin}
          toasts={toasts}
          aoFechar={() => setMov(null)}
          aoSalvar={aoSalvarMov}
        />
      )}
      <Toasts itens={avisos} remover={toasts.remover} />
    </div>
  )
}

function NaoConfigurado() {
  return (
    <div className="tela-cheia">
      <div className="caixa-aviso">
        <h2>Falta configurar o Supabase</h2>
        <p>
          Crie o arquivo <code>.env</code> na pasta do sistema (copie o <code>.env.example</code>) e
          preencha <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_KEY</code>. Depois reinicie com{' '}
          <code>npm run dev</code>.
        </p>
        <p>O passo a passo completo está no arquivo <code>LEIA-ME.md</code>.</p>
      </div>
    </div>
  )
}
