// Tema claro/escuro antes de a tela aparecer (sem piscar branco). Detalhes em src/lib/tema.js
// (fica num arquivo separado, e não dentro do index.html, para a proteção do site — _headers — poder
//  proibir qualquer código "solto" na página)
try {
  var t = localStorage.getItem('tema')
  if (t !== 'claro' && t !== 'escuro') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'
  document.documentElement.dataset.tema = t
} catch (e) {}
