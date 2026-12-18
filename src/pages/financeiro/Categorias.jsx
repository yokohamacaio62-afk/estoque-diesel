/*
 * Categorias.jsx
 * ==============
 * CATEGORIAS DE DESPESA (tabela despesa_categorias): criar e ativar/desativar.
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'

export function Categorias({ categorias, toasts, aoFechar, recarregar }) {
  const [nome, setNome] = useState('')
  async function adicionar(evento) {
    evento.preventDefault()
    const { error } = await supabase.from('despesa_categorias').insert({ nome: nome.trim() })
    if (error) return toasts.erro(error.code === '23505' ? 'Essa categoria já existe.' : mensagemErro(error))
    setNome('')
    recarregar()
  }
  async function alternar(categoria) {
    const { error } = await supabase
      .from('despesa_categorias')
      .update({ ativo: !categoria.ativo })
      .eq('id', categoria.id)
    if (error) return toasts.erro(mensagemErro(error))
    recarregar()
  }
  return (
    <Modal titulo="Categorias de despesa" aoFechar={aoFechar}>
      <p className="dica">
        Crie as categorias do seu jeito. Desativar uma categoria só tira ela da lista de escolha — as despesas antigas
        continuam.
      </p>
      <ul className="lista">
        {categorias.map((categoria) => (
          <li key={categoria.id} className={!categoria.ativo ? 'inativo' : ''}>
            <div>{categoria.nome}</div>
            <button className="btn mini" onClick={() => alternar(categoria)}>
              {categoria.ativo ? 'Desativar' : 'Ativar'}
            </button>
          </li>
        ))}
      </ul>
      <form className="campo-com-botao mt" onSubmit={adicionar}>
        <input
          className="inline"
          placeholder="Nova categoria (ex.: Marketing)"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          required
        />
        <button className="btn primario">Adicionar</button>
      </form>
    </Modal>
  )
}
