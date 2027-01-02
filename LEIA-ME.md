# Estoque Diesel: sistema de estoque de peças

> Para entender o código e saber onde mexer em cada coisa, veja o **GUIA-DO-CODIGO.md**.

Sistema para controlar o estoque de peças da linha diesel (micro-ônibus, vans etc.):

- **Cadastro de peças:** código interno, código original/OEM, código do fabricante, marca, categoria, aplicação (veículos), localização na prateleira, custo, preço e estoque mínimo.
- **Entradas, saídas e ajustes de inventário:** o estoque se atualiza sozinho e cada movimento fica registrado, com quem fez, quando, a NF ou OS e o cliente ou fornecedor.
- **Busca rápida:** acha a peça por qualquer código (ignora pontos, traços e espaços), pela descrição, pela marca ou pelo veículo.
- **Alerta de estoque baixo**, mais um painel com o valor total do estoque.
- **Importação de planilha CSV** para o cadastro inicial e exportação para Excel.
- **Dois níveis de acesso:** veja a tabela abaixo.

| | Funcionário | Administrador |
|---|---|---|
| Consultar peças e histórico | ✅ | ✅ |
| Registrar entrada e saída | ✅ | ✅ |
| Ver custo e valor do estoque | ❌ | ✅ |
| Cadastrar, editar e importar peças | ❌ | ✅ |
| Ajuste de inventário | ❌ | ✅ |
| Gerenciar a equipe | ❌ | ✅ |

O sistema também tem estas proteções:
- O estoque **nunca fica negativo**. Uma saída maior que o saldo é bloqueada.
- Nenhuma movimentação pode ser apagada ou editada. Se algo foi lançado errado, faça uma movimentação contrária ou um ajuste.
- Essas regras ficam no próprio banco de dados, não só na tela.

---

## Passo 1: criar o banco de dados (grátis)

1. Crie uma conta em **https://supabase.com** e clique em **New project**.
   - Escolha um nome (ex.: `estoque-loja`) e uma senha forte para o banco. Guarde essa senha.
   - Em **Region**, escolha **South America (São Paulo)**.
2. Quando o projeto terminar de criar, copie o **Project ID** em **Project Settings › General**.
3. No PowerShell, dentro da pasta do projeto, crie o banco inteiro de uma vez (todas as versões, v1 → v23):
   ```
   npm install
   npx supabase login
   npx supabase db push --remote=PROJECT_ID
   ```
   Ele lista as migrações e pergunta se pode aplicar: responda **Y**. Tem que terminar com *"Finished supabase db push"*.

## Passo 2: bloquear cadastro público (importante)

No Supabase, abra **Authentication** › **Sign In / Providers** (pode aparecer como *Settings*) e **desligue** a opção **"Allow new users to sign up"**. Assim só você cria os logins.

## Passo 3: criar o seu login (administrador)

**Authentication** › **Users** › **Add user** › **Create new user**
- Coloque seu e-mail e uma senha, e marque **Auto Confirm User**.
- **O primeiro usuário criado vira administrador automaticamente.**

Os funcionários são criados do mesmo jeito. Cada um aparece **desativado** na tela **Equipe** do sistema. Clique em **Ativar** para liberar o acesso.

## Passo 4: pegar as chaves de conexão

No Supabase, clique em **Connect** (no topo) ou abra **Project Settings** › **API Keys**. Copie:
- a **Project URL** (algo como `https://abcdefgh.supabase.co`)
- a chave **publishable** (começa com `sb_publishable_`). Se o projeto mostrar só a *anon key*, use ela.

> ⚠️ Nunca use a chave **secret** / **service_role** no sistema. Ela dá acesso total ao banco.

Nesta pasta, copie o arquivo `.env.example` para um arquivo novo chamado **`.env`** e preencha:

```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_KEY=sb_publishable_xxxxxxxx
```

## Passo 4.1: criar funcionários pela tela "Equipe" (opcional)

Para cadastrar funcionários e trocar senhas direto no sistema:

1. Publique a função pelo Supabase CLI (veja V16 › "Supabase CLI e migrações" para instalar e entrar):
   `npx supabase functions deploy gerenciar-equipe --no-verify-jwt --use-api --remote=ID_DA_LOJA`
2. O `--no-verify-jwt` é de propósito: o próprio código confere se quem chamou é um administrador.

> As funções usam a pasta `supabase/functions/_shared` (partes comuns). Por isso **não dá mais para colar o `index.ts` no editor do Supabase** ("Via Editor"): publique sempre pelo CLI, que junta os arquivos sozinho.

## Passo 5: rodar no computador

1. Instale o **Node.js 22 ou mais novo**: https://nodejs.org (baixe a versão "LTS").
2. Abra um terminal nesta pasta. No Windows: clique com o botão direito na pasta › *Abrir no Terminal*.
3. Rode:

```
npm install
npm run dev
```

4. Abra **http://localhost:5173** no navegador e entre com o login do Passo 3.

## Passo 6: o sistema online (já feito)

O sistema está no ar em **https://yokohama-pecas.netlify.app**. Abre em qualquer computador ou celular, e só entra quem tem login criado na tela **Equipe**.

Como ficou configurado:
- **Netlify** (conta "Sign up with GitHub"): nome do app `yokohama-pecas`. Em Manage › Who can see it: **Production = Public** e **Deploy Preview = Private**.
- **Supabase** › Authentication › URL Configuration › **Site URL** = `https://yokohama-pecas.netlify.app`.
- No celular, abra o endereço e use **"Adicionar à tela inicial"** para ele ficar como aplicativo.

### Como atualizar o site depois de mudar o código

**Jeito principal (V17): criar uma versão.** Depois de configurar uma vez (seção V17, item 4), é só:
```
npm version minor
git push --follow-tags
```
O GitHub confere tudo e publica sozinho. O número da versão aparece no menu, embaixo do seu nome (ex.: "Administrador · v1.18.0").

**Jeito manual (se precisar):**
1. Na pasta `estoque-diesel`, clique na barra de endereço do Explorador, digite `cmd` e aperte Enter.
2. Rode `npm run build`. Espere aparecer **✓ built**.
3. No Netlify, abra o app **yokohama-pecas**, clique em **Drop new files** e escolha a pasta **`dist`**. Não escolha a pasta `estoque-diesel` inteira, porque ela tem o `.env`.
4. Abra o site e aperte **Ctrl + F5** para ver a versão nova.

Mudanças só no banco (arquivos `.sql`) ou nas Edge Functions **não** precisam desse passo: elas valem na hora para todos.

> **Não use a caixa "Ask an agent…" do Netlify** nem o botão **Publish** de uma versão criada por ela. Isso é a IA do Netlify e pode alterar o sistema.
>
> A chave *publishable* fica visível no site, e isso é normal. Quem não tem login não consegue ver nem alterar nada, porque as regras de acesso ficam no banco de dados.

---

## Cadastrar as peças de uma vez (planilha)

Na tela **Peças**, clique em **Importar** › **Baixar planilha modelo**. Preencha no Excel e depois use **Arquivo › Salvar como › CSV**.

Colunas aceitas: `codigo`, `codigo original`, `codigo fabricante`, `descricao`, `marca`, `categoria`, `aplicacao`, `localizacao`, `unidade`, `custo`, `preco venda`, `estoque minimo`, `estoque`.

- Só `codigo` e `descricao` são obrigatórias.
- A coluna `estoque` vira uma entrada de "Estoque inicial".
- Códigos que já existem são ignorados. Você pode importar de novo sem duplicar.

## Dicas de uso

- **Inventário:** conte a prateleira e use **Ajuste** (só admin). O sistema registra quanto tinha e quanto ficou.
- **Peça que saiu de linha:** em vez de excluir, edite e desmarque **Peça ativa**. O histórico continua guardado.
- **Backup:** exporte o CSV de **Peças** e de **Movimentações** de vez em quando. O Supabase também guarda backups do banco.
- No plano grátis, o Supabase pode **pausar o projeto depois de alguns dias sem uso**. Se isso acontecer, entre no painel do Supabase e clique em *Restore*. Com uso diário, isso não acontece.

> **Histórico.** As seções V2 a V14 abaixo contam como o banco da loja foi atualizado na época, colando os arquivos no SQL Editor. Esses arquivos agora são as migrações de `supabase/migrations/` (por exemplo, `supabase/v3-consulta-placa.sql` virou `…_v3_consulta_placa.sql`). Numa instalação nova não precisa rodar nada disso: o `npx supabase db push` do Passo 1 já aplica tudo.

## Atualização V2 (vendas, clientes, fornecedores, relatórios, backup)

No Supabase, rode no SQL Editor, **nesta ordem**:
1. `supabase/v2-vendas-clientes-fornecedores.sql`
2. `supabase/v2-backup-agendado.sql` (backup automático todo dia às 17h)

Para mudar o nome da loja que sai no recibo e no pedido de compra, edite as linhas `VITE_LOJA_…` do `.env` (os valores padrão ficam em `src/lib/config.js`).

Novidades:
- **Balcão:** venda com várias peças, desconto (R$ ou %), forma de pagamento, troco, cliente/veículo e recibo. **F2** finaliza. Aceita leitor de código de barras.
- **Clientes:** frotas e veículos (placa, modelo, nº da frota), com histórico de peças por veículo.
- **Pedidos de compra** (admin): gerados a partir do estoque baixo, enviados por WhatsApp. Ao receber a mercadoria, a entrada no estoque é automática.
- **Fornecedores** (admin): ligados a cada peça, com código e custo no fornecedor.
- **Peças:** foto, peças equivalentes (a busca mostra as equivalentes) e etiquetas com código de barras (folha A4 ou rolo térmico 50×30).
- **Relatórios** (admin): faturamento, lucro, mais vendidas e peças paradas.
- **Backup** (admin): cópias diárias dos últimos 30 dias, mais um botão para baixar o backup.

## Atualização V3: consulta de veículo pela placa

Com a placa, o sistema mostra marca, modelo, versão, ano, cor, combustível, cidade e valor FIPE. Usa a API do consultadeplaca.net: as primeiras 20 consultas são grátis e depois custa cerca de R$ 0,07 por placa, pago com saldo pré-pago via Pix. Placas já consultadas ficam guardadas no banco, então consultar de novo a mesma placa não gera cobrança.

1. Supabase › SQL Editor: rode `supabase/v3-consulta-placa.sql`.
2. Crie uma conta em consultadeplaca.net/desenvolvedores, aceite os termos da API e gere uma chave no painel.
3. Supabase › Edge Functions › Secrets: crie o segredo `CONSULTA_PLACA_API_KEY` com essa chave.
4. Publique a função pelo Supabase CLI: `npx supabase functions deploy consulta-placa --no-verify-jwt --use-api --remote=ID_DA_LOJA`.
5. Para testar sem gastar, use as placas TST0001 (encontra um veículo), TST0002 (não encontra) e TST0003 (simula o serviço fora do ar).

## Atualização V4: cotações

Rode `supabase/v4-cotacoes.sql` no SQL Editor.

- **Cotações:** orçamento com peças do estoque ou itens sem cadastro (para encomendar), cliente ou só o nome e telefone de quem pediu, placa, desconto e validade. Dá para imprimir e enviar por WhatsApp.
- **Virou venda:** abre o Balcão com as peças da cotação. Ao finalizar, a cotação fica marcada com o número da venda.
- **Não virou venda:** pede o motivo (preço, falta de peça, prazo…). A tela mostra a taxa de conversão e os principais motivos.

## Atualização V5: financeiro

Rode `supabase/v5-financeiro.sql` no SQL Editor. A tela **Financeiro** só aparece para administradores.

- Mostra vendas, lucro bruto (vendas menos o custo das peças), despesas da loja e **lucro líquido** do mês, com comparação com o mês anterior e o ponto de equilíbrio.
- Tem gráficos de 12 meses (vendas × gastos e lucro líquido), as despesas por categoria e uma tabela mês a mês.
- **Despesas:** você lança salários, luz, água, aluguel… com categoria, vencimento e se já foi pago. As categorias são editáveis.
- **Despesas fixas:** você cadastra uma vez. Depois, em cada mês, o botão **Lançar fixas do mês** cria todas de uma vez, sem duplicar.

## Atualização V6: endereço do cliente, chassi e série do motor

Rode `supabase/v6-endereco-chassi.sql` no SQL Editor.

- **Cliente:** novo bloco **Endereço** com CEP, rua, número, complemento, bairro, cidade e estado. Ao digitar o CEP completo, rua, bairro, cidade e estado são preenchidos sozinhos (serviço gratuito ViaCEP). O endereço aparece na ficha do cliente, no recibo e no orçamento.
- **Veículo:** o campo "Nº da frota" foi trocado por **Nº do chassi** e **Série do motor**. Os dois aparecem no cadastro, na busca do Balcão/Cotações (dá para buscar pelo chassi), no recibo e no orçamento.
- Os números de frota já digitados não se perdem: a atualização copia cada um para as **Observações** do veículo (ex.: "Frota: 12").

## Atualização V7: NCM, medidas e peso da peça

Rode `supabase/v7-ncm-medidas.sql` no SQL Editor.

- **Peça:** novo bloco **Fiscal e medidas** com **NCM** (classificação fiscal, 8 números, mostrado como 0000.00.00), **altura, largura e comprimento** em centímetros e **peso** em quilos. Todos são opcionais.
- Dá para **buscar a peça pelo NCM** na tela de Peças e no Balcão.
- A **importação** por planilha aceita as colunas `ncm`, `altura cm`, `largura cm`, `comprimento cm` e `peso kg` (a planilha modelo já vem com elas), e a **exportação** também traz esses dados.

## Atualização V8: dados do cliente, vendedor e venda a prazo (contas a receber)

Rode `supabase/v8-cliente-prazo-receber.sql` no SQL Editor.

- **Cliente:** novos campos **Inscrição estadual (IE)**, **País**, **Contato** (pessoa que atende) e **Vendedor responsável** (alguém da equipe). Na lista de clientes dá para filtrar por vendedor ou por **Meus clientes**.
- **Venda a prazo:** no cadastro do cliente, o administrador marca se ele pode comprar **a prazo / boleto**, o **prazo em dias** e o **limite de crédito** (vazio = sem limite). Funcionário não consegue mudar isso (o banco bloqueia).
- **Balcão:** ao escolher **A prazo** ou **Boleto**, aparece o **vencimento** (data de hoje + prazo do cliente, dá para mudar), quanto o cliente já deve e o limite. Cliente não liberado ou venda que passa do limite **não é finalizada**. O recibo mostra o vencimento.
- **Contas a receber** (novo item no menu): tudo que os clientes devem, com **em aberto, atrasado, vence em 7 dias e recebido no mês**. Botões **Receber** (aceita pagamento parcial), **Cobrar** (abre o WhatsApp do cliente com a mensagem pronta) e **Detalhes**. Administrador pode **desfazer** um recebimento lançado errado e **mudar o vencimento**.
- Venda cancelada cancela a conta a receber junto. Se o cliente já tinha pago uma parte, combine a devolução.
- As vendas a prazo/boleto feitas **antes** desta atualização também entram em Contas a receber (vencimento = data da venda + prazo do cliente).

## Atualização V9: "Cotações" agora se chama "Orçamentos"

Não precisa rodar nada no Supabase, é só publicar o site de novo.

- O menu e as telas passaram a se chamar **Orçamentos** (o nome interno no banco continua `cotacoes`).
- O campo **"Válida até"** saiu do orçamento (da tela, da impressão e do WhatsApp).
- O **administrador** vê a **margem de lucro** de cada peça do orçamento — (preço − custo) ÷ preço, usando o custo atual da peça: verde a partir de 15%, amarela abaixo de 15% e vermelha quando o preço está abaixo do custo. Embaixo aparece a margem e o lucro do orçamento inteiro, já com o desconto. Funcionário não vê.

## Atualização V10: aplicação em bloco, preço pela % e vendas no pedido de compra

Não precisa rodar nada no Supabase, é só publicar o site de novo.

- **Aplicação da peça:** agora é um campo de várias linhas (um veículo por linha) e, na lista de Peças, aparece em um bloco com as quebras de linha.
- **Custo → % → preço de venda:** no cadastro da peça, digite o custo e a **% sobre o custo** e o preço de venda é calculado sozinho (custo × (1 + %)). Se mudar o custo, o preço acompanha mantendo a %. Se digitar o preço direto, a % se ajusta. Embaixo do preço aparece a **margem sobre a venda** (a mesma conta usada nos orçamentos). Ex.: 100% sobre o custo = 50% de margem sobre a venda.
- **Pedido de compra:** cada peça do pedido mostra quanto foi **vendido nos últimos 30, 60 e 90 dias** (só vendas concluídas; os períodos são acumulados). Passe o mouse no número de 90 dias para ver a média por mês.

## Atualização V11: bancos (para onde foi o Pix)

Rode `supabase/v11-bancos.sql` no SQL Editor.

- **Bancos** (novo item no menu, só administrador): cadastre as contas que recebem dinheiro — Bradesco, Mercado Pago, Nubank… — com tipo (banco, carteira digital, maquininha) e detalhes (agência/conta, chave Pix). Marque um como **padrão**. A tela mostra quanto cada banco recebeu no Pix nos últimos 30 dias.
- **Balcão:** quando o pagamento é **Pix**, aparece **"Banco que recebeu o Pix"** (o padrão já vem escolhido). A lista de vendas mostra "Pix · Bradesco" e os totais separam o Pix por banco. O recibo também mostra o banco.
- **Contas a receber:** ao receber um pagamento em Pix, também se escolhe o banco.
- Banco que já recebeu dinheiro **não pode ser excluído** (para não perder o histórico): desmarque **Ativo** para escondê-lo.
- Se nenhum banco estiver cadastrado, o Pix funciona como antes, sem pedir banco.

## Atualização V12: saldo dos bancos e pagamento de pedido de compra

Rode `supabase/v12-saldo-bancos.sql` no SQL Editor.

- **Saldo inicial:** em **Bancos › Editar**, informe quanto tem hoje em cada conta e a data. O sistema soma e diminui a partir dessa data.
- **Pagar pedido de compra:** abra o pedido e clique em **Pagar pedido**. Escolha o banco de onde sai o dinheiro, confira o valor (se o pedido já foi recebido, a sugestão é o que chegou × custo) e a data. O valor **sai do saldo** desse banco. A janela mostra como o saldo fica depois. Na lista de pedidos aparece **"a pagar"** ou **"pago · banco"**. Lançou errado? **Desfazer pagamento** devolve o valor ao banco.
- **Saldo atual e extrato:** a tela **Bancos** mostra o saldo de cada conta. O botão **Extrato** lista tudo que entrou (Pix das vendas e das contas a receber) e saiu (pedidos pagos), com o saldo linha a linha.
- **+ Lançamento** (no extrato): para o que não passa pelo sistema — tarifa do banco, depósito do dinheiro do caixa, transferência entre contas, outros pagamentos. Lançamento avulso pode ser excluído.
- **Importante:** o sistema **não mexe no dinheiro de verdade**, só anota. O saldo só bate com o do banco se tudo for lançado. Confira de vez em quando e acerte com um lançamento.

## Atualização V13: relatório em PDF e contas a pagar × a receber

**Não tem SQL nesta versão.** Mas entrou uma biblioteca nova para gerar PDF, então rode **`npm install`** uma vez antes do `npm run build`.

- **Relatório em PDF:** cada clique baixa um PDF novo.
  - **Financeiro › Relatório PDF:** escolha *Esta semana*, *Semana passada*, *Este mês*, *Mês anterior* ou as datas que quiser, e clique em **Baixar PDF**.
  - **Painel › relatório da semana (PDF):** baixa direto o da semana atual (segunda a domingo).
  - **Relatórios › Relatório PDF do período:** usa as datas escolhidas na tela.
- **O que vem no PDF:** resumo (vendas, custo das peças, lucro bruto, despesas, lucro líquido), vendas por forma de pagamento, despesas por categoria, **cada venda com as peças** (código, descrição, quantidade, preço), **cada despesa** (data, descrição, categoria, valor, pago ou a pagar), pagamentos a fornecedores, recebimentos de contas a receber e a situação das contas hoje.
- **Contas a receber × contas a pagar:** o Painel e o Financeiro mostram 3 cartões:
  - **Contas a receber:** vendas a prazo/boleto em aberto (menos o que já foi pago).
  - **Contas a pagar:** despesas não pagas + pedidos de compra enviados/recebidos ainda não pagos. Clique no cartão para ver a lista e marcar despesa como paga.
  - **Diferença:** receber − pagar. Verde = o que vai entrar cobre as contas; vermelho = falta dinheiro.
- **Quadro escuro do Painel:** ao lado de *Contas a pagar (7 dias)* agora tem *Contas a receber (7 dias)* — o que vence ou já venceu — e a **Diferença nos 7 dias** (o que entra − o que sai).
- **Pedidos antigos já pagos antes do sistema** aparecem como "a pagar". Para tirar da lista sem mexer no saldo do banco: abra o pedido, **Pagar pedido**, e use uma **data anterior à data do saldo inicial** do banco.

## Atualização V14: MODO OFFLINE (funciona sem internet)

**Ordem importa:** primeiro rode `supabase/v14-modo-offline.sql` no SQL Editor, **depois** publique o site. (O site novo manda campos que só existem depois do v14.)

**Como funciona**
- Com internet, o sistema guarda **neste computador** uma cópia das peças, preços, estoque, clientes, veículos, bancos e orçamentos.
- **A internet caiu:** aparece a faixa amarela **"Sem internet — modo offline"** e, no menu, o selo **Sem internet**. Continuam funcionando:
  - **Balcão:** a venda fica guardada com um número provisório (ex.: **OFF-3F2A**), o estoque baixa na cópia local e dá para imprimir o recibo.
  - **Orçamentos:** dá para fazer orçamento novo (número OFF-…), imprimir, mandar por WhatsApp e transformar em venda.
  - **Clientes:** dá para cadastrar cliente novo (e já vender para ele). Para *alterar* um cliente que já existia, precisa de internet.
  - **Peças:** consulta de código, descrição, aplicação, preço e estoque.
- **A internet voltou:** em poucos segundos o sistema envia tudo sozinho, na ordem em que foi feito, e troca os números provisórios pelos de verdade. A venda entra **com a data e hora em que foi feita** (até 7 dias) e a observação "feita sem internet em …".
- **Pendências** (clique no selo do menu): mostra o que ainda não subiu. Se algo for recusado, aparece **Erro** com o motivo e os botões **Tentar de novo** / **Descartar**.

**Limites (importante combinar com a equipe)**
- Cada computador só vê **o que ele mesmo fez** enquanto está sem internet.
- Se dois computadores venderem a **última unidade** da mesma peça sem internet, quando ela voltar a segunda venda é recusada por **estoque insuficiente** e fica com erro em Pendências. Confira a peça, faça a entrada/ajuste se o estoque estiver errado e clique em **Tentar de novo**.
- Venda **a prazo** sem internet usa a liberação guardada do cliente, mas **não confere o limite** (o "em aberto" fica no servidor). Se o servidor recusar, aparece em Pendências.
- Precisa de internet: login (o primeiro de cada computador), Painel, Contas a receber, Financeiro, Bancos, Pedidos, Relatórios, Equipe, Backup, consulta de placa, cancelar venda e editar cadastros.
- **Antes da internet cair**, cada computador precisa ter aberto o sistema **uma vez com internet** (é aí que ele guarda a cópia). O ideal é abrir Balcão, Orçamentos e Clientes uma vez por dia.
- **Não saia (Sair) com pendências** e não limpe os dados do navegador: o que está na fila está guardado só naquele computador.
- O modo offline só funciona no site publicado (Netlify), não no `npm run dev`.

Arquivos: `src/lib/offline.js` (cópia, fila, conexão), `src/lib/sincronizar.js` (envio), `src/components/StatusConexao.jsx` (selo, faixa, Pendências), `public/sw.js` (guarda o site para abrir sem internet).

## Atualização V15: testes automáticos, CI e monitoramento

**Não tem SQL nesta versão.** Entraram bibliotecas novas: rode **`npm install`** uma vez antes do `npm run build`.

### 1. Testes automáticos
- **`npm test`** roda os testes do site (pasta `src/testes`): dinheiro, busca de peças, datas, CEP/NCM/placa, CSV, valor de pedido, semana do relatório, modo offline (cópia, fila, envio, erro de estoque, internet caindo no meio) e as telas de conexão e de erro. Tem que terminar com tudo verde.
- **Testes do banco** (pasta `supabase/tests`): sobem um PostgreSQL vazio, aplicam todas as migrações (`supabase/migrations`) e conferem as regras: estoque não fica negativo, cancelamento devolve estoque, prazo/limite de crédito, recebimento parcial e estorno, Pix no banco, pagamento de pedido e saldo, venda offline sem duplicar, e o que o funcionário **não** pode fazer. Por último, `90-seguranca.sql` confere o banco inteiro: **RLS ligado em todas as tabelas**, views que respeitam o RLS, nenhuma função chamável sem login, funções de poder total conferindo admin/ativo e `search_path` fixo. Se uma tabela nova for criada sem RLS, o CI fica vermelho e diz qual é. Rodam no GitHub (passo 2). `supabase/tests/00-supabase-falso.sql` é só para teste: **nunca** rode no Supabase.
- **Regra de ouro:** mudou uma regra? Atualize o teste junto.

### 2. CI no GitHub (GitHub Actions)
- A cada `git push`, o GitHub roda sozinho: testes do site, build e testes do banco. Veja na aba **Actions** do repositório: ✅ verde = tudo certo; ❌ vermelho = algo quebrou (o GitHub manda e-mail). O selo "CI" no README mostra o resultado.
- **Não publica no Netlify** de propósito (cada publicação gasta crédito). Publique só quando o CI estiver verde.

### 3. Monitoramento e alertas
- **Vigia** (`.github/workflows/vigia.yml`): de hora em hora o GitHub confere se o **site** e o **Supabase** (login e banco) respondem. Se não, o "Vigia" fica vermelho e chega **e-mail**. Uma vez, cadastre no GitHub: **Settings › Secrets and variables › Actions › New repository secret**:
  - `SUPABASE_URL` = a mesma URL do `.env`
  - `SUPABASE_KEY` = a mesma chave publishable/anon do `.env` (**nunca** a service_role)
  Depois teste: **Actions › Vigia › Run workflow**.
- **Sentry** (erros nos computadores da loja, opcional): crie conta grátis em sentry.io, um projeto **React**, copie o **DSN** e coloque no `.env`: `VITE_SENTRY_DSN=...`. Faça o build e publique. Quando uma tela der erro, chega e-mail do Sentry com o detalhe. Sem DSN, nada muda.
- **Tela de erro:** se uma tela quebrar, aparece "Algo deu errado nesta tela" com **Recarregar**, em vez de ficar branca.

## Atualização V16: migrações (Supabase CLI), ambiente de teste, histórico de alterações, assistente com IA

> **Os arquivos SQL mudaram de lugar.** `supabase/schema.sql` e `supabase/vX-....sql` agora estão em
> **`supabase/migrations/`**, com data na frente do nome e na mesma ordem (ex.: `20261112000000_v12_saldo_bancos.sql`).
> Onde as seções antigas deste LEIA-ME dizem "rode supabase/v12-...", é o arquivo `..._v12_...` dessa pasta.

### 1. Supabase CLI e migrações
O jeito oficial de mexer no banco: cada mudança é um arquivo em `supabase/migrations`, e o CLI sabe quais já foram aplicadas em cada projeto.
- Instalar (uma vez): `npm install`, depois `npm approve-scripts supabase` e `npm rebuild supabase`. Confira com `npx supabase --version`.
- Entrar (uma vez): `npx supabase login` (abre o navegador).
- Ver o que falta aplicar: `npx supabase migration list --remote=REF` (REF = o código do projeto, o que vem antes de `.supabase.co`).
- Aplicar o que falta: `npx supabase db push --remote=REF` (pede a senha do banco: Supabase › Project Settings › Database).
- Mudança nova: `npx supabase migration new nome_da_mudanca`, escreva o SQL no arquivo criado, aplique **primeiro no projeto de teste**, teste, e só depois na loja. Escreva também o teste em `supabase/tests`.
- **Produção (só uma vez, na primeira vez):** o banco da loja já tem as versões até a v14 (foram coladas à mão no SQL Editor). Diga isso ao CLI:
  ```
  npx supabase migration repair --status applied 20261101000000 20261102000000 20261102000100 20261103000000 20261104000000 20261105000000 20261106000000 20261107000000 20261108000000 20261111000000 20261112000000 20261114000000 --remote=REF_DA_LOJA
  ```
  Depois `migration list` tem que mostrar como pendentes só a **v16** e a **v17**; aí `db push` aplica as duas.
- **Nunca** rode `npx supabase config push` (ele trocaria as configurações de login da loja pelas do arquivo).

### 2. Ambiente de teste (staging)
Um **segundo projeto Supabase grátis**, só para testar mudanças antes de mexer nos dados da loja.
1. supabase.com › **New project** › nome `estoque-diesel-teste`, região **South America (São Paulo)**. Guarde a senha do banco.
2. Aplique todas as migrações nele: `npx supabase db push --remote=REF_DO_TESTE`.
3. Crie o **`.env.teste`** copiando o `.env` (no PowerShell: `copy .env .env.teste`), abra com `notepad .env.teste` e troque:
   - `VITE_SUPABASE_URL` e `VITE_SUPABASE_KEY` pelos **do projeto de teste** (Project Settings › API Keys);
   - `VITE_LOJA_NOME` para `"Yokohama Peças (TESTE)"`.
4. Rode `npm run dev:teste` e abra o endereço que aparecer. Aparece a faixa azul **AMBIENTE DE TESTE**.
5. Crie o primeiro usuário em Authentication › Users › Add user (o primeiro vira administrador sozinho).
O `.env.teste` não vai para o GitHub (está no `.gitignore`).

### 3. Histórico de alterações (menu **Alterações**, só administrador)
Mostra **quem mudou, quando, e o antes → depois** de: preço, custo, código, descrição, estoque mínimo e ativo das **peças**; liberação a prazo, prazo, limite de crédito, vendedor e ativo dos **clientes**; nome, saldo inicial, padrão e ativo dos **bancos**; papel e ativo da **equipe** — e exclusões. Quem grava é o banco (migração v16), ninguém apaga nem edita. Tem filtro e Exportar CSV.

### 4. Assistente com IA (botão **Perguntar à IA** no Balcão e em Peças)
O vendedor pergunta em português ("filtro de óleo Sprinter 311", "pastilha dianteira Ducato 2.3") e a IA **procura no estoque** (migração v17, função `buscar_pecas`) antes de responder: mostra código, estoque, preço e prateleira, e no Balcão tem **+ Venda**. Ela só fala de peças que a busca achou. Usa o modelo **Claude Haiku 5.5** da Anthropic (API paga, por uso; cada pergunta custa uma fração de centavo).
1. Crie conta em **console.anthropic.com**, coloque crédito (Billing) e crie uma **API key**.
2. Guarde a chave no Supabase (nunca no `.env` do site!):
   `npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... --remote=REF_DA_LOJA`
3. Publique a função: `npx supabase functions deploy assistente --no-verify-jwt --use-api --remote=REF_DA_LOJA`
4. No console da Anthropic, em **Limits**, defina um **limite de gasto mensal** (ex.: US$ 5) para nunca ter surpresa.
Para trocar o modelo, mude `MODELO` em `supabase/functions/assistente/index.ts`.

### 5. Qualidade do código
- **`npm run lint`** (ESLint + Prettier) confere o código e a formatação; o CI também roda. Tem que terminar sem erros. Se reclamar de formatação, rode **`npm run formatar`**.
- **Dependabot** (`.github/dependabot.yml`): toda segunda o GitHub abre pedidos de atualização das bibliotecas (pequenas e de segurança). Se o CI ficar ✅ no pedido, é só clicar em **Merge**.
- **Site mais leve:** as telas de gestão (Financeiro, Relatórios, Pedidos…) só são baixadas quando abertas (ou em segundo plano depois do login), e React e Supabase ficam em arquivos separados que o navegador reaproveita entre versões.

## Atualização V17: conta do Balcão com testes, endereço por tela, testes das telas e publicação pelo GitHub

### 1. Endereço por tela
Cada tela tem o seu endereço: `yokohama-pecas.netlify.app/#/balcao`, `…/#/financeiro` etc. O **F5** continua na mesma tela, o **voltar** do navegador funciona e dá para mandar o link de uma tela. Tela de administrador aberta por funcionário volta para o Painel. A aba do navegador mostra o nome da tela.

### 2. A conta do Balcão tem testes próprios
Total, desconto (R$ ou %), troco, falta de estoque, limite de crédito e vencimento da venda a prazo saíram da tela para `src/pages/balcao/carrinho.js`, com 17 testes (`src/testes/carrinho.test.js`). O Balcão funciona igual; a diferença é que agora um erro nessa conta é pego pelo `npm test`.

### 3. Testes das telas (navegador de verdade)
- `npm run test:e2e` abre o sistema num navegador, ligado a um **Supabase de mentira** com dados de exemplo (`e2e/supabase-falso.mjs`), passa por **todas as telas do menu**, faz uma **venda** (confere total, desconto, troco e o que vai para o banco), tenta vender sem estoque, grava um **orçamento** e confere os endereços. O GitHub roda isso a cada push (job **Testes das telas** no CI).
- No seu computador, na primeira vez: `npx playwright install chromium` (baixa o navegador de teste).
- Se falhar no GitHub, abra a execução em **Actions** e baixe o **relatorio-testes-das-telas**: tem print e passo a passo do que deu errado.

**Bônus: `npm run demo`** abre o sistema com os mesmos dados de exemplo, sem precisar de Supabase. Entre com **qualquer e-mail e senha**. Bom para mostrar o projeto a alguém sem expor a loja.

### 4. Publicar pelo GitHub (ao criar uma versão)
Em vez de montar a pasta `dist` e arrastar no Netlify, você cria uma **versão** e o GitHub publica sozinho, **só se tudo passar** (lint, testes e testes das telas). Cada publicação continua gastando créditos do Netlify, então junte as mudanças.

**Configurar uma vez** (GitHub › repositório › **Settings › Secrets and variables › Actions › New repository secret**), três secrets:
1. **`ENV_PRODUCAO`**: abra o seu `.env` no Bloco de Notas, copie **tudo** e cole como valor. Ele só pode ter a chave *publishable*; se tiver uma chave secreta, a publicação para e avisa.
2. **`NETLIFY_AUTH_TOKEN`**: Netlify › seu avatar › **User settings › Applications › Personal access tokens › New access token**. Dê um nome (ex.: `github-publicar`), escolha a validade e copie.
3. **`NETLIFY_SITE_ID`**: Netlify › app **yokohama-pecas** › **Site configuration › Site details › Site ID**.

**Para publicar:**
```
npm version minor
git push --follow-tags
```
- `npm version minor` muda a versão (1.17.0 → 1.18.0), faz o commit e cria a etiqueta `v1.18.0`. Para uma correção pequena use `npm version patch` (1.18.0 → 1.18.1).
- Acompanhe em **Actions › Publicar**. Quando ficar ✅, o site já está no ar e a versão aparece em **Releases**, com a lista do que mudou.
- No sistema, o número da versão aparece no menu, embaixo do seu nome (ex.: "Administrador · v1.18.0"). Se ainda mostrar a antiga, aperte **Ctrl + F5**.
- **Migrações do banco não são aplicadas por aqui.** Se a versão tem migração nova, rode `npx supabase db push --remote=…` **antes** de publicar (primeiro no teste, depois na loja).
- Também dá para publicar o que está no `main` sem criar versão: **Actions › Publicar › Run workflow**.

## Atualização V18: pedidos de compra (código, PDF no WhatsApp, marcadores, imposto e NCM)

- **Código interno da peça** no texto do WhatsApp, no PDF e na impressão do pedido (ex.: `• 4 UN — DF-4471 · Disco de freio`).
- **PDF do pedido:** botões **Baixar PDF** e **WhatsApp (PDF)**. O WhatsApp (PDF) guarda o PDF numa pasta **privada** do Supabase e abre direto a **conversa do fornecedor do pedido** com a mensagem e o **link do PDF** (o link vence em 30 dias; sem ele, ninguém abre o arquivo). É só apertar enviar. O PDF vai sem preço (o fornecedor confirma preço e prazo). O **WhatsApp (texto)** continua igual.
- **Marcador do pedido**, um por vez, com a data que você escolher, aparecendo embaixo do fornecedor na lista: **Urgente** (vermelho), **Aguardando complemento** (azul) e **Produtos em falta** (amarelo). Pedido urgente avisa o fornecedor no texto e no PDF ("URGENTE — precisamos até 18/12").
- **Recebimento com imposto e NCM:** cada peça tem **Imposto %** e **NCM**. O **custo final** (custo da NF + imposto) vira o custo da peça, e o valor a pagar do pedido já soma o imposto. O NCM informado vai para o cadastro da peça.

**Banco (migração v18):** primeiro no teste, depois na loja:
```
npx supabase db push --remote=ID_DO_TESTE
npx supabase db push --remote=ID_DA_LOJA
```
Cada um lista a **v18** (`…_v18_pedido_marcador_imposto.sql`) e a **v19** (`…_v19_pdf_pedidos.sql`, a pasta privada dos PDFs) e pergunta se pode aplicar. (Se você já aplicou a v18, ele lista só a v19.)

## Atualização V20: pedido de compra em Excel

- No pedido de compra, dois botões novos: **Baixar Excel** e **WhatsApp (Excel)**.
- A planilha (`pedido-12-fornecedor.xlsx`) tem o cabeçalho da loja, nº e data do pedido, fornecedor e o aviso **URGENTE** (se marcado), e a tabela **Código · Descrição · Qtd · Un**, com a quantidade em número (o fornecedor pode somar, filtrar ou importar no sistema dele). Vai sem preço, como o PDF.
- O **WhatsApp (Excel)** funciona igual ao do PDF: guarda a planilha na mesma pasta privada e abre a conversa do fornecedor com o link (vale 30 dias).

**Banco (migração v20):** só libera a planilha na pasta privada dos pedidos. Primeiro no teste, depois na loja:
```
npx supabase db push --remote=ID_DO_TESTE
npx supabase db push --remote=ID_DA_LOJA
```
Sem a v20, o **Baixar Excel** funciona, mas o **WhatsApp (Excel)** avisa que falta aplicar a atualização.

## Atualização V21: boletos do pedido, calendário de contas e "voltar para rascunho"

**Pedido de compra**
- **Voltar para rascunho:** no pedido **Enviado** aparece o botão **Voltar para rascunho** (desfaz o "Marcar enviado" feito sem querer; dá para editar e enviar de novo). Só aparece se o pedido ainda não tem boleto nem pagamento.
- **Nota e boletos:** no pedido enviado ou recebido, **Lançar boletos**: nº da nota, total, quantos boletos, 1º vencimento e de quantos em quantos dias. O sistema divide o valor (os centavos que sobram vão no último) e cada boleto pode ser ajustado (data e valor). Ficam como `46190/1`, `46190/2`...
- Cada boleto tem **Pagar** (escolhe o banco; sai do saldo e aparece no extrato como "Boleto de fornecedor") e **Desfazer**. Quando o último é pago, o pedido fica pago. Pedido com boletos não tem mais o "Pagar pedido" inteiro; pedido sem boletos continua igual.
- Na lista de pedidos aparece "2 boletos a pagar · próximo 04/01". No Painel, os boletos que vencem em 7 dias entram em "Contas a pagar". Pagamentos de boleto vão para **Alterações**.

**Financeiro › Calendário de contas** (botão novo, ao lado de "Relatório PDF")
- Mostra o que vence em cada dia, igual ao relatório do sistema antigo: **Contas a pagar** e **Contas a receber** em abas separadas, com o **total do dia** e o **acumulado**.
- Período: **Semana que vem** (segunda a domingo, já vem escolhida), Esta semana, Próximos 30 dias ou as datas que quiser.
- A pagar = despesas em aberto + boletos de fornecedor + **despesas fixas do mês que ainda não foram lançadas** (aparecem em itálico, "prevista"). A receber = contas a receber em aberto (o que falta de cada uma).
- Contas **vencidas antes do período** aparecem num aviso; marque a caixa para incluí-las.
- **PDF para imprimir:** "PDF contas a pagar", "PDF contas a receber" ou "PDF os dois" (cada parte numa página, com o resumo e a diferença no fim).
- O relatório financeiro em PDF passou a listar também os boletos pagos em "Pagamentos a fornecedores".

**Banco (migração v21):** primeiro no teste, depois na loja:
```
npx supabase db push --remote=ID_DO_TESTE
npx supabase db push --remote=ID_DA_LOJA
```
Sem a v21, o calendário funciona (sem boletos), mas **Lançar boletos** avisa que falta aplicar a atualização.

## Atualização V22: despesa paga pelo banco, "Paguei hoje" e juros

**Financeiro › Despesas** (fixas e variáveis): a coluna **Pago** trocou a caixinha por botões.
- **Paguei hoje:** um clique. Marca paga com a data de hoje e o valor sai do **banco padrão** (aparece no extrato do banco).
- **Pagar…:** abre a janela para escolher o **banco** (ou "Dinheiro do caixa", que não mexe em banco), a **data** do pagamento e os **juros / multa**. Se a data é depois do vencimento, avisa quantos dias de atraso.
- Despesa paga mostra a data e o banco, com **Alterar** (corrige data, banco ou juros) e **Desfazer** (volta a "a pagar" e o valor volta ao banco).
- **Juros:** aparecem embaixo do valor ("+ juros R$ 5,50"), no cartão "Despesas da loja", no extrato do banco e no relatório em PDF. Entram no total das despesas e no lucro.
- O "Paguei" do Painel e da lista de contas a pagar também tira do banco padrão.
- Na janela "Nova despesa" saiu a caixinha "Já está pago": salve e use **Paguei hoje** ou **Pagar…**.
- Despesas pagas antes desta versão continuam pagas, "sem banco" (não mexem no saldo).

**Boleto vencido com juros:** ao pagar um boleto do pedido, o campo agora é **Juros / multa**: o total pago = boleto + juros. O juros aparece na lista de boletos, no extrato ("Boleto 46190/1 · Fornecedor (juros R$ 3,50)") e no relatório.

**Alterações:** mudança de valor, data, pagamento e exclusão de despesas entram no histórico.

**Banco (migração v22):** primeiro no teste, depois na loja:
```
npx supabase db push --remote=ID_DO_TESTE
npx supabase db push --remote=ID_DA_LOJA
```
Sem a v22, **Paguei hoje** e **Pagar…** avisam que falta aplicar a atualização.

## Atualização V23: cadastro pelo CNPJ (fornecedor e cliente)

- **Fornecedores › Novo/Editar:** o campo **CNPJ** tem o botão **Buscar CNPJ** (igual ao CEP). Ao digitar os 14 números ele já busca sozinho e preenche **razão social**, **nome** (nome fantasia), **telefone**, **e-mail** e o **endereço completo** (CEP, rua, número, complemento, bairro, cidade e estado).
  - Nome, telefone e e-mail só são preenchidos se estiverem vazios (não apaga o que você digitou); razão social e endereço são trocados pelos da Receita.
  - Se a empresa não está **ativa** na Receita (baixada, suspensa…), aparece um aviso em vermelho embaixo do CNPJ.
  - O fornecedor ganhou os campos de **endereço** e **razão social**. A lista mostra cidade e estado.
- **Clientes:** o campo **CNPJ / CPF** também busca quando é CNPJ (14 números). CPF não tem consulta.
- A consulta usa a **BrasilAPI** (dados públicos da Receita Federal, grátis e sem cadastro). A rua, o bairro e a cidade vêm do CEP (ViaCEP), com acento. Se o serviço estiver fora do ar, é só preencher à mão.

**Banco (migração v23):** só acrescenta as colunas de endereço do fornecedor. Primeiro no teste, depois na loja:
```
npx supabase db push --remote=ID_DO_TESTE
npx supabase db push --remote=ID_DA_LOJA
```
Sem a v23, salvar o fornecedor avisa que falta aplicar a atualização.

## Atualização V24: segurança (conferência dos "20 jeitos de um app ser hackeado")

O que mudou:
- **Senha da equipe:** agora no mínimo **8 caracteres, com letras e números** (tela Equipe e função `gerenciar-equipe`). Quem já tem senha mais curta continua entrando; a regra vale ao criar ou trocar.
- **Limite de uso das funções pagas:** cada usuário pode fazer até **20 consultas de placa por hora / 100 por dia** (placa já guardada não conta) e **40 perguntas à IA por hora / 200 por dia**. Se uma senha vazar, ninguém consegue gastar os créditos da loja. Para mudar, troque o `LIMITE` no começo de `consulta-placa/index.ts` e `assistente/index.ts`.
- **CORS:** as funções do servidor só aceitam chamadas do site da loja (`yokohama-pecas.netlify.app`), das versões de teste do Netlify e do `localhost`. Para liberar outro endereço, crie o segredo `ORIGENS_PERMITIDAS` no Supabase (endereços separados por vírgula).
- **Erro técnico não aparece mais na tela:** erro inesperado do banco mostra "Não foi possível concluir…" e o detalhe vai para o Sentry. As funções do servidor também não devolvem mais o texto técnico (fica no log do Supabase). Cadastro repetido agora diz o que repetiu (peça, placa, banco, categoria…).
- **Tamanho máximo dos textos:** campos curtos (nome, código, telefone…) até 300 letras; observação, descrição e aplicação até 5000. O teste de segurança do CI reprova campo de texto novo sem limite.

**Ordem para colocar no ar** (primeiro no teste, depois na loja):
1. Banco: `npx supabase db push --remote=ID_DO_TESTE` e depois `--remote=ID_DA_LOJA`.
2. Funções (as três, porque a `_shared` mudou):
```
npx supabase functions deploy gerenciar-equipe --no-verify-jwt --use-api --remote=ID
npx supabase functions deploy consulta-placa --no-verify-jwt --use-api --remote=ID
npx supabase functions deploy assistente --no-verify-jwt --use-api --remote=ID
```
3. Painel do Supabase da loja, em **Authentication**: desligar **Allow new users to sign up** (em *Sign In / Providers*); e, onde ficam as regras de senha do e-mail, **Minimum password length = 8** e **Password requirements = letras e números** (*Letters and digits*).
4. Site: vai junto na próxima publicação.

Sem o passo 1, a consulta de placa e a IA avisam "Falta atualizar o banco (migração V24)".

## Atualização V25: o Supabase não pausa mais

O Supabase grátis **pausa o projeto** que passa uns 7 dias sem uso de verdade do banco (aconteceu com a loja e com o teste em dez/2026). O "health" do login e o backup automático não contam como uso.

- **Banco (migração v25):** cria a tabela `batimento`, com 1 linha e só uma data, sem nenhum dado da loja. É a única coisa que dá para ler sem login (o teste de segurança do CI reprova se aparecer outra).
- **Vigia** (`.github/workflows/vigia.yml`, de hora em hora): agora **lê** essa tabela na loja e, se houver os secrets do teste, no projeto de teste também. Se a loja pausar mesmo assim, o Vigia fica vermelho e o GitHub manda e-mail.

Para ligar:
1. `npx supabase db push --remote=ID_DO_TESTE` e depois `--remote=ID_DA_LOJA`.
2. GitHub › Settings › Secrets and variables › Actions: criar `SUPABASE_TESTE_URL` e `SUPABASE_TESTE_KEY` (a URL e a chave **publishable** do `.env.teste`; nunca a secreta). Os da loja (`SUPABASE_URL` e `SUPABASE_KEY`) já existem.
3. Commit e push. Para testar na hora: Actions › Vigia › Run workflow.

Se mesmo assim um projeto pausar: Supabase › projeto › **Resume project** (nada é apagado).

## Atualização V26: preço e dados fiscais no pedido de compra

Para o fornecedor emitir a nota fiscal certa, o pedido de compra agora leva, por peça: **preço, NCM (classificação fiscal), CST, CFOP, % ICMS e % IPI**, e no fim **Produtos + IPI = Total do pedido**.

- **Cadastro da peça** (Peças › Editar › Fiscal e medidas): CST/CSOSN, CFOP, ICMS (%) e IPI (%) ao lado do NCM. São o **padrão** da peça. A importação por planilha também aceita as colunas `cst`, `cfop`, `icms` e `ipi`.
- **Novo pedido / Editar pedido:** o botão **Dados fiscais** mostra, embaixo de cada peça, NCM, CST, CFOP, ICMS % e IPI %, já preenchidos com o padrão da peça. Dá para mudar só naquele pedido (ex.: CFOP 6.102 de fornecedor de outro estado). Fica gravado no pedido: mudar a peça depois não muda pedido antigo.
- **PDF** (folha deitada), **Excel**, **Imprimir** e **texto do WhatsApp**: com preço, dados fiscais e totais. Peça sem preço aparece com "-" e um aviso para o fornecedor informar o valor.
- **Valor estimado do pedido** (lista, Financeiro, calendário de contas) já soma o IPI. Ao **receber a mercadoria**, o campo Imposto % vem preenchido com o IPI do pedido (dá para mudar).
- O **ICMS** já vem dentro do preço, por isso só aparece a alíquota (%); o **IPI** é somado no total.

Para colocar no ar: `npx supabase db push --remote=ID_DO_TESTE` e depois `--remote=ID_DA_LOJA` (migração `v26_dados_fiscais`). O site vai na próxima publicação.

## Atualização V27: garantias (peça com defeito que volta para o fornecedor)

Menu **Estoque › Garantias** (só administrador). A garantia guarda o que a nota de garantia precisa, para emitir no emissor de NF-e (o Estoque Diesel não emite a nota):

- **Cabeçalho:** fornecedor, CFOP (padrão 5.949), **Destacar ICMS** e **Incluir despesas no ICMS/IPI**, transporte, frete por conta de quem, NF-e referenciada (chave da nota da compra), frete, seguro, outras despesas, descontos e observações.
- **O que cada fornecedor exige** fica no cadastro dele (Fornecedores › Editar › "Na nota de garantia, este fornecedor exige"). Ao escolher o fornecedor na garantia, as duas opções já vêm marcadas; dá para mudar.
- **Peças:** quantidade, valor (padrão: o custo), NCM, CST, % ICMS, % IPI (do cadastro da peça) e o defeito.
- **A conta da nota** aparece embaixo, como no emissor: base e valor do ICMS, total dos produtos, IPI, frete, seguro, outras despesas, descontos e total da nota. "Destacar ICMS = Não" zera o ICMS; "Incluir despesas = Sim" põe frete, seguro e outras despesas na base do ICMS e do IPI (divididos pelo valor de cada peça); o desconto sempre diminui a base. É para conferir: o valor oficial é o do emissor.
- **Estoque:** ao registrar, a caixa **Dar baixa no estoque** escolhe se as peças saem do estoque. Garantia que deu baixa não muda as peças depois; cancelar devolve ao estoque.
- **Situações:** aberta → **enviada** (com o nº da nota emitida) → **resolvida** (trocou, deu crédito, devolveu o dinheiro ou recusou); ou cancelada. Na troca, a peça nova entra pelo "+ Entrada" de Peças.
- **PDF** da garantia (folha deitada) com tudo isso, para emitir a nota ou mandar ao fornecedor.

Para colocar no ar: `npx supabase db push --remote=ID_DO_TESTE` e depois `--remote=ID_DA_LOJA` (migração `v27_garantias`). O site vai na próxima publicação.

## Atualização V31: emissão da NF-e (nota A4) pela Focus NFe

Começa pela **NF-e** (modelo 55, a nota em folha A4), para cliente com **CNPJ ou CPF**. A NFC-e (cupom do balcão) vem numa próxima etapa.

- **Quem emite e cancela:** o administrador e quem está marcado como **Caixa** (nova coluna na tela Equipe; fica no histórico). Os outros funcionários veem as notas, mas o botão Emitir fica apagado.
- **Ao finalizar a venda**, para quem é Caixa ou administrador, aparece **"Emitir a nota fiscal (NF-e) desta venda?"**. "Sim" abre a nota; "Não" segue sem nota (dá para emitir depois).
- **No detalhe da venda**, o botão **Nota fiscal** (antes "Pré-nota fiscal") mostra a nota, o que falta e **Emitir NF-e**. Depois de autorizada: **Abrir DANFE** (para imprimir), **Baixar XML** e **Cancelar nota** (motivo de 15 a 255 letras; a SEFAZ aceita até 24 h depois da autorização). Recusada pela SEFAZ: aparece o motivo; corrija o cadastro e clique em **Emitir de novo**.
- **Venda com nota autorizada não é cancelada:** primeiro cancela a nota, depois a venda.
- **Tela Notas fiscais** (menu Dia a dia): notas do mês, filtro por situação e **Baixar XMLs do mês (.zip)**, com um resumo em planilha, para mandar ao contador.
- **Segurança:** a venda é lida no servidor (o site só diz qual é), com as mesmas regras da pré-nota. O token da Focus fica só nos segredos do Supabase. XML e DANFE ficam na pasta privada `notas-fiscais` (abre com link que vence em 5 minutos). Limite: 60 notas por hora e 400 por dia por usuário.
- **Numeração:** quem numera é a Focus. O próximo número de "Dados fiscais" fica só anotado; no dia de ir para produção, o mesmo número vai no painel da Focus.

**Para testar em homologação (no Supabase de TESTE, sem valor fiscal):**
1. Banco: `npx supabase db push --remote=ID_DO_TESTE` (migração `v31_emissao_nfe`).
2. Painel do Supabase do TESTE › Edge Functions › **Secrets**: criar `FOCUS_TOKEN_HOMOLOGACAO` com o token de homologação da empresa (painel da Focus › Minhas empresas › Tokens). Não coloque o token no GitHub, no chat nem em anotações.
3. Função: `npx supabase functions deploy nota-fiscal --no-verify-jwt --use-api --remote=ID_DO_TESTE`.
4. `npm run dev:teste` › **Dados fiscais** com o CNPJ e a IE da loja (os mesmos da conta da Focus), ambiente **Homologação**. Uma peça com NCM e um cliente com CPF e endereço completo (código do município pelo CEP). Venda › **Sim, emitir** › **Emitir NF-e** › **Abrir DANFE**. Teste também o cancelamento.

**Antes da primeira nota de verdade (ainda não):** o contador confirma o CST de PIS/COFINS e os campos de IBS/CBS do Simples em 2027; o próximo número da NF-e vai no painel da Focus; `FOCUS_TOKEN_PRODUCAO` nos segredos do Supabase da LOJA; e só então o ambiente muda para **Produção** em Dados fiscais.

## Atualização V30.1: revisão visual (menos poluição, mais hierarquia)

Nenhuma regra de negócio, conta ou permissão mudou. Só a aparência e a forma de abrir as coisas:

- **Sem subtítulo explicando cada tela** (ficam só os que trazem número: "12 de 12 peças", a data do Painel). Textos com travessão reescritos em frases simples.
- **Clicar na linha abre o item** em Peças, Clientes, Orçamentos, Contas a receber, Vendas realizadas, Pedidos, Garantias e Fornecedores (também pelo teclado: Tab até a linha + Enter). Botões dentro da linha continuam fazendo a ação deles.
- **Peças**: continuam todos os botões (Entrada, Saída, Histórico, Editar, Etiquetas, Exportar CSV, Importar); clicar na peça também abre o histórico, que ganhou **Editar peça** (admin).
- **Painel e Financeiro ficaram como eram** (a pedido da loja), com os cartões e as faixas coloridas.
- **Menos botões pretos**: "Receber", "Extrato" e "Fechar" viraram botões normais.
- **Letras e cantos num padrão só** (7 tamanhos de letra, 3 arredondamentos) e o menu lateral inteiro cabe na tela.
- No celular, "Consultar placa" e "Perguntar à IA" ficam lado a lado e o "Online" vira uma bolinha (sem internet o aviso continua por extenso).

## Atualização V30: base para o Estoque Diesel emitir as notas fiscais

Decidido: as notas (NFC-e no balcão e NF-e para empresas) vão sair pelo Estoque Diesel. A V30 prepara **tudo o que não depende do serviço de emissão**; a V31 só liga esse serviço.

- **Dados fiscais da loja** (menu Sistema, só administrador): CNPJ (busca na Receita), inscrição estadual, regime (Simples Nacional), endereço com o **código do município (IBGE)**, série e **próximo número** da NFC-e e da NF-e (o seguinte ao último da Trillenium), ambiente (**homologação** = teste; **produção** = vale), CSOSN padrão, CST de PIS/COFINS e o texto do Simples. Tudo fica no histórico de Alterações. **O certificado A1 e o CSC não ficam aqui**: vão só no painel do serviço de emissão, cadastrados pela empresa.
- **Na peça**, campos da nota de venda: **CEST**, **origem**, **CSOSN** e **CFOP de venda** (vazios = automático). Peça com substituição tributária (CSOSN 500) não salva sem CEST. Os campos antigos (CST, CFOP, ICMS, IPI) continuam sendo os da **compra** (pedido ao fornecedor).
- **Fiscal das peças por planilha**: em Dados fiscais, "Baixar planilha das peças" (todas, com o que já tem), o financeiro preenche NCM/CEST/CSOSN/CFOP/origem — ou exporta da Trillenium — e "Enviar planilha preenchida" atualiza pelo código. Campo vazio não apaga nada; códigos não achados são listados.
- **No cliente**: **situação na IE** (contribuinte, isento ou não contribuinte; muda sozinha ao digitar a IE) e o **código do município**, que vem pelo CEP (também no fornecedor).
- **Pré-nota fiscal** (botão no detalhe da venda, para todos): mostra a nota como vai sair — modelo (NFC-e para o consumidor do balcão; NF-e para CNPJ ou outro estado; dá para escolher), série e número, CFOP de cada peça (5102, ou 5405 com ST), desconto repartido entre as peças — e **a lista do que falta** (peça sem NCM, ST sem CEST, endereço do cliente, dados da loja). O botão "Emitir" fica desligado até a V31.
- **Tabela `notas_fiscais`**: onde cada nota emitida vai ficar (número, chave, protocolo, situação, XML/DANFE). Todos leem; **ninguém grava pelo site**, só a função do servidor da V31.

Para colocar no ar: `npx supabase db push --remote=ID_DO_TESTE` e depois `--remote=ID_DA_LOJA` (migração `v30_base_fiscal`). O site novo precisa do banco novo (tela Dados fiscais e pré-nota), mas o site antigo continua funcionando com o banco novo — então aqui a ordem é: banco do teste, banco da loja, depois publicar o site.

**Para a primeira nota de verdade, falta com o financeiro (Adriele):** a planilha da Trillenium com NCM/CEST/CSOSN/CFOP das peças, o último número de NFC-e e NF-e emitido, o CST de PIS/COFINS que ela usa e o modelo da impressora do balcão (térmica 80 mm ou A4).

## Atualização V29: custo só para o administrador

Achado no teste de invasão: a tela escondia o custo do funcionário, mas o banco entregava se alguém pedisse direto (com a chave do site, fora da tela). E o funcionário conseguia mexer num orçamento que já tinha virado venda.

- **O banco não deixa ninguém logado ler o custo** (custo da peça, dos itens vendidos, das movimentações e do fornecedor). Testado: ler, filtrar ou ordenar pelo custo dá "sem permissão" para o funcionário; a busca de peças e a IA continuam sem custo.
- **O administrador continua vendo tudo igual** (Peças, Painel, Relatórios, Financeiro, lucro da venda, margem do orçamento, fornecedores da peça, planilha de movimentações): o custo chega pelas funções `custos` e `custos_fornecedores`, que só respondem para administrador. Gravar o fornecedor da peça passou a ser pela função `salvar_fornecedor_da_peca`.
- **Orçamento que virou venda não muda mais**, nem os itens (só o administrador acerta).
- Para quem mexer no código: as consultas dessas 4 tabelas pedem as colunas uma a uma (`src/lib/api/custos.js`); **coluna nova** nelas precisa entrar ali e no `grant select` (o teste `86-custos.sql` avisa).

Para colocar no ar, **nesta ordem**: (1) `db push` no banco de teste e conferir com `npm run dev:teste`; (2) **publicar o site** no Netlify; (3) só então `db push` no banco da loja (migração `v29_custo_so_admin`). O site novo funciona com o banco antigo (só não mostra o custo até o passo 3), mas o site antigo **não** funciona com o banco novo — por isso o banco da loja vai por último.

## Atualização V28: correções da revisão de bugs

Revisão do sistema inteiro procurando erros. O que foi corrigido:

- **Backup completo.** A cópia de segurança tinha parado na V5: contas a receber, recebimentos, bancos e lançamentos, boletos dos pedidos, garantias e consultas de placa **não iam para o arquivo**. Agora vai tudo (backup versão 6). Um teste confere que nenhuma tabela nova fica de fora. *Faça um backup novo e guarde no lugar dos antigos.*
- **Recebimento por transferência ou boleto entra no banco.** Antes só o Pix pedia o banco; agora a janela "Receber" pergunta o banco também na transferência e no boleto, e o valor aparece no extrato e no saldo.
- **Venda com dinheiro já recebido não é cancelada direto.** Antes, cancelar uma venda a prazo com parte paga sumia com a conta, mas o dinheiro recebido continuava contado. Agora o sistema pede para desfazer os recebimentos primeiro (e acertar com o cliente).
- **Garantia só anda para a frente:** aberta → enviada → resolvida (ou cancelada antes de resolver). Com duas telas abertas, dava para marcar como resolvida uma garantia já cancelada.
- **Ajuste de estoque e custo da peça só pelo administrador, também no banco.** A tela já escondia isso do funcionário, mas o banco aceitava se alguém mandasse direto.
- **"1.500" é mil e quinhentos.** Digitar um valor com ponto de milhar e sem vírgula (ex.: R$ 1.500 numa peça) virava R$ 1,50. Agora o ponto seguido de 3 números é lido como milhar; "2.5" continua sendo 2,5.

Para colocar no ar: `npx supabase db push --remote=ID_DO_TESTE` e depois `--remote=ID_DA_LOJA` (migração `v28_correcoes`). O site vai na próxima publicação.

### Revisão tela por tela (V28.1, só o site)

Todas as telas foram usadas de verdade (com o banco real rodando no computador de teste), como administrador e como funcionário, no computador, no celular e no modo escuro. Corrigido:

- **Orçamentos › "Viraram venda"** mostrava o valor do orçamento, não o da venda (ex.: orçamento de R$ 3.985 com uma peça sem cadastro, venda de R$ 1.685). Agora soma o que foi vendido de fato.
- **Balcão:** depois de uma venda com desconto em **%**, a próxima continuava em %. Agora volta para R$.
- **Celular:** Orçamentos, Pedidos de compra, Garantias e Relatórios ficavam mais largos que a tela (as abas empurravam). Agora as abas rolam dentro delas.
- **Nome dos arquivos:** o backup saía com a hora de Londres (3 horas a mais) e o CSV de peças, depois das 21h, com a data de amanhã.
- **Receber mercadoria** já vem com o nº da nota que foi lançado nos boletos.
- **Textos:** "1 dia" (era "1 dias") nos fornecedores, "1 cancelada" no Balcão, "Ajuste registrado" (era "registrada"). O número da versão no menu agora é 1.28.

Não dá para testar fora da loja: as funções do servidor (consulta de placa, IA, criar funcionário) e o login de verdade.

### Conferência final (V28.2, só o site): textos, impostos e centavos

- **Textos:** todos os 757 textos das telas, PDFs, Excel e mensagens do banco passaram no corretor de português e foram lidos um por um. Corrigido: "daqui para a frente", "Valor dos juros inválido", "não virou" na planilha de orçamentos.
- **Impostos:** conferidas as contas do pedido (ICMS dentro do preço, IPI somado por fora), do recebimento (custo da NF + imposto %) e da nota de garantia (rateio de frete/seguro/despesas/descontos, ICMS destacado ou não). Estão certas.
- **Centavos:** o arredondamento das contas com % (desconto em %, custo com imposto, IPI, ICMS, preço pelo % sobre o custo) agora é igual ao do banco e da nota fiscal: meio centavo sobe (R$ 10,10 + 5% = R$ 10,61; antes a tela mostrava R$ 10,60). Testado em 20 mil contas contra o banco: nenhuma diferença. O total do Balcão bate com o que a venda grava.
- **Peso e medidas:** "1.250" no peso é 1,25 kg (aqui o ponto é sempre decimal).
- **"-R$ 0,00":** sobra de conta perto de zero agora aparece "R$ 0,00".

### Teste de invasão (V28.3, só o site)

Testado na cópia local (nunca no site da loja), como **estranho sem login**, **funcionário**, **funcionário desativado** e **administrador**:

- **Permissões:** cada tabela (ler, alterar, apagar) e cada função do banco, para as 4 pessoas. Sem login não se lê nada (só o "batimento"); funcionário desativado não faz nada; funcionário não vira administrador, não muda custo, estoque, venda, contas, recebimentos nem o histórico, e não chama funções de administrador. Valores absurdos (quantidade ou preço negativo, desconto maior que a venda, forma de pagamento inventada) são recusados.
- **Código em campos de texto (XSS):** um cliente chamado `<img src=x onerror=alert()>` aparece como texto nas telas, no recibo e nos PDFs; nada roda.
- **Chaves:** nenhuma chave secreta no site montado nem em todo o histórico do GitHub (55 versões). Bibliotecas: `npm audit` sem nenhuma falha.
- **IA:** a assistente nunca recebe o custo das peças.

Corrigido:

- **Proteção do site (`public/_headers`).** Outro site conseguia abrir o sistema "escondido" dentro de uma página dele (golpe do clique escondido / clickjacking). Agora o navegador bloqueia, e também só roda código do próprio site e só conversa com o Supabase, o Sentry e as buscas de CNPJ/CEP. Para isso o tema saiu de dentro do `index.html` (foi para `public/tema-inicial.js`) e a janela de impressão não tem mais código dentro dela. Um teste (`protecao-site.test.js`) reprova se a proteção for apagada ou afrouxada.
- **Planilhas (CSV):** um texto que começa com `=`, `+` ou `@` (ex.: cliente cadastrado como `=HYPERLINK("site-de-golpe")`) virava fórmula ao abrir no Excel. Agora vai como texto, e volta igual se a planilha for importada.

**Depois de publicar:** entre no site, faça login, uma venda, imprima um recibo e baixe um PDF. Se algo parar de funcionar, a proteção bloqueou algum endereço: apague o arquivo `public/_headers`, publique de novo e me avise.

## Faxina 5: código sem repetição e telas grandes divididas

Só organização: o sistema faz exatamente o mesmo (conferido com fotos de todas as telas nos dois temas, a lista de consultas ao banco e o texto dos PDFs, antes e depois).

- **Repetição** caiu de 1,3% para 0,5% do código. Viraram uma peça só: o rodapé dos formulários (`components/ui/RodapeForm.jsx`), o filtro De/Até das listas (`components/ui/FiltroDatas.jsx`), o estado dos formulários (`lib/formulario.js`), a lista que recarrega com o filtro (`lib/carregar.js`), ler % e número no campo (`lib/formatos.js`), o nome dos arquivos do pedido (`lib/arquivos.js`) e o preenchimento pelo CNPJ (cliente e fornecedor, `lib/documentos.js`).
- **Código sem uso apagado:** `pendentesDo` (modo offline) e 24 imports que sobravam. O `npm run lint` agora também reprova import de componente sem uso.
- **Telas grandes divididas:** relatório em PDF (uma função por parte), Balcão (pagamento, conta, faixa do orçamento e crédito do cliente em arquivos próprios) e Relatórios (pasta `pages/relatorios/`, uma aba por arquivo e as contas em `contas.js`, com testes).
- Testes novos: contas dos relatórios e as funções novas (121 testes no total).

## Dados de teste (para alguém testar o sistema da loja)

Na pasta `supabase/dados-de-teste/` há dois arquivos para rodar no **Supabase › SQL Editor** (cole o arquivo inteiro e clique em **Run**):

- **`criar.sql`** cria 5 peças (`TESTE-01` a `TESTE-05`), 5 fornecedores e 5 clientes (nomes começando com `[TESTE]`), 4 veículos (placas `TST…`), 2 bancos (`[TESTE] Bradesco` e `[TESTE] Mercado Pago`, com saldo e uma tarifa no extrato), 4 vendas (Pix no banco de teste, dinheiro com desconto, crédito e uma **a prazo**, que gera conta a receber), 2 orçamentos em aberto, 1 pedido de compra enviado (para testar o recebimento) e 4 despesas do mês. As vendas passam pela mesma função do Balcão, então baixam o estoque de verdade. Uma das peças fica abaixo do mínimo, para aparecer em "Repor estoque". Rodar duas vezes é bloqueado.
- **`criar-bancos.sql`** só serve para quem rodou uma versão antiga do `criar.sql` (sem bancos): acrescenta os 2 bancos de teste ao teste já criado.
- **`apagar.sql`** apaga **só** o que é de teste (incluindo vendas, orçamentos e pedidos feitos durante o teste com essas peças, clientes e fornecedores) e mostra quanto apagou. Não mexe em nada da loja. Se encontrar uma venda que misture peça de teste com peça de verdade, ele **para sem apagar nada** e diz o número da venda: cancele pelo Balcão › Vendas realizadas e rode de novo.

**Dica para quem for testar:** se cadastrar algo novo para testar, comece o nome com **`[TESTE]`** (ou o código da peça com **`TESTE-`**), que o `apagar.sql` também leva embora.

Os dois arquivos foram testados num banco igual ao da loja, com dados de verdade junto: depois de criar, testar e apagar, o estoque, as vendas, os clientes e o histórico de Alterações da loja ficaram exatamente como antes.

## Organização do código (dez/2026)

Faxina sem mudar nada no funcionamento:
- **Lógica junta em `src/lib/`:** `config.js`, `supabase.js` e `util.js` saíram da raiz de `src/`. O relatório em PDF virou `lib/gerarRelatorioPDF.js` (a janela continua em `components/RelatorioPDF.jsx`), e a lista de bancos e os saldos foram para `lib/bancos.js`.
- **Funções repetidas viraram uma só**, no `lib/util.js`: porcentagem (`pct`), data curta (`diaMes`), campo vazio vira nulo (`textoOuNulo`) e link do WhatsApp (`linkWhatsApp`).
- **Telas grandes ganharam pasta própria:** `pages/balcao/`, `pages/cotacoes/`, `pages/pedidos/` e `pages/financeiro/`, cada parte num arquivo. O detalhe da venda e o recibo foram para `components/DetalheVenda.jsx` (o Balcão e Clientes usam).
- **Gráfico "Lucro líquido por mês":** com tudo zerado, a escala não repete mais "R$ 0 / R$ 1".
- Comentários e o `GUIA-DO-CODIGO.md` atualizados com os caminhos novos.

Para atualizar o GitHub, os arquivos antigos precisam ser apagados (os comandos estão na mensagem da entrega). Publicar no Netlify não é urgente: entra no próximo pacote de mudanças.

### Faxina 2 (dez/2026): nomes, comentários e formatação

Também sem mudar nada no funcionamento (as 19 telas e janelas foram fotografadas antes e depois e ficaram iguais):
- **Nomes que dizem o que são:** cerca de 700 variáveis de uma letra ou abreviadas (`f`, `r`, `p`, `obs`, `cli`, `ini`, `fat`, `msg`…) viraram `formulario`, `resposta`, `pedido`, `observacao`, `clienteEscolhido`, `inicio`, `faturamento`, `mensagem`… A troca foi feita por uma ferramenta que entende o código (não por "localizar e substituir"), para não trocar texto da tela por engano.
- **`util.js` separado por assunto:** `formatos.js` (R$, %, números), `datas.js`, `busca.js`, `documentos.js` (placa, CEP, CNPJ, NCM, WhatsApp), `arquivos.js` (CSV e impressão) e `regras.js` (formas de pagamento, estoque baixo).
- **Toda função da `lib/` tem um comentário** dizendo o que recebe e o que devolve.
- **Prettier** formata o código sozinho (linhas até 120 caracteres, uma instrução por linha). `npm run formatar` arruma tudo; `npm run lint` (e o CI) reprova código fora do padrão.

### Faxina 3 (dez/2026): código repetido

Também sem mudar nada no funcionamento (as telas e janelas foram fotografadas antes e depois, e só mudou a hora dos dados de exemplo). O código repetido caiu de 1,37% para 0,93% (medido com o `jscpd`):
- **Funções do servidor:** a conferência de login (logado, ativo e, na Equipe, administrador), a chave do servidor e o CORS estavam copiados nas três funções. Agora ficam em `supabase/functions/_shared/servidor.ts`. Publicar continua igual pelo CLI; **não use mais o "Via Editor"** do Supabase.
- **`components/ui/EscolhaPeriodo.jsx`:** atalhos de período + campos De / Até (Relatório PDF e Calendário de contas).
- **Gráficos:** as linhas de fundo e a coluna do mês (fundo que acende e nome do mês) viraram `LinhasGuia` e `ColunaDoMes`, usadas pelos dois gráficos do Financeiro.
- **Pagamentos:** `useEscolhaDeBanco()` e `aceitaSaldoNegativo()` em `lib/bancos.js` (Pagar despesa e Pagar pedido/boleto), `lerDinheiro()` em `lib/formatos.js` e `components/OpcoesBancos.jsx` (lista de bancos com "(padrão)", em 4 telas).

## Visual novo e tema escuro (dez/2026)

O visual foi escolhido entre 3 propostas desenhadas antes (a "A · Clara e leve", com a "B · Escura" como tema escuro).
- **Visual:** fonte Inter (números alinhados nas colunas de valor), cantos mais arredondados, menu claro com o item aberto em âmbar, estoque e situação como etiquetas coloridas, janelas com topo claro.
- **Tema escuro:** botão **Tema escuro / Tema claro** no menu, logo acima do seu nome. A escolha fica salva **naquele computador** (o balcão pode ficar no escuro e o escritório no claro). Sem escolha, segue o modo escuro do Windows ou do celular.
- **Impressão, recibo, etiquetas e PDFs continuam brancos** nos dois temas.
- **Fontes dentro do site** (pacotes `@fontsource`): não dependem mais do Google Fonts e funcionam sem internet. Rode **`npm install`** uma vez.
- **Celular:** o menu volta a aparecer, numa linha que rola para o lado, embaixo da marca (antes ficava escondido).
- Cores: `src/styles/tema.css` (`:root` = claro, `:root[data-tema='escuro']` = escuro). Lógica do botão: `src/lib/tema.js` (testes em `src/testes/tema.test.js`).

Não tem SQL. Para aparecer na loja precisa **publicar** (uma versão nova).

### Faxina 4 (dez/2026): consultas num lugar só, telas menores e estilo separado

Também sem mudar nada no funcionamento (as telas foram fotografadas antes e depois; as consultas que o sistema faz ao banco foram gravadas antes e depois e são as mesmas):
- **`src/lib/api/`:** as ~90 consultas que estavam espalhadas em 30 telas e componentes viraram funções com nome (`listarClientes()`, `pagarBoleto()`, `extratoDoBanco()`…), um arquivo por assunto. O `npm run lint` não deixa mais uma tela usar o `supabase` direto.
- **Telas grandes divididas:** Nova venda, Formulário de cliente, Detalhe do pedido, Clientes, Financeiro, Contas a receber e Bancos ganharam partes em arquivos próprios (Clientes, Contas a receber e Bancos agora têm pasta).
- **Estilo separado:** o `styles.css` virou a pasta `src/styles/` (tema, base, layout, componentes, celular, telas). O CSS final é o mesmo, byte a byte.
- **`components/ui/`:** Modal, Toasts, EscolhaPeriodo e Graficos (peças genéricas).

## Estrutura dos arquivos

O mapa completo, com o que tem em cada pasta e onde mexer, está no **`GUIA-DO-CODIGO.md`**.

```
supabase/migrations/   → banco de dados, uma versão por arquivo (v1 → v23)
supabase/functions/    → funções do servidor (equipe, placa, assistente com IA)
src/App.jsx            → menu, login e troca de telas
src/lib/               → lógica: conexão, dados da loja, formatos, modo offline, PDF, bancos, tema
src/lib/api/           → todas as consultas ao banco, uma função por consulta (um arquivo por assunto)
src/pages/             → as telas (as grandes em pastas: balcao/, cotacoes/, pedidos/, financeiro/, clientes/…)
src/components/        → pedaços de tela reaproveitados (formulários, busca, assistente…); ui/ = janela, avisos, gráficos
src/styles/            → aparência: tema.css (cores claro/escuro), componentes, telas…
src/testes/            → testes automáticos (npm test)
e2e/                   → testes das telas e o Supabase de mentira (npm run test:e2e, npm run demo)
```
