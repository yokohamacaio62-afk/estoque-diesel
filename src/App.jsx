/*
 * App.jsx
 * =======
 * Estrutura principal do sistema: login, menu lateral e troca de telas.
 *
 * O QUE FICA AQUI
 * - PAGINAS: a lista do menu. Para criar uma tela nova: crie o arquivo em src/pages/,
 *   acrescente em CARREGAR (+ a linha "const MinhaTela = lazy(...)"), um item em PAGINAS
 *   e uma linha em <main> lá embaixo. Telas usadas sem internet (Balcão, Orçamentos, Peças,
 *   Clientes) e o Painel são importadas direto, para já estarem no computador.
 *   "soAdmin: true" esconde o item de quem não é administrador.
 *   "grupo" junta os itens por área (DIA A DIA, ESTOQUE, DINHEIRO, SISTEMA); o título aparece uma vez.
 * - Estado global: sessão de login, perfil do usuário, lista de PEÇAS (carregada uma vez
 *   e compartilhada com todas as telas) e a cotação que está sendo transformada em venda.
 * - props: tudo que é passado para as telas (perfil, admin, produtos, toasts, irPara…).
 * - A tela aberta fica no endereço (#/balcao, #/financeiro…), em lib/rota.js.
 * - Tema claro / escuro: botão sol/lua no menu (lib/tema.js; as cores ficam em styles/tema.css).
 *
 * MODO OFFLINE (lib/offline.js): sem internet, a sessão, o perfil e as peças vêm da cópia guardada
 * no computador; só as telas de TELAS_OFFLINE abrem; a faixa amarela avisa; vendas feitas offline
 * baixam o estoque na cópia local (baixarEstoqueLocal) até subirem para o servidor.
 *
 * IMPORTANTE: esconder um menu é só aparência. Quem realmente bloqueia o acesso são as
 * regras do banco (RLS), nas migrações em supabase/migrations/.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { configurado, mensagemErro } from './lib/supabase.js'
import Login from './pages/Login.jsx'
import Painel from './pages/Painel.jsx'
import Pecas from './pages/Pecas.jsx'
import Balcao from './pages/balcao/Balcao.jsx'
import Clientes from './pages/clientes/Clientes.jsx'
import Cotacoes from './pages/cotacoes/Cotacoes.jsx'

// SITE MAIS LEVE: as telas abaixo só são baixadas quando alguém abre (ou, depois do login,
// em segundo plano — assim ficam guardadas para quando a internet estiver lenta).
// Painel, Balcão, Orçamentos, Peças e Clientes vêm junto com o site porque funcionam sem internet.
const CARREGAR = {
  movimentacoes: () => import('./pages/Movimentacoes.jsx'),
  usuarios: () => import('./pages/Usuarios.jsx'),
  fornecedores: () => import('./pages/Fornecedores.jsx'),
  pedidos: () => import('./pages/pedidos/Pedidos.jsx'),
  garantias: () => import('./pages/garantias/Garantias.jsx'),
  relatorios: () => import('./pages/relatorios/Relatorios.jsx'),
  backup: () => import('./pages/Backup.jsx'),
  financeiro: () => import('./pages/financeiro/Financeiro.jsx'),
  receber: () => import('./pages/contas-receber/ContasReceber.jsx'),
  bancos: () => import('./pages/bancos/Bancos.jsx'),
  alteracoes: () => import('./pages/Alteracoes.jsx'),
  fiscal: () => import('./pages/DadosFiscais.jsx'),
  notas: () => import('./pages/NotasFiscais.jsx'),
}
const Movimentacoes = lazy(CARREGAR.movimentacoes)
const Usuarios = lazy(CARREGAR.usuarios)
const Fornecedores = lazy(CARREGAR.fornecedores)
const Pedidos = lazy(CARREGAR.pedidos)
const Garantias = lazy(CARREGAR.garantias)
const Relatorios = lazy(CARREGAR.relatorios)
const Backup = lazy(CARREGAR.backup)
const Financeiro = lazy(CARREGAR.financeiro)
const ContasReceber = lazy(CARREGAR.receber)
const Bancos = lazy(CARREGAR.bancos)
const Alteracoes = lazy(CARREGAR.alteracoes)
const DadosFiscais = lazy(CARREGAR.fiscal)
const NotasFiscais = lazy(CARREGAR.notas)
import MovForm from './components/MovForm.jsx'
import { Toasts, useToasts } from './components/ui/Toasts.jsx'
import { estoqueBaixo } from './lib/regras.js'
import {
  comCache,
  guardarCache,
  limparCache,
  iniciarOffline,
  depoisDeSincronizar,
  estaOnline,
  useConexao,
  listarFila,
} from './lib/offline.js'
import './lib/sincronizar.js'
import { identificarUsuario } from './lib/monitoramento.js'
import { SeloConexao, FaixaOffline, PrecisaInternet, TELAS_OFFLINE } from './components/StatusConexao.jsx'
import { LOJA } from './lib/config.js'
import { usePaginaNaUrl, PAGINA_INICIAL } from './lib/rota.js'
import {
  LayoutDashboard,
  ShoppingCart,
  FileText,
  Users,
  HandCoins,
  FileCheck,
  Package,
  ArrowLeftRight,
  ClipboardList,
  ShieldCheck,
  Truck,
  ChartLine,
  Landmark,
  ChartColumn,
  UserCog,
  History,
  DatabaseBackup,
  Receipt,
  Moon,
  Sun,
} from 'lucide-react'
import { useTema } from './lib/tema.js'
import { buscarPerfil } from './lib/api/equipe.js'
import { listarPecas } from './lib/api/pecas.js'
import { aoMudarSessao, obterSessao, sairDaConta, sessaoSalvaNoNavegador } from './lib/api/sessao.js'

// Itens do menu lateral, na ordem em que aparecem.
// id = nome interno da tela · titulo = texto do menu · icone = símbolo à esquerda
// Menu: a ORDEM daqui é a ordem na tela. "grupo" junta os itens por área (o título aparece uma vez,
// antes do primeiro item visível do grupo). Ícones: biblioteca Lucide (lucide.dev/icons), mesmo traço em todos.
const PAGINAS = [
  { id: 'painel', titulo: 'Painel', icone: LayoutDashboard },
  { id: 'balcao', titulo: 'Balcão', icone: ShoppingCart, grupo: 'Dia a dia' },
  { id: 'cotacoes', titulo: 'Orçamentos', icone: FileText, grupo: 'Dia a dia' },
  { id: 'clientes', titulo: 'Clientes', icone: Users, grupo: 'Dia a dia' },
  { id: 'receber', titulo: 'Contas a receber', icone: HandCoins, grupo: 'Dia a dia' },
  { id: 'notas', titulo: 'Notas fiscais', icone: FileCheck, grupo: 'Dia a dia' },
  { id: 'pecas', titulo: 'Peças', icone: Package, grupo: 'Estoque' },
  { id: 'movimentacoes', titulo: 'Movimentações', icone: ArrowLeftRight, grupo: 'Estoque' },
  { id: 'pedidos', titulo: 'Pedidos de compra', icone: ClipboardList, soAdmin: true, grupo: 'Estoque' },
  { id: 'garantias', titulo: 'Garantias', icone: ShieldCheck, soAdmin: true, grupo: 'Estoque' },
  { id: 'fornecedores', titulo: 'Fornecedores', icone: Truck, soAdmin: true, grupo: 'Estoque' },
  { id: 'financeiro', titulo: 'Financeiro', icone: ChartLine, soAdmin: true, grupo: 'Dinheiro' },
  { id: 'bancos', titulo: 'Bancos', icone: Landmark, soAdmin: true, grupo: 'Dinheiro' },
  { id: 'relatorios', titulo: 'Relatórios', icone: ChartColumn, soAdmin: true, grupo: 'Dinheiro' },
  { id: 'usuarios', titulo: 'Equipe', icone: UserCog, soAdmin: true, grupo: 'Sistema' },
  { id: 'alteracoes', titulo: 'Alterações', icone: History, soAdmin: true, grupo: 'Sistema' },
  { id: 'fiscal', titulo: 'Dados fiscais', icone: Receipt, soAdmin: true, grupo: 'Sistema' },
  { id: 'backup', titulo: 'Backup', icone: DatabaseBackup, soAdmin: true, grupo: 'Sistema' },
]
const IDS_PAGINAS = PAGINAS.map((p) => p.id)

export default function App() {
  const [sessao, setSessao] = useState(undefined) // undefined = ainda verificando; null = não logado
  const [perfil, setPerfil] = useState(null)
  const [produtos, setProdutos] = useState([]) // todas as peças (usadas em quase todas as telas)
  const [carregando, setCarregando] = useState(false)
  const [tema, alternarTema] = useTema() // claro / escuro: botão sol/lua no menu (lib/tema.js)
  const [pagina, setPagina] = usePaginaNaUrl(IDS_PAGINAS) // a tela fica no endereço (#/balcao): F5 e "voltar" funcionam
  const [janelaMovimento, setJanelaMovimento] = useState(null) // janela de entrada/saída aberta: { produto, tipo }
  const [versaoMov, setVersaoMov] = useState(0) // muda a cada movimentação → telas recarregam
  const [cotacaoEmVenda, setCotacaoEmVenda] = useState(null)
  const [avisos, toasts] = useToasts()

  useEffect(() => {
    if (!configurado) return
    iniciarOffline()
    // sem internet o login não consegue ser renovado: usa o último login guardado neste computador
    // (sem internet, o Supabase fica tentando renovar o login por até 30 s: depois de 4 s usa o guardado)
    let pronto = false
    obterSessao().then(({ data }) => {
      pronto = true
      setSessao(data.session || sessaoGuardada())
    })
    const espera = setTimeout(
      () => {
        if (!pronto) {
          const sessaoSalva = sessaoGuardada(true)
          if (sessaoSalva) setSessao(sessaoSalva)
        }
      },
      estaOnline() ? 4000 : 300,
    )
    const { data } = aoMudarSessao((evento, s) => setSessao(s || (evento === 'SIGNED_OUT' ? null : sessaoGuardada())))
    return () => {
      clearTimeout(espera)
      data.subscription.unsubscribe()
    }
  }, [])

  const carregarProdutos = useCallback(async () => {
    try {
      const lista = await comCache('produtos', listarPecas)
      setProdutos(lista)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }, [toasts])

  const userId = sessao?.user?.id
  useEffect(() => {
    if (!userId) {
      setPerfil(null)
      setProdutos([])
      return
    }
    let ativo = true
    setCarregando(true)
    ;(async () => {
      let data = null
      try {
        data = await comCache('perfil:' + userId, async () => {
          const resposta = await buscarPerfil(userId)
          if (resposta.error) throw resposta.error
          return resposta.data
        })
      } catch (erro) {
        toasts.erro(mensagemErro(erro))
      }
      if (!ativo) return
      setPerfil(data || { ativo: false })
      identificarUsuario(data)
      if (data?.ativo) await carregarProdutos()
      setCarregando(false)
    })()
    return () => {
      ativo = false
    }
  }, [userId, carregarProdutos, toasts])

  // venda feita sem internet: tira do estoque na cópia local até a venda subir para o servidor
  const baixarEstoqueLocal = useCallback((itens) => {
    setProdutos((produtosAtuais) => {
      const tirar = Object.fromEntries(itens.map((i) => [i.produto_id, Number(i.quantidade)]))
      const novo = produtosAtuais.map((p) => (tirar[p.id] ? { ...p, estoque: Number(p.estoque) - tirar[p.id] } : p))
      guardarCache('produtos', novo)
      return novo
    })
  }, [])

  // quando a fila do modo offline sobe: recarrega peças e avisa as telas
  useEffect(
    () =>
      depoisDeSincronizar(async (enviadas) => {
        toasts.ok(
          `${enviadas} ${enviadas === 1 ? 'item feito sem internet foi enviado' : 'itens feitos sem internet foram enviados'} para o sistema.`,
        )
        await carregarProdutos()
        setVersaoMov((v) => v + 1)
      }),
    [toasts, carregarProdutos],
  )

  const conexao = useConexao()

  // depois do login, baixa as outras telas em segundo plano (ficam guardadas pelo modo offline)
  useEffect(() => {
    if (!perfil?.ativo || !estaOnline()) return
    const temporizador = setTimeout(() => Object.values(CARREGAR).forEach((f) => f().catch(() => {})), 4000)
    return () => clearTimeout(temporizador)
  }, [perfil?.ativo])

  // Endereço de tela só de administrador aberto por funcionário: volta para o Painel.
  // E o título da aba do navegador mostra a tela (ajuda quando há várias abas abertas).
  const infoPagina = PAGINAS.find((p) => p.id === pagina)
  useEffect(() => {
    if (perfil && perfil.papel !== 'admin' && infoPagina?.soAdmin) setPagina(PAGINA_INICIAL)
  }, [perfil, infoPagina, setPagina])
  useEffect(() => {
    document.title = `${infoPagina?.titulo || 'Painel'} · ${LOJA.nome}`
  }, [infoPagina])

  async function sair() {
    const fila = await listarFila()
    if (
      fila.length &&
      !confirm(
        `Há ${fila.length} item(ns) feitos sem internet que ainda não subiram.\n` +
          'Se sair, eles continuam guardados e serão enviados no nome de quem entrar depois neste computador. Sair mesmo assim?',
      )
    )
      return
    await limparCache()
    await sairDaConta(!estaOnline())
  }

  if (!configurado) return <NaoConfigurado />
  if (sessao === undefined) return <div className="tela-cheia">Carregando…</div>
  if (!sessao)
    return (
      <>
        <Login toasts={toasts} />
        <Toasts itens={avisos} remover={toasts.remover} />
      </>
    )
  if (carregando || !perfil) return <div className="tela-cheia">Carregando estoque…</div>
  if (!perfil.ativo) {
    return (
      <div className="tela-cheia">
        <div className="caixa-aviso">
          <h2>Acesso desativado</h2>
          <p>Seu usuário está inativo. Fale com o administrador da loja.</p>
          <button className="btn" onClick={sair}>
            Sair
          </button>
        </div>
      </div>
    )
  }

  const admin = perfil.papel === 'admin'
  const qtdBaixo = produtos.filter((p) => p.ativo && estoqueBaixo(p)).length

  const abrirMov = (produto, tipo) => setJanelaMovimento({ produto, tipo })
  const aoSalvarMov = async () => {
    setJanelaMovimento(null)
    await carregarProdutos()
    setVersaoMov((v) => v + 1)
  }

  const venderCotacao = (c) => {
    setCotacaoEmVenda(c)
    setPagina('balcao')
  }
  const props = {
    perfil,
    admin,
    produtos,
    carregarProdutos,
    abrirMov,
    toasts,
    versaoMov,
    irPara: setPagina,
    baixarEstoqueLocal,
    venderCotacao,
    cotacaoEmVenda,
    limparCotacaoEmVenda: () => setCotacaoEmVenda(null),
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
          {PAGINAS.filter((p) => !p.soAdmin || admin).map((paginaDoMenu, i, visiveis) => [
            paginaDoMenu.grupo && paginaDoMenu.grupo !== visiveis[i - 1]?.grupo && (
              <span key={'g' + paginaDoMenu.id} className="nav-grupo">
                {paginaDoMenu.grupo}
              </span>
            ),
            <button
              key={paginaDoMenu.id}
              className={'nav-item' + (pagina === paginaDoMenu.id ? ' ativo' : '')}
              onClick={() => setPagina(paginaDoMenu.id)}
            >
              <span className="nav-icone">
                <paginaDoMenu.icone size={18} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span>{paginaDoMenu.titulo}</span>
              {paginaDoMenu.id === 'pecas' && qtdBaixo > 0 && <span className="selo">{qtdBaixo}</span>}
            </button>,
          ])}
        </nav>
        <button
          type="button"
          className="nav-item botao-tema"
          onClick={alternarTema}
          title={tema === 'escuro' ? 'Usar o tema claro' : 'Usar o tema escuro'}
        >
          <span className="nav-icone">
            {tema === 'escuro' ? (
              <Sun size={18} strokeWidth={1.9} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.9} aria-hidden="true" />
            )}
          </span>
          <span>{tema === 'escuro' ? 'Tema claro' : 'Tema escuro'}</span>
        </button>
        <div className="usuario">
          <div>
            <strong>{perfil.nome || perfil.email}</strong>
            <small>
              {admin ? 'Administrador' : 'Funcionário'} · <span title="Versão do sistema">v{__VERSAO__}</span>
            </small>
          </div>
          <button className="btn-link" onClick={sair}>
            Sair
          </button>
        </div>
        <SeloConexao />
      </aside>

      <main className="conteudo">
        {import.meta.env.MODE === 'teste' && (
          <div className="faixa-teste" role="note">
            <b>AMBIENTE DE TESTE:</b> banco separado, pode testar à vontade. Nada aqui mexe nos dados da loja.
          </div>
        )}
        <FaixaOffline />
        {!conexao.online && !TELAS_OFFLINE.includes(pagina) ? (
          <PrecisaInternet irPara={setPagina} />
        ) : (
          <>
            <Suspense fallback={<p className="carregando-tela">Carregando…</p>}>
              {pagina === 'painel' && <Painel {...props} />}
              {pagina === 'pecas' && <Pecas {...props} />}
              {pagina === 'movimentacoes' && <Movimentacoes {...props} />}
              {pagina === 'balcao' && <Balcao {...props} />}
              {pagina === 'cotacoes' && <Cotacoes {...props} />}
              {pagina === 'clientes' && <Clientes {...props} />}
              {pagina === 'receber' && <ContasReceber {...props} />}
              {pagina === 'notas' && <NotasFiscais {...props} />}
              {pagina === 'bancos' && admin && <Bancos {...props} />}
              {pagina === 'pedidos' && admin && <Pedidos {...props} />}
              {pagina === 'garantias' && admin && <Garantias {...props} />}
              {pagina === 'fornecedores' && admin && <Fornecedores {...props} />}
              {pagina === 'relatorios' && admin && <Relatorios {...props} />}
              {pagina === 'financeiro' && admin && <Financeiro {...props} />}
              {pagina === 'usuarios' && admin && <Usuarios {...props} />}
              {pagina === 'backup' && admin && <Backup {...props} />}
              {pagina === 'alteracoes' && admin && <Alteracoes {...props} />}
              {pagina === 'fiscal' && admin && <DadosFiscais {...props} />}
            </Suspense>
          </>
        )}
      </main>

      {janelaMovimento && (
        <MovForm
          produto={janelaMovimento.produto}
          tipoInicial={janelaMovimento.tipo}
          admin={admin}
          toasts={toasts}
          aoFechar={() => setJanelaMovimento(null)}
          aoSalvar={aoSalvarMov}
        />
      )}
      <Toasts itens={avisos} remover={toasts.remover} />
    </div>
  )
}

// último login guardado pelo Supabase neste navegador (usado só quando está sem internet)
function sessaoGuardada(forcar = false) {
  if (estaOnline() && !forcar) return null
  try {
    const guardado = sessaoSalvaNoNavegador()
    return guardado?.user ? { user: guardado.user, offline: true } : null
  } catch (_) {
    return null
  }
}

function NaoConfigurado() {
  return (
    <div className="tela-cheia">
      <div className="caixa-aviso">
        <h2>Falta configurar o Supabase</h2>
        <p>
          Crie o arquivo <code>.env</code> na pasta do sistema (copie o <code>.env.example</code>) e preencha{' '}
          <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_KEY</code>. Depois reinicie com <code>npm run dev</code>.
        </p>
        <p>
          O passo a passo completo está no arquivo <code>LEIA-ME.md</code>.
        </p>
      </div>
    </div>
  )
}
