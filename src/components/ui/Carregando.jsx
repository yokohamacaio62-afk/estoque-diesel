/*
 * Carregando.jsx — o mesmo "Carregando…" em todas as telas (também avisa leitores de tela: role="status").
 */
export default function Carregando({ texto = 'Carregando…' }) {
  return (
    <p className="carregando" role="status">
      {texto}
    </p>
  )
}
