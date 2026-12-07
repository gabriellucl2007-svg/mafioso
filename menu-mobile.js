// ===================================================================
// MENU-MOBILE.JS — abre/fecha o menu no celular (☰).
// Separado do scripts.js pra ficar independente.
// Fecha pelo botão X dentro do drawer, tocando fora dele (overlay),
// com a tecla Escape ou tocando num item do menu.
// ===================================================================

document.addEventListener('DOMContentLoaded', () => {

  const menuToggle = document.getElementById('menuToggle');
  const menuClose = document.getElementById('menuClose');
  const mainNav = document.getElementById('mainNav');
  const overlay = document.getElementById('menuOverlay');

  if (!menuToggle || !mainNav) return;

  function abrirMenu() {
    menuToggle.classList.add('active');
    menuToggle.setAttribute('aria-expanded', 'true');
    menuToggle.setAttribute('aria-label', 'Fechar menu');
    mainNav.classList.add('active');
    if (overlay) overlay.classList.add('ativo');
    document.body.style.overflow = 'hidden';
  }

  function fecharMenu() {
    menuToggle.classList.remove('active');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Abrir menu');
    mainNav.classList.remove('active');
    if (overlay) overlay.classList.remove('ativo');
    document.body.style.overflow = '';
  }

  function menuAberto() {
    return mainNav.classList.contains('active');
  }

  menuToggle.addEventListener('click', () => {
    if (menuAberto()) fecharMenu();
    else abrirMenu();
  });

  if (menuClose) menuClose.addEventListener('click', fecharMenu);
  if (overlay) overlay.addEventListener('click', fecharMenu);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuAberto()) fecharMenu();
  });

  mainNav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', fecharMenu);
  });

});
