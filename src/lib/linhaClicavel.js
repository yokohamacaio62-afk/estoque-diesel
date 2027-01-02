/*
 * linhaClicavel.js — deixa uma linha de tabela abrir um item ao clicar (ou com Tab + Enter no teclado).
 * Clique em botão, link ou campo DENTRO da linha não abre o item: cada um faz a sua ação.
 * Uso: <tr {...linhaClicavel(() => abrir(item), 'inativo')}>
 */
const DENTRO_DA_LINHA = 'button, a, input, select, textarea, label, summary, img'

export function linhaClicavel(abrir, classeExtra = '') {
  return {
    className: ('linha-clicavel ' + classeExtra).trim(),
    tabIndex: 0,
    onClick: (evento) => {
      if (evento.target.closest(DENTRO_DA_LINHA)) return
      abrir()
    },
    onKeyDown: (evento) => {
      if (evento.key === 'Enter' && evento.target === evento.currentTarget) {
        evento.preventDefault()
        abrir()
      }
    },
  }
}
