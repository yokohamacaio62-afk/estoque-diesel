/*
 * FotoPeca.jsx
 * ============
 * Foto da peça (Supabase Storage, pasta pública "fotos-pecas").
 * - Antes de enviar, a foto é reduzida para no máximo 1000 px em JPEG (fica ~150 KB).
 *   Mude "max" e a qualidade 0.82 em reduzir() se quiser.
 * - Só administrador envia/remove (regra na migração v2_vendas_clientes_fornecedores).
 */
import { useRef, useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'

export const BUCKET_FOTOS = 'fotos-pecas'

export function urlFoto(caminho) {
  if (!caminho) return null
  return supabase.storage.from(BUCKET_FOTOS).getPublicUrl(caminho).data.publicUrl
}

// Reduz a foto para no máximo 1000px e JPEG (foto de celular de 5 MB vira ~150 KB).
async function reduzir(arquivo) {
  const imagem = await createImageBitmap(arquivo)
  const max = 1000
  const escala = Math.min(1, max / Math.max(imagem.width, imagem.height))
  const tela = document.createElement('canvas')
  tela.width = Math.round(imagem.width * escala)
  tela.height = Math.round(imagem.height * escala)
  tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height)
  return new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.82))
}

export default function FotoPeca({ produto, editavel, toasts, aoMudar }) {
  const [enviando, setEnviando] = useState(false)
  const [ampliada, setAmpliada] = useState(false)
  const input = useRef(null)
  const url = urlFoto(produto.foto_path)

  async function enviar(evento) {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    setEnviando(true)
    try {
      const blob = await reduzir(arquivo)
      const caminho = `${produto.id}/${Date.now()}.jpg`
      const envio = await supabase.storage.from(BUCKET_FOTOS).upload(caminho, blob, { contentType: 'image/jpeg' })
      if (envio.error) throw envio.error
      const { error } = await supabase.from('produtos').update({ foto_path: caminho }).eq('id', produto.id)
      if (error) throw error
      if (produto.foto_path) await supabase.storage.from(BUCKET_FOTOS).remove([produto.foto_path])
      toasts.ok('Foto salva.')
      aoMudar?.()
    } catch (erro) {
      toasts.erro('Não foi possível salvar a foto: ' + mensagemErro(erro))
    }
    setEnviando(false)
  }

  async function remover() {
    if (!confirm('Remover a foto desta peça?')) return
    const { error } = await supabase.from('produtos').update({ foto_path: null }).eq('id', produto.id)
    if (error) return toasts.erro(mensagemErro(error))
    await supabase.storage.from(BUCKET_FOTOS).remove([produto.foto_path])
    toasts.ok('Foto removida.')
    aoMudar?.()
  }

  return (
    <div className="foto-peca">
      {url ? (
        <img src={url} alt={produto.descricao} onClick={() => setAmpliada(true)} title="Clique para ampliar" />
      ) : (
        <div className="sem-foto">sem foto</div>
      )}
      {editavel && (
        <div className="foto-acoes">
          <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={enviar} />
          <button type="button" className="btn mini" disabled={enviando} onClick={() => input.current.click()}>
            {enviando ? 'Enviando…' : url ? 'Trocar foto' : 'Adicionar foto'}
          </button>
          {url && (
            <button type="button" className="btn mini perigo" onClick={remover}>
              Remover
            </button>
          )}
        </div>
      )}
      {ampliada && (
        <div className="modal-fundo" onClick={() => setAmpliada(false)}>
          <img className="foto-ampliada" src={url} alt={produto.descricao} />
        </div>
      )}
    </div>
  )
}
