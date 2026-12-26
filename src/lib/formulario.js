/*
 * formulario.js
 * =============
 * useFormulario(): o estado de um formulário de cadastro (cliente, peça, banco, despesa…).
 *
 *   const [formulario, setFormulario, set] = useFormulario({ nome: '', ativo: true })
 *   <input value={formulario.nome} onChange={set('nome')} />
 *   <input type="checkbox" checked={formulario.ativo} onChange={set('ativo')} />
 *
 * set('campo') devolve o onChange do campo: guarda o texto digitado (ou marcado/desmarcado,
 * na caixa de seleção). setFormulario continua disponível para mudar vários campos de uma vez.
 */
import { useCallback, useState } from 'react'

export function useFormulario(inicial) {
  const [formulario, setFormulario] = useState(inicial)
  const set = useCallback(
    (campo) => (evento) => {
      const valor = evento.target.type === 'checkbox' ? evento.target.checked : evento.target.value
      setFormulario((atual) => ({ ...atual, [campo]: valor }))
    },
    [],
  )
  return [formulario, setFormulario, set]
}
