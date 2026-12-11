# 🔧 Estoque Diesel — Sistema de Gestão para Autopeças

> 🚧 **Em desenvolvimento.** Sistema feito para uma autopeças real de linha diesel (vans e micro-ônibus), onde está sendo **testado** para uso no dia a dia da loja.
>
> 🌐 **Versão publicada:** https://yokohama-pecas.netlify.app (acesso restrito com login, pois usa dados reais da loja)

Sistema web de **estoque, vendas no balcão, orçamentos, compras, contas a receber e financeiro**, com controle de acesso por perfil. O back-end é todo feito em **Supabase**: PostgreSQL, autenticação, RLS, Storage e Edge Functions.

[![CI](https://github.com/yokohamacaio62-afk/estoque-diesel/actions/workflows/ci.yml/badge.svg)](https://github.com/yokohamacaio62-afk/estoque-diesel/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)
![TypeScript](https://img.shields.io/badge/Edge%20Functions-TypeScript-3178C6?logo=typescript&logoColor=white)
![Netlify](https://img.shields.io/badge/Deploy-Netlify-00C7B7?logo=netlify&logoColor=white)

![Painel](docs/painel.png)

---

## ✅ Funcionalidades

- **Peças:** código interno, código original (OEM), código do fabricante, marca, aplicação por veículo, localização na prateleira, foto e estoque mínimo.
- **Busca rápida:** encontra a peça por qualquer código (ignorando pontos, traços e espaços), pela descrição, pela marca ou pelo veículo.
- **Balcão:** venda com cliente e veículo, desconto, forma de pagamento e recibo para impressão.
- **Orçamentos:** com envio do texto pronto pelo WhatsApp e, para o administrador, a **margem de lucro de cada peça** e do orçamento inteiro.
- **Clientes:** endereço completo com busca automática pelo CEP, inscrição estadual, contato, vendedor responsável e veículos com chassi e série do motor.
- **Venda a prazo e contas a receber:** liberação, prazo e limite de crédito por cliente (validados no banco), vencimento, pagamentos parciais, cobrança pelo WhatsApp e controle de atrasados.
- **Dados fiscais da peça:** NCM, medidas e peso.
- **Pedidos de compra:** pedido ao fornecedor e entrada no estoque quando a mercadoria chega.
- **Movimentações:** histórico de toda entrada, saída e ajuste, com quem fez, quando e o documento (NF/OS).
- **Financeiro:** despesas fixas e variáveis, lucro líquido, margem, ponto de equilíbrio, contas a pagar × a receber e **relatório em PDF** (semana, mês ou período).
- **Bancos:** saldo por conta, extrato, Pix entrando no banco escolhido e pagamento de pedido de compra debitando do banco.
- **Modo offline (PWA):** sem internet, o balcão continua vendendo; vendas, orçamentos e clientes novos ficam numa fila local (IndexedDB) e sobem sozinhos quando a conexão volta, sem duplicar (chave de idempotência) e com a data/hora original.
- **Relatórios e gráficos**, exportação para Excel e importação de peças por planilha CSV.
- **Etiquetas com código de barras** (Code 128), geradas no próprio sistema.
- **Consulta de veículo pela placa**, por meio de uma API externa chamada de uma Edge Function.
- **Equipe:** dois perfis (funcionário e administrador), com cadastro de usuários pelo próprio sistema.
- **Backup automático diário**, agendado no banco com `pg_cron`.
- **Histórico de alterações (auditoria):** quem mudou preço, custo, limite de crédito, bancos e papéis da equipe, com antes e depois, gravado por gatilhos no banco.
- **Assistente com IA:** o vendedor pergunta em português e o Claude (API da Anthropic) busca no estoque via *tool use* antes de responder — sem inventar peça, preço ou estoque.

## 🔐 Segurança

- **Row Level Security (RLS) ativado em todas as tabelas.** Funcionário e administrador têm permissões diferentes, e o funcionário não vê custo nem lucro.
- **As regras de negócio ficam no banco de dados**, não só na tela: o estoque nunca fica negativo, e as movimentações não podem ser apagadas nem editadas.
- **Cadastro público desligado.** Só o administrador cria os logins.
- **Chaves secretas ficam apenas nas Edge Functions** (variáveis do servidor). O front-end usa só a chave *publishable*.
- **Dados da loja e chaves ficam no `.env`**, fora do repositório.

## 🛠️ Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | React 19 + Vite |
| Banco de dados | PostgreSQL (Supabase), com funções, gatilhos e RLS |
| Autenticação | Supabase Auth |
| Arquivos | Supabase Storage (fotos das peças) |
| Funções de servidor | Supabase Edge Functions (TypeScript/Deno) |
| IA | Claude Haiku 5.5 (API da Anthropic) com tool use sobre uma busca SQL sem acentos |
| Banco: versões | Supabase CLI (migrations) + ambiente de teste separado (staging) |
| Agendamento | pg_cron (backup diário) |
| Offline | Service Worker + IndexedDB (fila com idempotência) |
| Testes | Vitest + Testing Library (front) e testes SQL das regras de negócio (banco) |
| CI | GitHub Actions: ESLint, testes e build a cada push; verificação de disponibilidade de hora em hora; Dependabot |
| Monitoramento | Sentry (erros do front, opcional) |
| Deploy | Netlify |

## 🧱 Estrutura

```
├── .github/workflows/  # CI (testes + build) e Vigia (site e banco no ar)
├── src/
│   ├── pages/        # Painel, Balcão, Orçamentos, Peças, Contas a receber, Financeiro, Bancos...
│   ├── components/   # Busca de peça, formulários, gráficos, etiquetas, status de conexão...
│   ├── lib/          # Modo offline, sincronização, relatório PDF, monitoramento
│   ├── testes/       # Testes automáticos do front (npm test)
│   ├── config.js     # Dados da loja (lidos do .env)
│   └── supabase.js   # Conexão com o banco
└── supabase/
    ├── migrations/   # Todas as versões do banco (Supabase CLI): v1 → v17
    ├── tests/        # Testes das regras de negócio no PostgreSQL (rodam no CI)
    └── functions/    # Edge Functions: gerenciar-equipe, consulta-placa, assistente (IA)
```

## ▶️ Como rodar

O passo a passo completo, incluindo a criação do banco no Supabase, está em [`LEIA-ME.md`](LEIA-ME.md). Para entender o código, veja o [`GUIA-DO-CODIGO.md`](GUIA-DO-CODIGO.md).

```bash
git clone https://github.com/yokohamacaio62-afk/estoque-diesel.git
cd estoque-diesel
cp .env.example .env    # preencha com a URL e a chave publishable do seu Supabase
npm install
npm run dev
npm test               # testes automáticos
```

## 🗺️ Roadmap

- [x] Estoque, movimentações e controle de acesso por perfil
- [x] Balcão, orçamentos, pedidos de compra e financeiro
- [x] Venda a prazo com contas a receber
- [x] Deploy no Netlify
- [x] Modo offline
- [x] Testes automatizados e CI (GitHub Actions)
- [ ] Testes na loja e ajustes a partir do uso real
- [x] **Assistente virtual com IA** para buscar peças em linguagem natural ("qual filtro serve na Sprinter 311?")
- [x] Histórico de alterações, ESLint, Dependabot, migrações com Supabase CLI e ambiente de teste

## 👤 Autor

**Caio Issao Yokohama**, estudante de Engenharia de Software (FIAP)

[LinkedIn](https://www.linkedin.com/in/caio-yokohama-b900bb339) · [GitHub](https://github.com/yokohamacaio62-afk) · yokohamacaio62@gmail.com
