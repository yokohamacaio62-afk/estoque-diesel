/*
 * Modal.jsx
 * =========
 * Janela sobreposta (pop-up) usada em todo o sistema.
 * - Fecha com Esc, no ×, ou clicando fora. Se houver uma janela dentro de outra,
 *   o Esc fecha só a de cima (controlado pela "pilha").
 * - largo: true deixa a janela mais larga (formulários grandes).
 */
import { useEffect, useRef } from 'react'

// Pilha de janelas abertas: Esc fecha só a de cima.
const pilha = []

export default function Modal({ titulo, aoFechar, children, largo }) {
  const id = useRef(Symbol('modal'))
  const fechar = useRef(aoFechar)
  fechar.current = aoFechar

  useEffect(() => {
    const eu = id.current
    pilha.push(eu)
    const tecla = (evento) => {
      if (evento.key === 'Escape' && pilha[pilha.length - 1] === eu) {
        evento.stopPropagation()
        fechar.current()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('keydown', tecla)
      const posicao = pilha.indexOf(eu)
      if (posicao >= 0) pilha.splice(posicao, 1)
    }
  }, [])

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={'modal' + (largo ? ' largo' : '')} role="dialog" aria-modal="true">
        <header className="modal-topo">
          <h2>{titulo}</h2>
          <button className="btn-fechar" onClick={aoFechar} aria-label="Fechar">
            ×
          </button>
        </header>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  )
}
