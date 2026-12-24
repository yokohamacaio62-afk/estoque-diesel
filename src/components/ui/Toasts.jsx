/*
 * Toasts.jsx
 * ==========
 * Avisos que aparecem no canto da tela (verde = ok, vermelho = erro).
 * Uso nas telas: toasts.ok('Salvo!')  /  toasts.erro('Deu errado').
 * Tempo na tela: 3,5 s (ok) e 7 s (erro) — mude em setTimeout() abaixo.
 */
import { useCallback, useMemo, useRef, useState } from 'react'

// Retorna [itens, acoes]. "acoes" é estável (não muda a cada aviso).
export function useToasts() {
  const [itens, setItens] = useState([])
  const id = useRef(0)
  const remover = useCallback((x) => setItens((l) => l.filter((t) => t.id !== x)), [])
  const add = useCallback(
    (tipo, texto) => {
      const novo = { id: ++id.current, tipo, texto }
      setItens((l) => [...l, novo])
      setTimeout(() => remover(novo.id), tipo === 'erro' ? 7000 : 3500)
    },
    [remover],
  )
  const acoes = useMemo(
    () => ({
      remover,
      ok: (t) => add('ok', t),
      erro: (t) => add('erro', t),
    }),
    [remover, add],
  )
  return [itens, acoes]
}

export function Toasts({ itens, remover }) {
  return (
    <div className="toasts" aria-live="polite">
      {itens.map((item) => (
        <div key={item.id} className={'toast ' + item.tipo} onClick={() => remover(item.id)}>
          {item.texto}
        </div>
      ))}
    </div>
  )
}
