// ===================================================================
// CONTEUDO.JS — busca serviços, equipe e configurações no Supabase
// e preenche o site público. Qualquer alteração feita na ADM aparece
// aqui automaticamente, sem precisar mexer em código.
//
// Carregamento: as 4 consultas (serviços, equipe, galeria e
// configurações) partem em paralelo. Enquanto cada uma não responde,
// a seção mostra um esqueleto no lugar do texto "Carregando...".
// Se uma consulta falhar, a seção mostra "Tentar de novo" e só
// aquela consulta é refeita — as outras não são afetadas.
// ===================================================================

import { supabase } from "./supabase-client.js";

function escapeHTML(str) {
  return String(str ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function formatarPreco(valor) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function soDigitos(str) {
  return (str || "").replace(/\D/g, "");
}

/* ---------- ESQUELETO DE CARREGAMENTO ---------- */
// Mesma paleta do site (preto/cinza); o brilho vem do CSS (.esqueleto).
function esqueletoServicos() {
  const card = `
    <div class="servico-card esqueleto-card" aria-hidden="true">
      <span class="esqueleto esqueleto-linha esqueleto-linha--curta"></span>
      <span class="esqueleto esqueleto-linha esqueleto-linha--titulo"></span>
      <span class="esqueleto esqueleto-linha"></span>
      <span class="esqueleto esqueleto-linha esqueleto-linha--curta"></span>
    </div>`;
  return card + card + card;
}

function esqueletoEquipe() {
  const card = `<div class="barbeiro-card esqueleto-bloco" aria-hidden="true"></div>`;
  return card + card;
}

// Erro com botão que refaz só a consulta daquela seção.
function htmlErroRetry(mensagem, alvo) {
  return `<div class="conteudo-erro"><p class="plano-vazio">${escapeHTML(mensagem)}</p>` +
    `<button type="button" class="btn-mini-solid" data-retry="${alvo}">Tentar de novo</button></div>`;
}

function ligarRetry(container, alvo, aoTentar) {
  const btn = container && container.querySelector('[data-retry]');
  if (btn) btn.addEventListener("click", () => { aoTentar(); });
}

/* ---------- SERVIÇOS ---------- */
async function renderServicos() {
  const grid = document.getElementById("servicosGrid");
  const selectServico = document.getElementById("servico");
  if (!grid && !selectServico) return;

  if (grid) grid.innerHTML = esqueletoServicos();

  let data, error;
  try {
    ({ data, error } = await supabase
      .from("servicos")
      .select("*")
      .eq("ativo", true)
      .order("ordem", { ascending: true }));
  } catch (e) {
    error = e;
  }

  if (error || !data) {
    if (grid) {
      grid.innerHTML = htmlErroRetry("Não foi possível carregar os serviços agora.", "servicos");
      grid.removeAttribute("aria-busy");
      ligarRetry(grid, "servicos", renderServicos);
    }
    if (selectServico) selectServico.innerHTML = `<option value="">Não foi possível carregar</option>`;
    return;
  }

  if (grid) {
    grid.removeAttribute("aria-busy");
    if (!data.length) {
      grid.innerHTML = `<p class="plano-vazio">Nenhum serviço disponível no momento.</p>`;
    } else {
      grid.innerHTML = data.map((s, i) => {
        const ehCombo = /combo/i.test(s.nome || "");
        return `
        <div class="servico-card${ehCombo ? " servico-card--destaque" : ""}">
          <span class="servico-num">${String(i + 1).padStart(2, "0")}</span>
          ${ehCombo ? `<span class="servico-selo">Mais pedido</span>` : ""}
          <h3>${escapeHTML(s.nome)}</h3>
          <p>${escapeHTML(s.descricao || "")}</p>
          <div class="servico-foot">
            <span class="servico-preco">${formatarPreco(s.preco)}</span>
            <a href="#agendamento" class="btn-mini-solid servico-agendar">Agendar</a>
          </div>
        </div>
      `;
      }).join("");
    }
  }

  if (selectServico) {
    selectServico.innerHTML = data.length
      ? `<option value="">Escolha um serviço</option>` + data.map(s => `<option value="${s.id}" data-nome="${escapeHTML(s.nome)}" data-duracao="${s.duracao_minutos}">${escapeHTML(s.nome)} — ${formatarPreco(s.preco)}</option>`).join("")
      : `<option value="">Nenhum serviço disponível</option>`;
  }
}

/* ---------- EQUIPE ---------- */
async function renderEquipe() {
  const grid = document.getElementById("equipeGrid");
  const selectBarbeiro = document.getElementById("barbeiroSelect");
  if (!grid && !selectBarbeiro) return;

  if (grid) grid.innerHTML = esqueletoEquipe();

  let data, error;
  try {
    ({ data, error } = await supabase
      .from("barbeiros")
      .select("*")
      .eq("ativo", true)
      .order("ordem", { ascending: true }));
  } catch (e) {
    error = e;
  }

  if (error || !data) {
    if (grid) {
      grid.innerHTML = htmlErroRetry("Não foi possível carregar a equipe agora.", "equipe");
      grid.removeAttribute("aria-busy");
      ligarRetry(grid, "equipe", renderEquipe);
    }
    if (selectBarbeiro) selectBarbeiro.innerHTML = `<option value="">Não foi possível carregar</option>`;
    return;
  }

  if (grid) {
    grid.removeAttribute("aria-busy");
    grid.classList.toggle("equipe-grid--single", data.length === 1);
    if (!data.length) {
      grid.innerHTML = `<p class="plano-vazio">Equipe em atualização.</p>`;
    } else {
      grid.innerHTML = data.map(b => `
        <div class="barbeiro-card">
          <div class="barbeiro-foto">
            <img src="${b.foto_url || "favicon.svg"}" alt="${escapeHTML(b.nome)}, barbeiro da Máfia Barbearia" loading="lazy">
          </div>
          <div class="barbeiro-overlay"></div>
          <div class="barbeiro-info">
            <span class="barbeiro-especialidade">${escapeHTML(b.especialidade || "Barbeiro")}</span>
            <h3>${escapeHTML(b.nome)}</h3>
            <p class="barbeiro-frase">"${escapeHTML(b.frase || "")}"</p>
            <a href="barbeiro.html?slug=${encodeURIComponent(b.slug)}" class="btn btn-mini">Ver perfil de ${escapeHTML(b.nome)}</a>
          </div>
        </div>
      `).join("");
    }
  }

  if (selectBarbeiro) {
    selectBarbeiro.innerHTML = data.length
      ? `<option value="">Escolha um barbeiro</option>` + data.map(b => `<option value="${b.id}">${escapeHTML(b.nome)}</option>`).join("")
      : `<option value="">Nenhum barbeiro disponível</option>`;
  }

  return data;
}

/* ---------- CONFIGURAÇÕES / CONTATO / HORÁRIOS / RODAPÉ ---------- */
const CONFIG_ESQUELETO_IDS = ["hSegSex", "hSabado", "hDomingo", "ctEndereco", "ctTelefoneLink", "ctInstagramLink"];

function mostrarEsqueletoConfig() {
  esconderLinksContato();
  CONFIG_ESQUELETO_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add("esqueleto", "esqueleto-linha");
  });
}

// Links de contato ficam escondidos até a config carregar: antes, com
// href="#", eles estavam visíveis e mortos se o banco falhasse antes
// do retry. No erro eles continuam escondidos; no sucesso, voltam.
const CONTATO_LINK_IDS = ["ctTelefoneLink", "ctInstagramLink", "ctWhatsBtn", "ctMapaLink", "ftInstagram"];
function esconderLinksContato() {
  CONTATO_LINK_IDS.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = "none"; });
  const whats = document.getElementById("whatsFlutuante");
  if (whats) whats.style.display = "none";
}
function mostrarLinksContato() {
  CONTATO_LINK_IDS.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = ""; });
}

function limparEsqueletoConfig() {
  CONFIG_ESQUELETO_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove("esqueleto", "esqueleto-linha");
  });
  const retry = document.getElementById("configRetry");
  if (retry) retry.remove();
}

// Antes, se a consulta falhava, horários e contato ficavam em
// "Carregando..." para sempre. Agora voltam para "—" e aparece
// um botão "Tentar de novo" que refaz só esta consulta.
function mostrarRetryConfig() {
  limparEsqueletoConfig();
  const set = (id, texto) => { const el = document.getElementById(id); if (el) el.textContent = texto; };
  set("hSegSex", "—");
  set("hSabado", "—");
  set("hDomingo", "—");
  set("ctEndereco", "—");
  set("ctTelefoneLink", "—");
  set("ctInstagramLink", "—");

  if (document.getElementById("configRetry")) return;
  const grid = document.getElementById("horariosGrid");
  if (!grid) return;
  const div = document.createElement("div");
  div.id = "configRetry";
  div.className = "conteudo-erro";
  div.innerHTML = `<p class="plano-vazio">Não foi possível carregar horários e contato agora.</p>` +
    `<button type="button" class="btn-mini-solid" data-retry="config">Tentar de novo</button>`;
  grid.insertAdjacentElement("afterend", div);
  div.querySelector("[data-retry]")?.addEventListener("click", () => {
    div.remove();
    renderConfig().then(config => renderSEO(config));
  });
}

async function renderConfig() {
  mostrarEsqueletoConfig();

  let data, error;
  try {
    ({ data, error } = await supabase.from("configuracoes").select("*").eq("id", 1).single());
  } catch (e) {
    error = e;
  }
  if (error || !data) {
    mostrarRetryConfig();
    return;
  }
  limparEsqueletoConfig();

  const seg = `${(data.seg_sex_abre || "").slice(0,5).replace(":","h")} às ${(data.seg_sex_fecha || "").slice(0,5).replace(":","h")}`;
  const sab = `${(data.sabado_abre || "").slice(0,5).replace(":","h")} às ${(data.sabado_fecha || "").slice(0,5).replace(":","h")}`;
  const dom = `${(data.domingo_abre || "").slice(0,5).replace(":","h")} às ${(data.domingo_fecha || "").slice(0,5).replace(":","h")}`;
  const domTexto = data.domingo_funciona ? dom : "Fechado";
  const whatsDigitos = soDigitos(data.whatsapp);
  const enderecoUrl = encodeURIComponent(data.endereco || "");

  const set = (id, texto) => { const el = document.getElementById(id); if (el) el.textContent = texto; };
  const setHref = (id, href) => { const el = document.getElementById(id); if (el) el.href = href; };

  // Seção "Horários"
  set("hSegSex", seg);
  set("hSabado", sab);
  set("hDomingo", domTexto);
  const rowDomingo = document.getElementById("hDomingoRow");
  if (rowDomingo) rowDomingo.classList.toggle("fechado", !data.domingo_funciona);

  // Seção "Contato"
  set("ctEndereco", data.endereco || "—");
  set("ctTelefoneLink", data.telefone || "—");
  setHref("ctTelefoneLink", `tel:+${soDigitos(data.telefone)}`);
  set("ctInstagramLink", data.instagram || "—");
  if (data.instagram) setHref("ctInstagramLink", `https://instagram.com/${data.instagram.replace("@", "")}`);
  if (whatsDigitos) setHref("ctWhatsBtn", `https://wa.me/${whatsDigitos}`);
  // Botão flutuante de WhatsApp: usa o mesmo número do contato.
  // Sem número configurado, o botão some em vez de ficar morto.
  const whatsFlutuante = document.getElementById("whatsFlutuante");
  if (whatsFlutuante) {
    if (whatsDigitos) { whatsFlutuante.href = `https://wa.me/${whatsDigitos}`; whatsFlutuante.style.display = ""; }
    else whatsFlutuante.style.display = "none";
  }
  // Config carregou: os links de contato voltam a aparecer, agora com os alvos certos.
  mostrarLinksContato();
  setHref("ctMapaLink", `https://www.google.com/maps/search/?api=1&query=${enderecoUrl}`);
  const mapaFrame = document.getElementById("ctMapaFrame");
  if (mapaFrame) mapaFrame.src = `https://www.google.com/maps?q=${enderecoUrl}&output=embed`;

  // Rodapé
  set("ftTagline", `${data.nome_barbearia || "Máfia Barbearia"} — ${data.tagline || ""}`);
  set("ftTelefone", data.telefone || "—");
  set("ftEndereco", data.endereco || "—");
  set("ftInstagram", data.instagram || "—");
  if (data.instagram) setHref("ftInstagram", `https://instagram.com/${data.instagram.replace("@", "")}`);
  set("ftSegSex", `Seg—Sex · ${seg}`);
  set("ftSabado", `Sábado · ${sab}`);
  set("ftDomingo", `Domingo · ${domTexto}`);
  set("ftNome", data.nome_barbearia || "Máfia Barbearia");
  set("ftCidade", data.endereco ? data.endereco.split(",").slice(-1)[0].trim() : "");

  // Só ajusta o título na página inicial — outras páginas (como o
  // perfil do barbeiro) controlam o próprio título.
  if (document.getElementById("servicosGrid")) {
    document.title = `${data.nome_barbearia || "Máfia Barbearia"} — ${data.tagline || "Estilo, atitude e precisão"}`;
  }

  return data;
}

/* ---------- GALERIA DE TRABALHOS ---------- */
async function renderGaleria() {
  const grid = document.getElementById("galeriaGrid");
  if (!grid) return;

  let data, error;
  try {
    ({ data, error } = await supabase
      .from("galeria")
      .select("*")
      .eq("ativo", true)
      .order("ordem", { ascending: true }));
  } catch (e) {
    error = e;
  }

  // Sem fotos reais ainda: mantém as ilustrações padrão que já estão no HTML.
  if (error || !data || !data.length) return;

  grid.innerHTML = data.map((g) => `
    <div class="galeria-tile">
      <img src="${g.foto_url}" alt="${escapeHTML(g.legenda || "Trabalho da Máfia Barbearia")}" loading="lazy">
      ${g.legenda ? `<div class="galeria-label"><span>${escapeHTML(g.legenda)}</span></div>` : ""}
    </div>
  `).join("");
}

/* ---------- SEO LOCAL (dados estruturados para o Google) ---------- */
function renderSEO(config) {
  if (!document.getElementById("servicosGrid")) return; // só na página inicial

  const schema = {
    "@context": "https://schema.org",
    "@type": "HairSalon",
    "name": config?.nome_barbearia || "Máfia Barbearia",
    "image": `${window.location.origin}${window.location.pathname.replace("index.html", "")}favicon.svg`,
    "telephone": config?.telefone || undefined,
    "address": {
      "@type": "PostalAddress",
      "streetAddress": config?.endereco || undefined,
      "addressLocality": "Lagoa da Prata",
      "addressRegion": "MG",
      "addressCountry": "BR"
    },
    "openingHoursSpecification": [
      {
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Monday","Tuesday","Wednesday","Thursday","Friday"],
        "opens": (config?.seg_sex_abre || "13:30").slice(0,5),
        "closes": (config?.seg_sex_fecha || "23:00").slice(0,5)
      },
      {
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Saturday"],
        "opens": (config?.sabado_abre || "08:00").slice(0,5),
        "closes": (config?.sabado_fecha || "20:00").slice(0,5)
      },
      ...(config?.domingo_funciona ? [{
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Sunday"],
        "opens": (config?.domingo_abre || "08:00").slice(0,5),
        "closes": (config?.domingo_fecha || "14:00").slice(0,5)
      }] : [])
    ]
  };

  let tag = document.getElementById("schemaOrgBarbearia");
  if (!tag) {
    tag = document.createElement("script");
    tag.type = "application/ld+json";
    tag.id = "schemaOrgBarbearia";
    document.head.appendChild(tag);
  }
  tag.textContent = JSON.stringify(schema);
}

/* ---------- CARREGAMENTO INICIAL ---------- */
// As 4 consultas partem em paralelo; a falha de uma não trava as outras.
function carregarConteudo() {
  return Promise.allSettled([
    renderServicos(),
    renderEquipe(),
    renderGaleria(),
    renderConfig().then(config => renderSEO(config)),
  ]);
}

carregarConteudo();

export {}; // mantém como módulo isolado
