/*
 * RodapeForm.jsx
 * ==============
 * RODAPÉ DOS FORMULÁRIOS:  [Excluir] ················ [Cancelar] [Salvar]
 * - Fica dentro do <form>: o botão Salvar é o "submit" (Enter também salva).
 * - aoExcluir: só aparece o botão Excluir quando é passado (ex.: editando, e só para admin).
 * - textoSalvar: troca a palavra do botão principal (ex.: "Confirmar pagamento").
 */
export default function RodapeForm({ salvando, aoCancelar, aoExcluir = null, textoSalvar = 'Salvar' }) {
  return (
    <div className="acoes-form">
      {aoExcluir && (
        <button type="button" className="btn perigo" onClick={aoExcluir}>
          Excluir
        </button>
      )}
      <span className="espaco" />
      <button type="button" className="btn" onClick={aoCancelar}>
        Cancelar
      </button>
      <button className="btn primario" disabled={salvando}>
        {salvando ? 'Salvando…' : textoSalvar}
      </button>
    </div>
  )
}
