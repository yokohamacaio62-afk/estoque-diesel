/*
 * main.jsx
 * ========
 * Ponto de entrada do sistema.
 * Liga o React na <div id="root"> do index.html e carrega o estilo (styles.css).
 * Normalmente você NÃO precisa mexer aqui.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)
