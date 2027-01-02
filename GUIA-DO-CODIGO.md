# Guia do código: Sistema Yokohama Peças

Este guia explica **como o sistema é organizado** e **onde mexer** para fazer as mudanças mais comuns. A instalação passo a passo está no `LEIA-ME.md`.

Cada arquivo do sistema também começa com um comentário explicando para que ele serve e o que dá para mudar nele.

---

## 1. Como o sistema funciona

```
 Navegador (o sistema que você vê)            Supabase (na nuvem, São Paulo)
 ┌─────────────────────────────┐             ┌──────────────────────────────────┐
 │ React + Vite                │  internet   │ Banco de dados (Postgres)        │
 │ pasta src/                  │ ──────────▶ │  - tabelas, regras de acesso,    │
 │ telas, botões, formulários  │             │    funções (venda, backup…)      │
 │                             │             │ Login (Auth)                     │
 │ .env = endereço + chave     │             │ Fotos (Storage)                  │
 │        PÚBLICA do banco     │             │ Funções do servidor (Edge Func.) │
 │                             │             │  - gerenciar-equipe              │
 │ Sem internet: fila local    │             │  - consulta-placa                │
 │ (IndexedDB) que sobe depois │             │  - assistente (IA)               │
 │                             │             │  - nota-fiscal (Focus NFe)       │
 └─────────────────────────────┘             └──────────────────────────────────┘
```

- **As telas ficam no navegador** (pasta `src/`) e **os dados ficam no Supabase**. Se a luz cair ou o computador quebrar, os dados não se perdem.
- **Quem garante a segurança é o banco, não a tela.** Esconder um botão é só aparência. O que realmente impede um funcionário de ver o lucro, apagar uma venda ou deixar o estoque negativo são as **regras do banco (RLS)** e as **funções**, que ficam nas migrações (`supabase/migrations/`).
- O estoque **nunca é editado direto**. Toda mudança passa por uma **movimentação** (entrada, saída ou ajuste), e o banco recalcula o saldo sozinho (`private.aplicar_movimentacao`).
- **Sem internet**, o Balcão, os Orçamentos, as Peças e os Clientes continuam funcionando: o que é feito fica numa fila no computador e sobe sozinho quando a conexão volta (`src/lib/offline.js`).

---

## 2. Mapa das pastas

```
estoque-diesel/
├── .env                      ← endereço e chave pública do Supabase da LOJA (NÃO compartilhe)
├── .env.teste                ← o mesmo, do projeto de TESTE (npm run dev:teste)
├── index.html                ← título da aba e fontes
├── package.json              ← bibliotecas e comandos (dev, lint, test, build)
├── LEIA-ME.md                ← instalação e atualizações, passo a passo
├── GUIA-DO-CODIGO.md         ← este guia
├── docs/                     ← imagens do README
├── public/sw.js              ← service worker: guarda o site para abrir sem internet
├── src/lib/api/custos.js     ← (v29) o custo só chega para o administrador: colunas uma a uma + funções custos/custos_fornecedores
├── src/lib/linhaClicavel.js  ← (v30.1) linha de tabela que abre o item ao clicar ou com Enter
├── src/components/ui/Carregando.jsx ← (v30.1) o mesmo "Carregando…" em todas as telas
├── src/lib/notaFiscal.js     ← (v30) PRÉ-NOTA: monta a NFC-e/NF-e da venda e lista o que falta (modelo, CFOP, CSOSN, desconto)
├── src/lib/api/fiscal.js     ← (v30) dados fiscais da loja, planilha fiscal das peças, venda para a nota, notas emitidas
├── src/pages/DadosFiscais.jsx← (v30) tela "Dados fiscais" (emitente das notas) + fiscal das peças por planilha
├── src/components/PreNota.jsx← (v30) a nota da venda aberta pelo detalhe; (v31) com o botão Emitir da NF-e
├── src/components/NotasDaVenda.jsx ← (v31) notas já emitidas da venda: DANFE, XML, Atualizar, Cancelar nota
├── src/pages/NotasFiscais.jsx← (v31) tela "Notas fiscais": notas do mês e o .zip dos XMLs para o contador
├── supabase/functions/nota-fiscal/ ← (v31) EMITE, ATUALIZA e CANCELA a NF-e pela Focus NFe:
│                                index.ts (as três ações) · paraFocus.js (tradução, com testes) ·
│                                focus.ts (conversa com a Focus) · arquivos.ts (XML e DANFE na pasta privada)
├── public/_headers           ← proteção do site no Netlify (clickjacking, só código do site, endereços permitidos)
├── public/tema-inicial.js    ← põe o tema claro/escuro antes da tela aparecer (fora do index.html por causa do _headers)
├── .github/                  ← CI (lint, testes, testes das telas, build), Publicar (ao criar versão), Vigia e Dependabot
├── e2e/                      ← testes das telas (Playwright) e o Supabase de mentira (npm run test:e2e / npm run demo)
│
├── src/                      ← O SISTEMA (telas)
│   ├── App.jsx               ← menu lateral, login e troca de telas
│   ├── main.jsx              ← ponto de entrada (não precisa mexer)
│   ├── styles/               ← APARÊNCIA, um arquivo por assunto (a ordem fica em index.css)
│   │   ├── tema.css          ← ★ cores do tema claro e do escuro, fontes, cantos
│   │   ├── base.css · layout.css · componentes.css · celular.css
│   │   └── telas.css         ← o que é de uma tela só (balcão, pedidos, financeiro…)
│   ├── lib/                  ← LÓGICA (sem tela)
│   │   ├── config.js         ← ★ dados da loja (nome, CNPJ, endereço, telefone, rodapé)
│   │   ├── supabase.js       ← conexão com o banco (só a lib/ usa direto)
│   │   ├── api/              ← ★ TODAS as consultas ao banco que as telas usam, uma função por consulta:
│   │   │                        pecas · movimentacoes · clientes · vendas · cotacoes · pedidos · fornecedores ·
│   │   │                        financeiro (despesas, contas a receber) · bancos · garantias · equipe · sessao (login) · sistema
│   │   ├── tema.js           ← tema claro / escuro (botão sol/lua)
│   │   ├── formulario.js     ← useFormulario(): estado dos formulários de cadastro e o onChange de cada campo
│   │   ├── carregar.js       ← useCarregar(): busca uma lista e busca de novo quando os filtros mudam
│   │   ├── formatos.js       ← R$, quantidade, %, ler número/valor/% digitado, número no campo, plural, vazio → nulo
│   │   ├── datas.js          ← hoje, somar dias, data curta (18/12), período, dias de atraso
│   │   ├── busca.js          ← a busca de peças (ignora acentos, pontos e traços)
│   │   ├── documentos.js     ← placa, chassi, NCM, CFOP, CST, CEP e CNPJ (com busca), endereço, link do WhatsApp
│   │   ├── arquivos.js       ← planilha CSV (gerar e ler), baixar arquivo, imprimir, nome de arquivo
│   │   ├── regras.js         ← nomes das formas de pagamento e tipos de movimento, alerta de estoque baixo
│   │   ├── offline.js        ← modo offline (cópias locais, fila, conexão)
│   │   ├── sincronizar.js    ← envia a fila quando a internet volta
│   │   ├── bancos.js         ← lista de bancos, saldos e escolha do banco nos pagamentos
│   │   ├── rota.js           ← endereço por tela (#/balcao): F5 e "voltar" funcionam
│   │   ├── contas.js         ← contas a pagar × a receber e o calendário de contas (por dia)
│   │   ├── despesas.js       ← pagar despesa (banco, data, juros) e "Paguei hoje"
│   │   ├── gerarRelatorioPDF.js ← monta o relatório financeiro em PDF (uma função desenhar…() por parte)
│   │   ├── gerarCalendarioPDF.js ← calendário de contas a pagar / a receber em PDF
│   │   ├── gerarPedidoPDF.js ← monta o pedido de compra em PDF (para o fornecedor), com preço e dados fiscais
│   │   ├── gerarPedidoExcel.js ← o mesmo pedido em planilha Excel (.xlsx)
│   │   ├── fiscalPedido.js   ← dados fiscais (NCM, CST, CFOP, ICMS, IPI) e totais do pedido de compra
│   │   ├── notaGarantia.js   ← a conta da nota de garantia (base e valor do ICMS, IPI, despesas, total), com testes
│   │   ├── gerarGarantiaPDF.js ← a garantia em PDF (para emitir a nota)
│   │   ├── pdfBase.js        ← cores e acentos dos PDFs
│   │   ├── monitoramento.js  ← envio de erros ao Sentry (opcional)
│   │   └── code128.js        ← gerador de código de barras
│   ├── pages/                ← AS TELAS. Tela grande tem pasta própria:
│   │   ├── balcao/           ← Balcao.jsx (abas) · NovaVenda.jsx · TabelaCarrinho · PagamentoDaVenda · ContaDaVenda ·
│   │   │                        CreditoDaVenda · useCreditoDoCliente · VeiculoDaVenda · FaixaOrcamento · VendaConcluida ·
│   │   │                        ListaVendas.jsx · carrinho.js (a conta, com testes)
│   │   ├── cotacoes/         ← Cotacoes.jsx (lista) · CotacaoForm.jsx · DetalheCotacao.jsx · comum.jsx
│   │   ├── pedidos/          ← Pedidos.jsx (lista) · PedidoForm.jsx · DetalhePedido.jsx (PDF, WhatsApp) · MarcadorPedido ·
│   │   │                        ReceberPedido · BoletosPedido.jsx · PagarPedido.jsx · comum.js
│   │   ├── garantias/        ← Garantias.jsx (lista) · GarantiaForm · DetalheGarantia · QuadroNota (os quadros da conta) · comum.js
│   │   ├── financeiro/       ← Financeiro.jsx · TabelaDespesas · TabelaMesAMes · DespesaForm · DespesasFixas · Categorias
│   │   ├── clientes/         ← Clientes.jsx (lista) · DetalheCliente.jsx (ficha)
│   │   ├── contas-receber/   ← ContasReceber.jsx (lista) · ReceberConta · DetalheConta · comum.js (situação, saldo)
│   │   ├── bancos/           ← Bancos.jsx (lista) · BancoForm · Extrato · Lancamento · comum.js
│   │   ├── relatorios/       ← Relatorios.jsx · AbaResumo · AbaMaisVendidas · AbaPecasParadas · contas.js (com testes)
│   │   └── Painel.jsx  Pecas.jsx  Movimentacoes.jsx  Fornecedores.jsx
│   │       Usuarios.jsx (Equipe)  Alteracoes.jsx  Backup.jsx  Login.jsx
│   ├── components/           ← pedaços de tela usados em mais de um lugar (formulários de cliente, veículo e peça,
│   │   │                        busca de peça, consulta de placa, assistente, recibo, calendário, pagar despesa…)
│   │   └── ui/               ← peças genéricas, sem regra de negócio: Modal (janela), Toasts (avisos),
│   │                            RodapeForm (Excluir · Cancelar · Salvar), FiltroDatas (De / Até das listas),
│   │                            EscolhaPeriodo (atalhos + De / Até), Graficos
│   └── testes/               ← testes automáticos (npm test)
│
└── supabase/                 ← O BANCO DE DADOS
    ├── config.jsonc          ← configuração do Supabase CLI
    ├── migrations/           ← todas as versões do banco, em ordem (v1 → v27). Ver seção 3.
    ├── tests/                ← testes das regras do banco (rodam no CI)
    └── functions/            ← funções do servidor (Edge Functions)
        ├── _shared/          ← partes comuns: login, CORS, limite de uso e chave do servidor (não é uma função);
        │                       regras.ts = regras sem Deno (CORS, senha), testadas no npm test e usadas também pela tela Equipe
        ├── gerenciar-equipe/ ← criar funcionário, trocar senha
        ├── consulta-placa/   ← consulta de placa (chave da API fica no Supabase)
        └── assistente/       ← assistente com IA (chave da Anthropic fica no Supabase)
```

**Regras da casa:**
- Cada arquivo começa com um comentário dizendo para que serve, e cada função da `lib/` tem um comentário logo acima.
- Função usada em mais de um lugar vai para `lib/` (lógica) ou `components/` (pedaço de tela; genérico em `components/ui/`); dentro de uma tela grande, o que as partes dividem fica no `comum`.
- **Telas e componentes não falam direto com o banco.** Cada consulta é uma função em `src/lib/api/` (ex.: `listarClientes()`, `pagarBoleto(args)`), que devolve o mesmo que o Supabase (`{ data, error }`, ou a lista quando o nome diz). O `npm run lint` reprova `import { supabase }` dentro de `pages/` e `components/`.
- **Antes de escrever de novo, veja se já existe:** rodapé de formulário (`RodapeForm`), filtro De/Até (`FiltroDatas`), estado de formulário (`useFormulario`), lista que recarrega com o filtro (`useCarregar`), ler % (`lerPorcentagem`), número no campo (`numeroNaTela`).
- **Import ou variável sem uso reprova o `npm run lint`** (inclusive componente, ex.: um `Modal` que ficou sobrando).
- **Arquivo de tela passou de ~350 linhas?** Separe os pedaços (tabela, janela, formulário) em arquivos na pasta da tela, como em `balcao/` e `pedidos/`.
- **Cores só em `styles/tema.css`.** Nos outros arquivos de estilo use `var(--…)`, senão o tema escuro não pega.
- **Nomes em português que dizem o que a coisa é:** `pedido`, `formulario`, `resposta`, `totalPagar`. Letra sozinha só em casos de costume: `i` em laço `for`, `x`/`y` em coordenadas de gráfico e PDF, `a`/`b` em `.sort`, e o parâmetro de um `.map(...)` de uma linha só.
- **Formatação automática (Prettier):** rode `npm run formatar` antes do commit. O `npm run lint` confere (o CI também) e reprova se estiver fora do padrão.

### Qual tela é qual arquivo

| No menu | Arquivo | Quem vê |
|---|---|---|
| Painel | `pages/Painel.jsx` (+ `components/ResumoFinanceiro.jsx`, `PosicaoContas.jsx`) | todos (o financeiro, só o admin) |
| Balcão | `pages/balcao/` (+ `components/DetalheVenda.jsx`, `Assistente.jsx`) | todos |
| Orçamentos | `pages/cotacoes/` | todos |
| Peças | `pages/Pecas.jsx` (+ `ProdutoForm`, `ProdutoExtras`, `MovForm`, `Historico`, `Importar`, `Etiquetas`) | todos (editar: admin) |
| Clientes | `pages/clientes/` (+ `ClienteForm`, `VeiculoForm`, `SeletorCliente`) | todos |
| Contas a receber | `pages/contas-receber/` | todos |
| Movimentações | `pages/Movimentacoes.jsx` | todos |
| Financeiro | `pages/financeiro/` (+ `ui/Graficos.jsx`, `RelatorioPDF.jsx`, `CalendarioContas.jsx`, `PagarDespesa.jsx`) | admin |
| Bancos | `pages/bancos/` (+ `lib/bancos.js`) | admin |
| Pedidos de compra | `pages/pedidos/` | admin |
| Fornecedores | `pages/Fornecedores.jsx` | admin |
| Relatórios | `pages/relatorios/` | admin |
| Garantias | `pages/garantias/` (+ `lib/notaGarantia.js`, `lib/gerarGarantiaPDF.js`) | admin |
| Equipe | `pages/Usuarios.jsx` | admin |
| Alterações | `pages/Alteracoes.jsx` | admin |
| Backup | `pages/Backup.jsx` | admin |

---

## 3. O banco de dados

O banco é montado pelas **migrações** em `supabase/migrations/`, aplicadas em ordem pelo Supabase CLI (`npx supabase db push`). O nome começa com a data, para ficar em ordem: `20261108000000_v8_cliente_prazo_receber.sql` é a v8.

### Tabelas

| Tabela | Guarda | Migração |
|---|---|---|
| `perfis` | usuários do sistema (nome, papel admin/funcionário, ativo) | v1 |
| `produtos` | peças (códigos, preço, custo, estoque, mínimo, foto, equivalência) | v1 (+ v7: NCM e medidas) |
| `movimentacoes` | toda entrada/saída/ajuste de estoque (histórico que não se apaga) | v1 |
| `clientes`, `veiculos` | clientes, frotas e placas | v2 (+ v6: endereço e chassi; v8: prazo e limite) |
| `vendas`, `venda_itens` | vendas do Balcão (guarda o custo da peça no dia da venda) | v2 |
| `fornecedores`, `produto_fornecedores` | fornecedores e quem vende cada peça | v2 |
| `pedidos_compra`, `pedido_itens` | pedidos de compra | v2 (+ v18: marcador com data e imposto % por peça) |
| `private.backups` | cópias diárias de tudo (últimos 30 dias) | v2 |
| `consultas_placa` | placas já consultadas (evita pagar duas vezes) | v3 |
| `cotacoes`, `cotacao_itens` | orçamentos | v4 |
| `despesas`, `despesas_fixas`, `despesa_categorias` | financeiro | v5 |
| `contas_receber`, `recebimentos` | vendas a prazo e pagamentos recebidos | v8 |
| `contas_bancarias`, `lancamentos_bancarios` | bancos e lançamentos avulsos | v11 |
| `extrato_bancario` (view) | extrato de cada banco (vendas Pix, recebimentos, pedidos pagos, lançamentos) | v12 |
| `auditoria` | histórico de alterações (preço, custo, crédito, bancos, equipe) | v16 |

### Funções do banco (regras de negócio importantes)

| Função | O que faz |
|---|---|
| `private.aplicar_movimentacao` | atualiza o estoque a cada movimentação e **bloqueia estoque negativo** |
| `private.criar_perfil` | cria o perfil quando um login é criado (o 1º vira admin) |
| `private.manter_um_admin` | impede que o sistema fique sem nenhum admin |
| `registrar_venda` | grava a venda inteira de uma vez (se faltar estoque de um item, nada é gravado); com `id_offline`, não duplica venda feita sem internet |
| `cancelar_venda` | cancela (só admin) e devolve as peças ao estoque |
| `registrar_recebimento` / `estornar_recebimento` / `alterar_vencimento` | contas a receber |
| `receber_pedido` | dá entrada da mercadoria de um pedido; o custo que entra soma o imposto % e o NCM informado vai para a peça (v18) |
| `pagar_pedido` / `desfazer_pagamento_pedido` | paga o fornecedor debitando do banco escolhido |
| `lancar_despesas_fixas` | lança as despesas fixas do mês sem duplicar |
| `buscar_pecas` | busca do assistente com IA (ignora acentos; nunca devolve o custo) |
| `private.auditar` | grava o histórico de alterações (gatilhos da v16) |
| `private.fazer_backup` / `listar_backups` / `baixar_backup` | backup diário (o conteúdo é montado em `private.montar_backup`: **tabela nova tem que entrar lá**; o teste `85-correcoes.sql` reprova se ficar de fora) |

### Regras de acesso (resumo)
- **Sem login:** não vê nada.
- **Funcionário ativo:** consulta peças, registra entradas e saídas, vende, faz orçamentos, cadastra clientes e recebe contas.
- **Administrador:** tudo isso, mais custos, lucro, edição de peças, ajustes, cancelamentos, fornecedores, pedidos, financeiro, bancos, equipe, histórico de alterações e backup.
- **Funcionário desativado:** perde o acesso na hora.

---

## 4. Receitas: como fazer as mudanças mais comuns

> **Antes de mexer:** rode `npm run dev:teste` (sistema ligado ao banco de **teste**). Toda alteração em `src/` aparece no navegador assim que você salva o arquivo. Se algo quebrar, desfaça com **Ctrl + Z** no editor e salve de novo.
> Para editar arquivos, use um editor de código (recomendado: **VS Code**, grátis).
> **Depois de mexer:** rode `npm run formatar`, `npm run lint`, `npm test` e `npm run test:e2e` (testes das telas). O GitHub roda lint e testes de novo a cada push.
> Para ver o sistema com dados de exemplo sem banco nenhum: `npm run demo` (entre com qualquer e-mail e senha).

### Dados da loja (recibo, orçamento, pedido)
Arquivo `.env` (linhas `VITE_LOJA_…`). Os valores padrão ficam em `src/lib/config.js`.

### Cores
Arquivo `src/styles/tema.css`: `:root` é o **tema claro** e `:root[data-tema='escuro']` é o **tema escuro**. Exemplo: `--ambar: #f2a900;` é o amarelo de destaque. Mudou uma cor? Mude nos dois blocos. Nos outros arquivos de `src/styles/` use sempre as variáveis (`var(--superficie)`, `var(--texto-2)`…), nunca um `#...` solto, senão aquela parte fica igual nos dois temas. As cores das barras dos gráficos ficam em `COR`, em `src/components/ui/Graficos.jsx`. Quem escolhe o tema (botão sol/lua, padrão do sistema) é `src/lib/tema.js`.

### Fontes
Inter (texto) e JetBrains Mono (códigos), dos pacotes `@fontsource` importados no `src/main.jsx`: ficam dentro do site, então funcionam sem internet.

### Formas de pagamento
`FORMAS_PAGAMENTO` em `src/lib/regras.js` (muda os nomes que aparecem). Para **criar uma forma nova** (ex.: "Cheque"), é preciso também liberar no banco, numa migração nova (veja "Mudar o banco", abaixo):
```sql
alter table public.vendas drop constraint vendas_forma_pagamento_check;
alter table public.vendas add constraint vendas_forma_pagamento_check
  check (forma_pagamento in ('dinheiro','pix','debito','credito','boleto','prazo','cheque'));
```
Depois acrescente `cheque: 'Cheque',` no `FORMAS_PAGAMENTO`.

### Motivos de "não virou venda"
`MOTIVOS_PERDA` em `src/pages/cotacoes/comum.jsx`. É só editar a lista.

### Validade padrão do orçamento (hoje: 7 dias)
Em `src/pages/cotacoes/CotacaoForm.jsx`, procure `Date.now() + 7 * 864e5` e troque o **7**.

### Quantidade sugerida nos pedidos de compra
`sugestaoQtd` em `src/pages/pedidos/comum.js`. A regra atual é `2 × mínimo − estoque`.

### Horário do backup automático
Numa migração nova (horário de Brasília **+ 3** = horário do servidor):
```sql
select cron.schedule('backup-diario-estoque', '0 20 * * *', $$ select private.fazer_backup('automatico') $$);
```
Nesse exemplo, `20` = 17h em Brasília. Para 18h, use `21`.

### Categorias de peça (sugestões do cadastro)
`CATEGORIAS` em `src/components/ProdutoForm.jsx`.

### Categorias de despesa
Pelo próprio sistema: **Financeiro › Categorias**.

### Mudar o banco (tabela, coluna, regra)
Nunca mexa direto no banco da loja. Crie uma **migração**, teste no projeto de teste e só depois aplique na loja:
1. `npx supabase migration new nome_da_mudanca` → cria um arquivo vazio em `supabase/migrations/`. Escreva o SQL nele.
2. `npx supabase db push --remote=ID_DO_TESTE` → aplica no banco de teste. Teste com `npm run dev:teste`.
3. Backup da loja (**Backup › Fazer backup agora e baixar**) e `npx supabase db push --remote=ID_DA_LOJA`.
4. `git add .`, `git commit` e `git push`: a migração fica guardada no GitHub e o CI testa o banco do zero.

### Acrescentar um campo novo na peça (exemplo: "peso")
1. Numa migração nova (receita acima):
   ```sql
   alter table public.produtos add column if not exists peso numeric(10,3);
   grant insert (peso), update (peso) on public.produtos to authenticated;
   ```
2. Em `src/components/ProdutoForm.jsx`:
   - em `VAZIO`, acrescente `peso: ''`
   - no formulário, copie um `<label>` existente e troque para `peso`
   - em `salvar()`, no objeto `dados`, acrescente `peso: lerNumero(f.peso)`
3. Para mostrar na lista, edite a tabela em `src/pages/Pecas.jsx`.

### Criar uma tela nova
0. O endereço da tela (`#/minhatela`) sai sozinho do `id` em `PAGINAS`.
1. Crie `src/pages/MinhaTela.jsx`, copiando uma tela simples (ex.: `Backup.jsx`) como modelo. Se ela crescer (mais de ~300 linhas), crie uma pasta `src/pages/minhatela/` e separe as partes, como no Balcão.
2. Em `src/App.jsx`:
   - acrescente a tela em `CARREGAR` e a linha `const MinhaTela = lazy(CARREGAR.minhatela)` (ela só é baixada quando alguém abre)
   - acrescente um item em `PAGINAS` (`soAdmin: true` se for só para administrador)
   - acrescente `{pagina === 'minhatela' && <MinhaTela {...props} />}` dentro de `<main>`

### Mudar quem pode fazer o quê
As permissões ficam no banco (linhas `create policy` das migrações):
- `private.is_ativo()` = qualquer usuário ativo
- `private.is_admin()` = só administrador

Exemplo, para deixar **funcionários** cadastrarem fornecedores (numa migração nova):
```sql
drop policy if exists fornecedores_admin on public.fornecedores;
create policy fornecedores_equipe on public.fornecedores for all to authenticated
  using ((select private.is_ativo())) with check ((select private.is_ativo()));
```
Depois tire `soAdmin: true` do item no menu (`App.jsx`).

### Etiquetas: outro tamanho de rolo
`FORMATOS` em `src/components/Etiquetas.jsx`. Copie o bloco `termica` e mude `width`, `height` e `@page size`.

### Publicar uma mudança no site online
Depois de mudar qualquer arquivo de `src/` (ou `index.html`/`public/`), o site online só muda quando você publica:
```
npm version minor
git push --follow-tags
```
O GitHub confere tudo (lint, testes, testes das telas) e publica no Netlify sozinho (`.github/workflows/publicar.yml`). Acompanhe em **Actions › Publicar**; a versão nova aparece no menu, embaixo do nome do usuário. Correção pequena: `npm version patch`.
Cada publicação gasta créditos do Netlify: junte as mudanças e publique uma vez. Mudanças só no banco ou nas Edge Functions não precisam disso. O jeito manual (arrastar a pasta `dist`) continua no `LEIA-ME.md`, Passo 6.

### Atualizar uma função do servidor (Edge Function)
`npx supabase functions deploy NOME --no-verify-jwt --use-api --remote=ID_DA_LOJA` (ex.: `assistente`, `consulta-placa`, `gerenciar-equipe`, `nota-fiscal`).
O CLI junta a pasta `_shared` em cada função. Mudou algo em `_shared/servidor.ts`? Publique as quatro de novo.
A `nota-fiscal` também usa `src/lib/notaFiscal.js` (as regras da pré-nota): mudou esse arquivo? Publique a `nota-fiscal` de novo. Não use o "Via Editor" do Supabase (ele não enxerga a `_shared`).

### Renovar a chave da consulta de placa (vence em 365 dias)
1. Em consultadeplaca.net › Chaves de API, gere uma chave nova.
2. `npx supabase secrets set CONSULTA_PLACA_API_KEY=CHAVE_NOVA --remote=ID_DA_LOJA` (ou Supabase › Edge Functions › **Secrets**).

---

## 5. Cuidados importantes

- **Nunca coloque a chave secreta (`sb_secret_…` / service_role) nem a chave da Anthropic no `.env`.** O `.env` vai para dentro do site. Nele vai só a chave **publishable**. As secretas ficam apenas nos *Secrets* do Supabase.
- **Antes de aplicar uma migração na loja**, teste no projeto de teste e faça um backup em **Backup › Fazer backup agora e baixar**.
- Comandos com `drop table` ou `delete from` **apagam dados**. Só rode se tiver certeza.
- **Não edite uma migração que já foi aplicada.** Para corrigir, crie outra migração.
- **No Netlify, envie só a pasta `dist`**, nunca a `estoque-diesel` inteira (ela tem o `.env` e o código-fonte).
- **Computador compartilhado da loja:** quando o navegador perguntar se quer salvar a senha, clique em **Nunca**. E sempre clique em **Sair** ao terminar.
- Depois de mudar algo no código, teste no ambiente de teste: faça uma venda, uma entrada e um orçamento.

---

## 6. Problemas comuns

| Sintoma | Causa provável / solução |
|---|---|
| Tela "Falta configurar o Supabase" | o arquivo `.env` sumiu ou está com nome errado (não pode ser `.env.txt`) |
| "Você não tem permissão para fazer isso" | a regra do banco não permite essa ação para esse usuário (veja "Mudar quem pode fazer o quê") |
| Erro "função … não foi encontrada" | a Edge Function não foi publicada (`npx supabase functions deploy …`), ou o nome está diferente |
| "Recusou o login na função" | publique a função com `--no-verify-jwt` |
| Erro dizendo que uma tabela ou função não existe | falta aplicar migração: `npx supabase migration list --remote=ID` mostra quais faltam |
| Assistente responde "Não consegui responder" | falta a chave `ANTHROPIC_API_KEY` nos Secrets, ou acabou o crédito na Anthropic |
| Publicar vermelho no GitHub | abra **Actions › Publicar** e veja o passo: testes (nada foi publicado; corrija e crie outra versão), `ENV_PRODUCAO` / `NETLIFY_…` (falta secret) ou etiqueta diferente do `package.json` (use `npm version`) |
| Teste das telas falhou no CI | em **Actions**, abra a execução e baixe **relatorio-testes-das-telas** (tem print e passo a passo); no computador, `npm run test:e2e` |
| CI vermelho no GitHub | abra a aba **Actions**, veja qual passo falhou (lint, testes, build ou banco) e rode o mesmo comando no seu computador |
| Mudei o código e nada aconteceu | confira se o `npm run dev` está rodando e aperte **F5** |
| `npm` dá erro de "execução de scripts" | use `npm.cmd run dev` |
| Mudei o código e o site online não mudou | falta publicar: `npm run build` e **Drop new files** com a pasta `dist` no Netlify; depois **Ctrl + F5** |
| Outro PC abre o endereço e pede login do Netlify | em Netlify › Manage › Who can see it, a **Production** precisa estar **Public** |

---

## 7. Para pedir ajuda

Ao pedir ajuda (ao Claude ou a um programador), diga **qual tela**, **o que você fez** e **o que apareceu**, e mande um print. Se for mudar o banco, peça sempre o SQL junto com a explicação do que ele faz.
