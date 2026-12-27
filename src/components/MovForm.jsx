/*
 * MovForm.jsx
 * ===========
 * Janela de ENTRADA / SAÍDA / AJUSTE de estoque de uma peça (botões “+ Entrada” e “− Saída”).
 * Grava na tabela "movimentacoes"; quem atualiza o estoque é o próprio banco
 * (função private.aplicar_movimentacao, migração v1_schema), que também bloqueia estoque negativo.
 * - Ajuste (inventário) só aparece para administrador.
 * - Para VENDA use o Balcão (registra preço, cliente e pagamento); aqui é para o resto.
 */
import { useState } from 'react'
import Modal from './ui/Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { lerNumero, qtd, moeda } from '../lib/formatos.js'
import { registrarMovimentacao } from '../lib/api/movimentacoes.js'

const TIPOS = {
  entrada: {
    titulo: 'Entrada',
    feito: 'Entrada registrada',
    verbo: 'Registrar entrada',
    dica: 'Compra, devolução de cliente, troca de garantia…',
  },
  saida: {
    titulo: 'Saída',
    feito: 'Saída registrada',
    verbo: 'Registrar saída',
    dica: 'Venda no balcão, uso na oficina, perda…',
  },
  ajuste: {
    titulo: 'Ajuste (inventário)',
    feito: 'Ajuste registrado',
    verbo: 'Ajustar estoque',
    dica: 'Informe a quantidade que você CONTOU na prateleira.',
  },
}

export default function MovForm({ produto, tipoInicial = 'saida', admin, toasts, aoFechar, aoSalvar }) {
  const [tipo, setTipo] = useState(tipoInicial)
  const [quantidade, setQuantidade] = useState(tipoInicial === 'ajuste' ? String(produto.estoque) : '1')
  const [custo, setCusto] = useState('')
  const [documento, setDocumento] = useState('')
  const [pessoa, setPessoa] = useState('')
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)

  const quantidadeNum = lerNumero(quantidade)
  const atual = Number(produto.estoque)
  const resultado =
    tipo === 'entrada' ? atual + quantidadeNum : tipo === 'saida' ? atual - quantidadeNum : quantidadeNum
  const invalido =
    !Number.isFinite(quantidadeNum) || quantidadeNum < 0 || (tipo !== 'ajuste' && quantidadeNum === 0) || resultado < 0

  async function salvar(evento) {
    evento.preventDefault()
    if (invalido) return
    const custoNum = custo.trim() ? lerNumero(custo) : null
    if (custoNum !== null && (!Number.isFinite(custoNum) || custoNum < 0))
      return toasts.erro('Custo unitário inválido.')
    setSalvando(true)
    const { error } = await registrarMovimentacao({
      produto_id: produto.id,
      tipo,
      quantidade: quantidadeNum,
      custo_unitario: tipo === 'entrada' ? custoNum : null,
      documento: documento.trim() || null,
      cliente_fornecedor: pessoa.trim() || null,
      observacao: observacao.trim() || null,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`${TIPOS[tipo].feito}: ${produto.codigo} → estoque ${qtd(resultado)} ${produto.unidade}`)
    aoSalvar()
  }

  return (
    <Modal titulo={TIPOS[tipo].titulo} aoFechar={aoFechar}>
      <div className="mov-produto">
        <span className="codigo">{produto.codigo}</span>
        <strong>{produto.descricao}</strong>
        {produto.aplicacao && <small>{produto.aplicacao}</small>}
      </div>

      <div className="abas">
        {Object.keys(TIPOS)
          .filter((t) => t !== 'ajuste' || admin)
          .map((opcaoTipo) => (
            <button
              key={opcaoTipo}
              type="button"
              className={'aba ' + opcaoTipo + (tipo === opcaoTipo ? ' ativa' : '')}
              onClick={() => {
                setTipo(opcaoTipo)
                if (opcaoTipo === 'ajuste') setQuantidade(String(produto.estoque))
              }}
            >
              {TIPOS[opcaoTipo].titulo}
            </button>
          ))}
      </div>

      <form onSubmit={salvar} className="form">
        <p className="dica">{TIPOS[tipo].dica}</p>
        <div className="linha-form">
          <label>
            {tipo === 'ajuste' ? 'Quantidade contada' : 'Quantidade'} ({produto.unidade})
            <input
              inputMode="decimal"
              value={quantidade}
              autoFocus
              onChange={(e) => setQuantidade(e.target.value)}
              onFocus={(e) => e.target.select()}
            />
          </label>
          {tipo === 'entrada' && admin && (
            <label>
              Custo unitário (opcional)
              <input
                inputMode="decimal"
                placeholder={moeda(produto.custo)}
                value={custo}
                onChange={(e) => setCusto(e.target.value)}
              />
            </label>
          )}
        </div>

        <div className="previa">
          <span>
            Estoque atual <b>{qtd(atual)}</b>
          </span>
          <span className="seta">→</span>
          <span className={resultado < 0 ? 'negativo' : ''}>
            Depois <b>{Number.isFinite(resultado) ? qtd(resultado) : '—'}</b>
          </span>
        </div>
        {resultado < 0 && <p className="erro-campo">Não há estoque suficiente para essa saída.</p>}

        <div className="linha-form">
          <label>
            {tipo === 'entrada' ? 'Nota fiscal / pedido' : 'Nº venda / OS'}
            <input value={documento} onChange={(e) => setDocumento(e.target.value)} />
          </label>
          <label>
            {tipo === 'entrada' ? 'Fornecedor' : 'Cliente / veículo'}
            <input value={pessoa} onChange={(e) => setPessoa(e.target.value)} />
          </label>
        </div>
        <label>
          Observação
          <input value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </label>

        <div className="acoes-form">
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className={'btn primario ' + tipo} disabled={invalido || salvando}>
            {salvando ? 'Salvando…' : TIPOS[tipo].verbo}
          </button>
        </div>
      </form>
    </Modal>
  )
}
