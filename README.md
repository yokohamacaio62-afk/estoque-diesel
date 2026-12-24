# 🔧 Estoque Diesel — Sistema de Gestão para Autopeças

> 🚧 **Em desenvolvimento.** Sistema feito para uma autopeças real de linha diesel (vans e micro-ônibus), onde está sendo **testado** para uso no dia a dia da loja.
>
> 🌐 **Versão publicada:** https://yokohama-pecas.netlify.app (acesso restrito com login, pois usa dados reais da loja)

Sistema web de **estoque, vendas no balcão, orçamentos, compras, contas a receber e financeiro**, com controle de acesso por perfil e funcionamento **sem internet**. O back-end é todo feito em **Supabase**: PostgreSQL, autenticação, RLS, Storage e Edge Functions.

[![CI](https://github.com/yokohamacaio62-afk/estoque-diesel/actions/workflows/ci.yml/badge.svg)](https://github.com/yokohamacaio62-afk/estoque-diesel/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)
![TypeScript](https://img.shields.io/badge/Edge%20Functions-TypeScript-3178C6?logo=typescript&logoColor=white)
![Netlify](https://img.shields.io/badge/Deploy-Netlify-00C7B7?logo=netlify&logoColor=white)

## 🖥️ Telas

> Imagens tiradas do **ambiente de teste**, com dados de exemplo (nenhum dado real da loja).

| Painel | Balcão | Financeiro |
|---|---|---|
| ![Painel](docs/painel.png) | ![Balcão](docs/balcao.png) | ![Financeiro](docs/financeiro.png) |

---

## ✅ Funcionalidades

- **Peças:** código interno, código original (OEM), código do fabricante, marca, aplicação por veículo, localização na prateleira, foto e estoque mínimo.
- **Busca rápida:** encontra a peça por qualquer código (ignorando pontos, traços e espaços), pela descrição, pela marca ou pelo veículo.
- **Balcão:** venda com cliente e veículo, desconto, forma de pagamento e recibo para impressão.
- **Orçamentos:** com envio do texto pronto pelo WhatsApp e, para o administrador, a **margem de lucro de cada peça** e do orçamento inteiro.
- **Clientes e fornecedores:** cadastro preenchido pelo **CNPJ** (Receita Federal, via BrasilAPI) e endereço completo com busca automática pelo CEP, inscrição estadual, contato, vendedor responsável e veículos com chassi e série do motor.
- **Venda a prazo e contas a receber:** liberação, prazo e limite de crédito por cliente (validados no banco), vencimento, pagamentos parciais, cobrança pelo WhatsApp e controle de atrasados.
- **Dados fiscais da peça:** NCM, medidas e peso.
- **Pedidos de compra:** pedido ao fornecedor (texto, **PDF ou Excel pelo WhatsApp**, com o código de cada peça), marcadores com data (urgente, aguardando complemento, produtos em falta), entrada no estoque com **imposto % e NCM** por peça e **boletos da nota** com vencimento, pagos um a um.
- **Movimentações:** histórico de toda entrada, saída e ajuste, com quem fez, quando e o documento (NF/OS).
- **Financeiro:** despesas fixas e variáveis (pagas pelo banco escolhido, com data e juros), lucro líquido, margem, ponto de equilíbrio, contas a pagar × a receber, **calendário de contas por dia** (a pagar e a receber, com PDF) e **relatório em PDF** (semana, mês ou período).
- **Bancos:** saldo por conta, extrato, Pix entrando no banco escolhido e pagamento de pedido de compra debitando do banco.
- **Modo offline (PWA):** sem internet, o balcão continua vendendo; vendas, orçamentos e clientes novos ficam numa fila local (IndexedDB) e sobem sozinhos quando a conexão volta, sem duplicar (chave de idempotência) e com a data/hora original.
- **Histórico de alterações (auditoria):** quem mudou preço, custo, limite de crédito, bancos e papéis da equipe, com o valor de antes e o de depois, gravado por gatilhos no banco.
- **Endereço por tela** (`#/balcao`, `#/financeiro`…): F5 mantém a tela, o "voltar" funciona e dá para mandar o link.
- **Relatórios e gráficos**, exportação para Excel e importação de peças por planilha CSV.
- **Etiquetas com código de barras** (Code 128), geradas no próprio sistema.
- **Consulta de veículo pela placa**, por meio de uma API externa chamada de uma Edge Function.
- **Equipe:** dois perfis (funcionário e administrador), com cadastro de usuários pelo próprio sistema.
- **Backup automático diário**, agendado no banco com `pg_cron`.
- **Assistente com IA** *(pronto no código, ativação na loja pendente)*: o vendedor pergunta em português e o Claude (API da Anthropic) busca no estoque via *tool use* antes de responder, sem inventar peça, preço ou estoque. A lógica tem testes automáticos com respostas simuladas; falta configurar a chave da API em produção.

## 🔐 Segurança

- **Row Level Security (RLS) ativado em todas as tabelas.** Funcionário e administrador têm permissões diferentes, e o funcionário não vê custo nem lucro. Algumas tabelas também limitam quais colunas cada um pode editar.
- **As regras de negócio ficam no banco de dados**, não só na tela: o estoque nunca fica negativo, o limite de crédito é conferido na venda, e as movimentações não podem ser apagadas nem editadas.
- **Trilha de auditoria:** mudanças de preço, custo, crédito, bancos e papéis da equipe ficam registradas com usuário e horário. Pelo sistema, ninguém consegue editar nem apagar esse histórico, nem o administrador.
- **Cadastro público desligado.** Só o administrador cria os logins.
- **Chaves secretas ficam apenas nas Edge Functions** (segredos do servidor, incluindo a chave da IA). O front-end usa só a chave *publishable*.
- **Ambiente de teste separado:** outro projeto Supabase, com outro banco, para testar mudanças antes de aplicar na loja.
- **Dados da loja e chaves ficam no `.env`**, fora do repositório.
- **Dependências vigiadas:** o Dependabot abre pedidos de atualização, e cada um só entra depois de passar no CI.

## 🛠️ Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | React 19 + Vite (telas carregadas sob demanda) |
| Banco de dados | PostgreSQL (Supabase), com funções, gatilhos e RLS |
| Autenticação | Supabase Auth |
| Arquivos | Supabase Storage (fotos das peças; PDFs e planilhas dos pedidos, pasta privada com link que vence) |
| Funções de servidor | Supabase Edge Functions (TypeScript/Deno) |
| IA | Claude Haiku 5.5 (API da Anthropic) com tool use sobre uma busca SQL sem acentos |
| Banco: versões | Supabase CLI (migrations) + ambiente de teste separado (staging) |
| Agendamento | pg_cron (backup diário) |
| Offline | Service Worker + IndexedDB (fila com idempotência) |
| Testes | Vitest + Testing Library (funções e a conta do Balcão), Playwright (telas num navegador de verdade, contra um Supabase falso) e testes SQL das regras de negócio |
| Qualidade | ESLint + Dependabot |
| CI/CD | GitHub Actions: lint, testes, testes das telas e build a cada push; **publicação no Netlify ao criar uma versão** (tag), só se tudo passar; verificação de disponibilidade de hora em hora |
| Monitoramento | Sentry (erros do front, opcional) |
| Deploy | Netlify |

## 🧱 Estrutura

```
├── .github/
│   ├── workflows/    # CI (lint, testes, telas, build), Publicar (versão → Netlify) e Vigia
│   └── dependabot.yml
├── e2e/              # Testes das telas (Playwright) + Supabase falso com dados de exemplo
├── docs/             # Imagens do README
├── src/
│   ├── pages/        # As telas; as grandes têm pasta (balcao/, cotacoes/, pedidos/, financeiro/, clientes/, bancos/…)
│   ├── components/   # Busca de peça, formulários, assistente, status de conexão... (ui/: janela, avisos, gráficos)
│   ├── styles/       # Aparência: tema.css (cores claro e escuro), componentes, telas
│   ├── lib/          # Lógica: conexão, dados da loja, formatos, datas, documentos (CEP, CNPJ), modo offline, sincronização, PDF, Excel, bancos, tema
│   │   └── api/      # Todas as consultas ao banco, uma função por consulta
│   └── testes/       # Testes automáticos do front (npm test)
└── supabase/
    ├── migrations/   # Todas as versões do banco (Supabase CLI): v1 → v24
    ├── tests/        # Testes das regras de negócio no PostgreSQL (rodam no CI)
    └── functions/    # Edge Functions: gerenciar-equipe, consulta-placa, assistente (IA)
```

## ▶️ Como rodar

O passo a passo completo está em [`LEIA-ME.md`](LEIA-ME.md). Para entender o código, veja o [`GUIA-DO-CODIGO.md`](GUIA-DO-CODIGO.md).

**1. Instalar**
```bash
git clone https://github.com/yokohamacaio62-afk/estoque-diesel.git
cd estoque-diesel
npm install
```

**2. Criar o banco** (crie um projeto em [supabase.com](https://supabase.com) e copie o *Project ID*)
```bash
npx supabase login
npx supabase db push --remote=SEU_PROJECT_ID   # cria tabelas, regras, gatilhos e funções (v1 → v24)
```

**Só para ver funcionando (sem banco):** `npm run demo` abre o sistema com dados de exemplo; entre com qualquer e-mail e senha.

**3. Configurar e abrir**
```bash
cp .env.example .env    # preencha com a URL e a chave publishable do seu projeto
npm run dev
```
Crie o primeiro usuário em *Authentication › Users › Add user* no Supabase: ele vira administrador automaticamente.

**Comandos úteis**

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o sistema ligado ao banco do `.env` |
| `npm run dev:teste` | Abre o sistema ligado ao banco de teste (`.env.teste`), com a faixa "AMBIENTE DE TESTE" |
| `npm run lint` | Confere o código (ESLint) e a formatação (Prettier) |
| `npm run formatar` | Arruma a formatação de todo o código (Prettier) |
| `npm run demo` | Abre o sistema com dados de exemplo, sem Supabase (qualquer e-mail e senha) |
| `npm test` | Roda os testes automáticos (funções, conta do Balcão, lógica da IA) |
| `npm run test:e2e` | Testes das telas num navegador de verdade (1ª vez: `npx playwright install chromium`) |
| `npm version minor` + `git push --follow-tags` | Cria uma versão: o GitHub confere e publica no Netlify |
| `npm run build` | Gera a versão de produção na pasta `dist` |
| `npx supabase migration list --remote=ID` | Mostra quais versões do banco já foram aplicadas |

Os testes do banco (`supabase/tests`) rodam no CI, num PostgreSQL 16 criado a cada push. O último (`90-seguranca.sql`) reprova o CI se alguma tabela ficar sem RLS, se uma view passar por cima do RLS ou se uma função puder ser chamada sem login.

## 🗺️ Roadmap

- [x] Estoque, movimentações e controle de acesso por perfil
- [x] Balcão, orçamentos, pedidos de compra e financeiro
- [x] Venda a prazo com contas a receber
- [x] Bancos, relatório financeiro em PDF e contas a pagar × a receber
- [x] Deploy no Netlify
- [x] Modo offline
- [x] Testes automatizados e CI (GitHub Actions)
- [x] Histórico de alterações, ESLint, Dependabot, migrações com Supabase CLI e ambiente de teste
- [x] Testes das telas (Playwright), endereço por tela e publicação automática por versão (CI/CD)
- [ ] **Assistente com IA** para buscar peças em linguagem natural ("qual filtro serve na Sprinter 311?"): pronto no código, falta ativar na loja
- [ ] Testes na loja e ajustes a partir do uso real
- [ ] Integração com o sistema de faturamento da loja (nota fiscal e marketplaces)

## 👤 Autor

**Caio Issao Yokohama**, estudante de Engenharia de Software (FIAP)

[LinkedIn](https://www.linkedin.com/in/caio-yokohama-b900bb339) · [GitHub](https://github.com/yokohamacaio62-afk) · yokohamacaio62@gmail.com
