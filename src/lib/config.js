/*
 * config.js
 * =========
 * DADOS DA LOJA — aparecem no recibo, no orçamento (cotação), no pedido de compra e no topo do menu.
 *
 * Os dados reais ficam no arquivo .env (que NÃO vai para o GitHub):
 *   VITE_LOJA_NOME, VITE_LOJA_RAZAO_SOCIAL, VITE_LOJA_DOCUMENTO,
 *   VITE_LOJA_ENDERECO, VITE_LOJA_TELEFONE, VITE_LOJA_RODAPE
 * Se alguma variável não existir, é usado o valor de exemplo abaixo.
 * Depois de mudar o .env, reinicie o "npm run dev" (ou rode "npm run build" de novo).
 */
const env = import.meta.env

export const LOJA = {
  nome: env.VITE_LOJA_NOME || 'Minha Autopeças',
  razaoSocial: env.VITE_LOJA_RAZAO_SOCIAL || 'Empresa Exemplo - ME',
  documento: env.VITE_LOJA_DOCUMENTO || 'CNPJ 00.000.000/0000-00',
  endereco: env.VITE_LOJA_ENDERECO || 'Rua Exemplo, 123 — Bairro, Cidade - UF, CEP 00000-000',
  telefone: env.VITE_LOJA_TELEFONE || '(00) 00000-0000',
  rodapeRecibo: env.VITE_LOJA_RODAPE || 'Obrigado pela preferência!',
}
