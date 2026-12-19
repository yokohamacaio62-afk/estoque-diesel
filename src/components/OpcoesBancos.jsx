/*
 * OpcoesBancos.jsx
 * ================
 * As opções de um <select> de banco: nome e "(padrão)" no banco padrão.
 * Usado no Balcão (Pix), Contas a receber, Pagar despesa e Pagar pedido/boleto.
 */
export default function OpcoesBancos({ bancos }) {
  return bancos.map((banco) => (
    <option key={banco.id} value={banco.id}>
      {banco.nome}
      {banco.padrao ? ' (padrão)' : ''}
    </option>
  ))
}
