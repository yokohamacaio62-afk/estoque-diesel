/*
 * Balcao.jsx
 * ==========
 * BALCÃO (vendas): a tela mais usada no dia a dia. Duas abas:
 * - Nova venda (NovaVenda.jsx): carrinho, cliente/veículo, pagamento, desconto, troco. F2 finaliza.
 * - Vendas realizadas (ListaVendas.jsx): filtros, detalhe, cancelamento (só admin) e reimpressão.
 * O detalhe e o RECIBO ficam em components/DetalheVenda.jsx (a tela de Clientes também usa).
 */
import { useEffect, useState } from 'react'
import { NovaVenda } from './NovaVenda.jsx'
import { ListaVendas } from './ListaVendas.jsx'

export default function Balcao(props) {
  const [aba, setAba] = useState('nova')
  useEffect(() => {
    if (props.cotacaoEmVenda) setAba('nova')
  }, [props.cotacaoEmVenda])
  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Balcão</h1>
          <p className="sub-titulo">Vendas com baixa automática no estoque</p>
        </div>
        <div className="abas abas-topo">
          <button className={'aba' + (aba === 'nova' ? ' ativa' : '')} onClick={() => setAba('nova')}>
            Nova venda
          </button>
          <button className={'aba' + (aba === 'lista' ? ' ativa' : '')} onClick={() => setAba('lista')}>
            Vendas realizadas
          </button>
        </div>
      </header>
      {aba === 'nova' ? <NovaVenda {...props} verVendas={() => setAba('lista')} /> : <ListaVendas {...props} />}
    </section>
  )
}
