/*
 * tema.js
 * =======
 * TEMA CLARO / ESCURO. As cores de cada tema ficam em styles/tema.css (:root e :root[data-tema='escuro']);
 * aqui só se decide qual vale, colocando data-tema="claro" ou "escuro" no <html>.
 * - Sem escolha salva: segue o Windows / celular (modo escuro do sistema) e acompanha se ele mudar.
 * - Botão sol/lua no menu: salva a escolha NESTE computador (localStorage), cada computador tem a sua.
 * O index.html já aplica o tema antes de a tela aparecer (sem "piscar" branco); este arquivo cuida do resto.
 */
import { useEffect, useState } from 'react'

const CHAVE = 'tema'
const sistemaEscuro = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false

/** Escolha salva neste computador: 'claro', 'escuro' ou null (seguir o sistema). */
export function temaSalvo() {
  try {
    const valor = localStorage.getItem(CHAVE)
    return valor === 'claro' || valor === 'escuro' ? valor : null
  } catch (_) {
    return null // navegador sem localStorage: segue o sistema
  }
}

/** Tema que vale agora: o salvo ou, sem escolha, o do sistema. */
export const temaAtual = () => temaSalvo() || (sistemaEscuro() ? 'escuro' : 'claro')

/** Aplica um tema no <html> (e na cor da barra do navegador no celular). */
export function aplicarTema(tema) {
  document.documentElement.dataset.tema = tema
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'escuro' ? '#0a0b0d' : '#ffffff')
}

/** Guarda a escolha neste computador e aplica na hora. */
export function salvarTema(tema) {
  try {
    localStorage.setItem(CHAVE, tema)
  } catch (_) {
    /* sem localStorage: vale só até fechar */
  }
  aplicarTema(tema)
}

/**
 * Hook do botão sol/lua: devolve [tema, alternar].
 * Enquanto não houver escolha salva, acompanha o modo escuro do sistema.
 */
export function useTema() {
  const [tema, setTema] = useState(temaAtual)
  useEffect(() => {
    aplicarTema(tema)
  }, [tema])
  useEffect(() => {
    const consulta = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!consulta) return
    const mudou = () => {
      if (!temaSalvo()) setTema(consulta.matches ? 'escuro' : 'claro')
    }
    consulta.addEventListener('change', mudou)
    return () => consulta.removeEventListener('change', mudou)
  }, [])
  const alternar = () => {
    const novo = tema === 'escuro' ? 'claro' : 'escuro'
    salvarTema(novo)
    setTema(novo)
  }
  return [tema, alternar]
}
