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
 └─────────────────────────────┘             │  - gerenciar-equipe              │
                                             │  - consulta-placa                │
                                             └──────────────────────────────────┘
```

- **As telas ficam no seu computador** (pasta `src/`) e **os dados ficam no Supabase**. Se a luz cair ou o computador quebrar, os dados não se perdem.
- **Quem garante a segurança é o banco, não a tela.** Esconder um botão é só aparência. O que realmente impede um funcionário de ver o lucro, apagar uma venda ou deixar o estoque negativo são as **regras do banco (RLS)** e as **funções**, que ficam nos arquivos `supabase/*.sql`.
- O estoque **nunca é editado direto**. Toda mudança passa por uma **movimentação** (entrada, saída ou ajuste), e o banco recalcula o saldo sozinho (`private.aplicar_movimentacao`).

---

## 2. Mapa das pastas

```
estoque-diesel/
├── .env                      ← endereço e chave pública do Supabase (NÃO compartilhe)
├── index.html                ← título da aba e fontes
├── package.json              ← lista de bibliotecas (React, Vite, Supabase)
├── LEIA-ME.md                ← instalação passo a passo
├── GUIA-DO-CODIGO.md         ← este guia
│
├── src/                      ← O SISTEMA (telas)
│   ├── config.js             ← ★ dados da loja (nome, CNPJ, endereço, telefone, rodapé)
│   ├── styles.css            ← ★ cores, fontes e aparência
│   ├── App.jsx               ← menu lateral e troca de telas
│   ├── supabase.js           ← conexão com o banco
│   ├── util.js               ← funções de apoio (R$, datas, busca, CSV, impressão, placa)
│   ├── main.jsx              ← ponto de entrada (não precisa mexer)
│   ├── lib/code128.js        ← gerador de código de barras
│   ├── pages/                ← uma tela por arquivo
│   │   ├── Painel.jsx  Balcao.jsx  Cotacoes.jsx  Pecas.jsx  Clientes.jsx
│   │   ├── Movimentacoes.jsx  Financeiro.jsx  Pedidos.jsx  Fornecedores.jsx
│   │   └── Relatorios.jsx  Usuarios.jsx (Equipe)  Backup.jsx  Login.jsx
│   └── components/           ← peças reutilizáveis (janelas, formulários, busca, gráficos…)
│
└── supabase/                 ← O BANCO DE DADOS
    ├── schema.sql                         ← 1º: perfis, peças, movimentações, regras
    ├── v2-vendas-clientes-fornecedores.sql← 2º: vendas, clientes, fornecedores, pedidos, fotos, backup
    ├── v2-backup-agendado.sql             ← agendamento do backup diário
    ├── v3-consulta-placa.sql              ← 3º: placas consultadas + campos do veículo
    ├── v4-cotacoes.sql                    ← 4º: cotações
    ├── v5-financeiro.sql                  ← 5º: despesas, fixas, categorias
    └── functions/                         ← funções do servidor (Edge Functions)
        ├── gerenciar-equipe/index.ts      ← criar funcionário, trocar senha
        └── consulta-placa/index.ts        ← consulta de placa (chave da API fica no Supabase)
```

### Qual tela é qual arquivo

| No menu | Arquivo | Quem vê |
|---|---|---|
| Painel | `pages/Painel.jsx` (+ `components/ResumoFinanceiro.jsx`) | todos (o resumo financeiro, só o admin) |
| Balcão | `pages/Balcao.jsx` | todos |
| Cotações | `pages/Cotacoes.jsx` | todos |
| Peças | `pages/Pecas.jsx` (+ `ProdutoForm`, `ProdutoExtras`, `MovForm`, `Historico`, `Importar`, `Etiquetas`) | todos (editar: admin) |
| Clientes | `pages/Clientes.jsx` (+ `ClienteForm`) | todos |
| Movimentações | `pages/Movimentacoes.jsx` | todos |
| Financeiro | `pages/Financeiro.jsx` (+ `Graficos.jsx`) | admin |
| Pedidos de compra | `pages/Pedidos.jsx` | admin |
| Fornecedores | `pages/Fornecedores.jsx` | admin |
| Relatórios | `pages/Relatorios.jsx` | admin |
| Equipe | `pages/Usuarios.jsx` | admin |
| Backup | `pages/Backup.jsx` | admin |

---

## 3. O banco de dados

### Tabelas

| Tabela | Guarda | Criada em |
|---|---|---|
| `perfis` | usuários do sistema (nome, papel admin/funcionário, ativo) | schema.sql |
| `produtos` | peças (códigos, preço, custo, estoque, mínimo, foto, equivalência) | schema.sql |
| `movimentacoes` | toda entrada/saída/ajuste de estoque (histórico que não se apaga) | schema.sql |
| `clientes`, `veiculos` | clientes, frotas e placas | v2 |
| `vendas`, `venda_itens` | vendas do Balcão (guarda o custo da peça no dia da venda) | v2 |
| `fornecedores`, `produto_fornecedores` | fornecedores e quem vende cada peça | v2 |
| `pedidos_compra`, `pedido_itens` | pedidos de compra | v2 |
| `private.backups` | cópias diárias de tudo (últimos 30 dias) | v2 |
| `consultas_placa` | placas já consultadas (evita pagar duas vezes) | v3 |
| `cotacoes`, `cotacao_itens` | cotações/orçamentos | v4 |
| `despesas`, `despesas_fixas`, `despesa_categorias` | financeiro | v5 |

### Funções do banco (regras de negócio importantes)

| Função | O que faz |
|---|---|
| `private.aplicar_movimentacao` | atualiza o estoque a cada movimentação e **bloqueia estoque negativo** |
| `private.criar_perfil` | cria o perfil quando um login é criado (o 1º vira admin) |
| `private.manter_um_admin` | impede que o sistema fique sem nenhum admin |
| `registrar_venda` | grava a venda inteira de uma vez (se faltar estoque de um item, nada é gravado) |
| `cancelar_venda` | cancela (só admin) e devolve as peças ao estoque |
| `receber_pedido` | dá entrada da mercadoria de um pedido e atualiza o custo |
| `lancar_despesas_fixas` | lança as despesas fixas do mês sem duplicar |
| `private.fazer_backup` / `listar_backups` / `baixar_backup` | backup diário |

### Regras de acesso (resumo)
- **Sem login:** não vê nada.
- **Funcionário ativo:** consulta peças, registra entradas e saídas, vende, faz cotações e cadastra clientes.
- **Administrador:** tudo isso, mais custos, lucro, edição de peças, ajustes, cancelamentos, fornecedores, pedidos, financeiro, equipe e backup.
- **Funcionário desativado:** perde o acesso na hora.

---

## 4. Receitas: como fazer as mudanças mais comuns

> **Antes de mexer:** com o `npm run dev` rodando, toda alteração em `src/` aparece no navegador assim que você salva o arquivo. Se algo quebrar, desfaça com **Ctrl + Z** no editor e salve de novo.
> Para editar arquivos, use um editor de código (recomendado: **VS Code**, grátis) ou o Bloco de Notas.

### Dados da loja (recibo, orçamento, pedido)
Arquivo `src/config.js`. Troque nome, razão social, CNPJ, endereço, telefone e o texto do rodapé do recibo.

### Cores
Arquivo `src/styles.css`, no bloco `:root` do começo. Exemplo: `--ambar: #f2a900;` é o amarelo de destaque. Para mudar as cores dos gráficos, use `COR` em `src/components/Graficos.jsx`.

### Formas de pagamento
`FORMAS_PAGAMENTO` em `src/util.js` (muda os nomes que aparecem). Para **criar uma forma nova** (ex.: "Cheque"), é preciso também liberar no banco. No SQL Editor:
```sql
alter table public.vendas drop constraint vendas_forma_pagamento_check;
alter table public.vendas add constraint vendas_forma_pagamento_check
  check (forma_pagamento in ('dinheiro','pix','debito','credito','boleto','prazo','cheque'));
```
Depois acrescente `cheque: 'Cheque',` no `FORMAS_PAGAMENTO`.

### Motivos de "não virou venda"
`MOTIVOS_PERDA` em `src/pages/Cotacoes.jsx`. É só editar a lista.

### Validade padrão da cotação (hoje: 7 dias)
Em `src/pages/Cotacoes.jsx`, procure `Date.now() + 7 * 864e5` e troque o **7**.

### Horário do backup automático
No SQL Editor do Supabase (horário de Brasília **+ 3** = horário do servidor):
```sql
select cron.schedule('backup-diario-estoque', '0 20 * * *', $$ select private.fazer_backup('automatico') $$);
```
Nesse exemplo, `20` = 17h em Brasília. Para 18h, use `21`.

### Categorias de peça (sugestões do cadastro)
`CATEGORIAS` em `src/components/ProdutoForm.jsx`.

### Categorias de despesa
Pelo próprio sistema: **Financeiro › Categorias**.

### Acrescentar um campo novo na peça (exemplo: "peso")
1. No SQL Editor:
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
1. Crie `src/pages/MinhaTela.jsx`, copiando uma tela simples (ex.: `Backup.jsx`) como modelo.
2. Em `src/App.jsx`:
   - importe a tela no topo
   - acrescente um item em `PAGINAS` (`soAdmin: true` se for só para administrador)
   - acrescente `{pagina === 'minhatela' && <MinhaTela {...props} />}` dentro de `<main>`

### Mudar quem pode fazer o quê
As permissões ficam no banco (arquivos `.sql`, nas linhas `create policy`):
- `private.is_ativo()` = qualquer usuário ativo
- `private.is_admin()` = só administrador

Exemplo, para deixar **funcionários** cadastrarem fornecedores:
```sql
drop policy if exists fornecedores_admin on public.fornecedores;
create policy fornecedores_equipe on public.fornecedores for all to authenticated
  using ((select private.is_ativo())) with check ((select private.is_ativo()));
```
Depois tire `soAdmin: true` do item no menu (`App.jsx`).

### Etiquetas: outro tamanho de rolo
`FORMATOS` em `src/components/Etiquetas.jsx`. Copie o bloco `termica` e mude `width`, `height` e `@page size`.

### Quantidade sugerida nos pedidos de compra
`sugestaoQtd` em `src/pages/Pedidos.jsx`. A regra atual é `2 × mínimo − estoque`.

### Publicar uma mudança no site online
Depois de mudar qualquer arquivo de `src/` (ou `index.html`/`public/`), o site online só muda quando você publica de novo:
`npm run build` › no Netlify, app **yokohama-pecas** › **Drop new files** › pasta **`dist`** › no site, **Ctrl + F5**.
Mudanças em `.sql` e Edge Functions não precisam disso. O passo a passo completo está no `LEIA-ME.md`, Passo 6.

### Atualizar uma função do servidor (Edge Function)
Supabase › Edge Functions › escolha a função › aba **Code** › cole o `index.ts` novo da pasta `supabase/functions/...` › **Deploy**. Confira se o **Verify JWT** continua **desligado** em Settings.

### Renovar a chave da consulta de placa (vence em 365 dias)
1. Em consultadeplaca.net › Chaves de API, gere uma chave nova.
2. No Supabase, vá em Edge Functions › **Secrets** › edite `CONSULTA_PLACA_API_KEY` e cole a nova.

---

## 5. Cuidados importantes

- **Nunca coloque a chave secreta (`sb_secret_…` / service_role) no `.env`.** Ela dá acesso total ao banco. No `.env` vai só a chave **publishable**. A secreta fica apenas dentro do Supabase.
- **Antes de rodar um SQL que mexe em tabela existente**, faça um backup em **Backup › Fazer backup agora e baixar**.
- Comandos com `drop table` ou `delete from` **apagam dados**. Só rode se tiver certeza.
- As abas do SQL Editor do Supabase são só rascunhos. O que vale é o que já foi executado (**Run**). Os arquivos da pasta `supabase/` são a "receita" completa do banco.
- **No Netlify, envie só a pasta `dist`**, nunca a `estoque-diesel` inteira (ela tem o `.env` e o código-fonte).
- **Computador compartilhado da loja:** quando o navegador perguntar se quer salvar a senha, clique em **Nunca**. E sempre clique em **Sair** ao terminar.
- Depois de mudar algo no código, teste: faça uma venda, uma entrada e uma cotação de teste.

---

## 6. Problemas comuns

| Sintoma | Causa provável / solução |
|---|---|
| Tela "Falta configurar o Supabase" | o arquivo `.env` sumiu ou está com nome errado (não pode ser `.env.txt`) |
| "Você não tem permissão para fazer isso" | a regra do banco não permite essa ação para esse usuário (veja "Mudar quem pode fazer o quê") |
| Erro "função … não foi encontrada" | a Edge Function não foi publicada, ou o nome está diferente |
| "Recusou o login na função" | desligue o **Verify JWT** nas configurações da função |
| Erro dizendo que uma tabela não existe | falta rodar algum arquivo `.sql` (v2, v3, v4, v5) |
| Mudei o código e nada aconteceu | confira se o `npm run dev` está rodando e aperte **F5** |
| `npm` dá erro de "execução de scripts" | use `npm.cmd run dev` |
| Mudei o código e o site online não mudou | falta publicar: `npm run build` e **Drop new files** com a pasta `dist` no Netlify; depois **Ctrl + F5** |
| Outro PC abre o endereço e pede login do Netlify | em Netlify › Manage › Who can see it, a **Production** precisa estar **Public** |

---

## 7. Para pedir ajuda

Ao pedir ajuda (ao Claude ou a um programador), diga **qual tela**, **o que você fez** e **o que apareceu**, e mande um print. Se for mudar o banco, peça sempre o SQL junto com a explicação do que ele faz.
