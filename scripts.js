// ===================================================================
// MÁFIA BARBEARIA — SCRIPT.JS
// ===================================================================

document.addEventListener('DOMContentLoaded', () => {

  /* ---------- HEADER AO ROLAR ---------- */
  const header = document.getElementById('header');
  if (header) {
    window.addEventListener('scroll', () => {
      header.style.boxShadow = window.scrollY > 20 ? '0 1px 0 rgba(0,0,0,0.4)' : 'none';
    });
  }

  /* ---------- REVEAL ON SCROLL ---------- */
  const revealEls = document.querySelectorAll('.reveal');
  if (revealEls.length) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    revealEls.forEach(el => observer.observe(el));
  }

  /* ---------- WHATSAPP FLUTUANTE: some na seção de agendamento ---------- */
  /* O botão é fixo na tela; sem isso ele ficaria por cima do botão
     "Confirmar agendamento" no mobile enquanto o usuário rola o formulário. */
  const whatsFlutuante = document.getElementById("whatsFlutuante");
  const secaoAgendamento = document.getElementById("agendamento");
  if (whatsFlutuante && secaoAgendamento && "IntersectionObserver" in window) {
    const obsWhats = new IntersectionObserver((entries) => {
      entries.forEach(entry => whatsFlutuante.classList.toggle("whats-flutuante--oculto", entry.isIntersecting));
    }, { threshold: 0.05 });
    obsWhats.observe(secaoAgendamento);
  }

  /* ---------- PARALLAX SUTIL NO HERO ---------- */
  const heroWatermark = document.getElementById('heroWatermark');
  const heroVisual = document.getElementById('heroVisual');
  if (heroWatermark || heroVisual) {
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      if (heroWatermark) heroWatermark.style.transform = `translate(-50%, calc(-50% + ${y * 0.08}px))`;
      if (heroVisual) heroVisual.style.transform = `translateY(${y * 0.04}px)`;
    }, { passive: true });
  }

});
