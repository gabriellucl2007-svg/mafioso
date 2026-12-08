// ===================================================================
// ADMIN.JS — login, agendamentos, serviços, equipe e configurações.
// ===================================================================

import { supabase } from "./supabase-client.js";

/* ---------- Elementos: login / painel ---------- */
const loginScreen = document.getElementById("adminLogin");
const painel = document.getElementById("adminPainel");
const formLogin = document.getElementById("formLogin");
const loginMsg = document.getElementById("loginMsg");
const btnLogout = document.getElementById("btnLogout");

/* ---------- Elementos: abas ---------- */
const abas = document.querySelectorAll(".admin-tab");
const paineisAbas = document.querySelectorAll(".admin-tab-painel");

/* ---------- Elementos: agendamentos ---------- */
const lista = document.getElementById("adminLista");
const filtroStatus = document.getElementById("filtroStatus");
const filtroData = document.getElementById("filtroData");
const filtroBarbeiro = document.getElementById("filtroBarbeiro");
const buscaTexto = document.getElementById("buscaTexto");
const btnAtualizar = document.getElementById("btnAtualizar");
const btnHoje = document.getElementById("btnHoje");

const statHoje = document.getElementById("statHoje");
const statPendentes = document.getElementById("statPendentes");
const statConfirmados = document.getElementById("statConfirmados");
const statMes = document.getElementById("statMes");

/* ---------- Elementos: serviços ---------- */
const listaServicos = document.getElementById("listaServicos");
const btnNovoServico = document.getElementById("btnNovoServico");

/* ---------- Elementos: equipe ---------- */
const listaBarbeiros = document.getElementById("listaBarbeiros");
const btnNovoBarbeiro = document.getElementById("btnNovoBarbeiro");

/* ---------- Elementos: galeria ---------- */
const listaGaleria = document.getElementById("listaGaleria");
const inputNovaFoto = document.getElementById("inputNovaFoto");

/* ---------- Elementos: configurações ---------- */
const formConfig = document.getElementById("formConfig");
const configMsg = document.getElementById("configMsg");

const NOMES_STATUS = { pendente: "Pendente", confirmado: "Confirmado", concluido: "Concluído", cancelado: "Cancelado" };
const DIAS_SEMANA = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];

let agendamentosCache = [];
let barbeirosCache = [];
let servicosCache = [];
let agendamentosPagina = 0;
let agendamentosTemMais = false;
const AGENDAMENTOS_POR_PAGINA = 50;

function normalizarSlug(texto) {
  return (texto || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function validarArquivoImagem(arquivo) {
  if (!arquivo) return "Nenhum arquivo selecionado.";
  const tipos = ["image/jpeg", "image/png", "image/webp"];
  const extensao = (arquivo.name.split(".").pop() || "").toLowerCase();
  if (!tipos.includes(arquivo.type) && !["jpg", "jpeg", "png", "webp"].includes(extensao)) return "Envie uma foto em JPG, PNG ou WebP.";
  if (arquivo.size > 5 * 1024 * 1024) return "A foto deve ter no máximo 5 MB.";
  return null;
}

function sanitizarNomeArquivo(nome) {
  const partes = (nome || "foto").split(".");
  const ext = partes.length > 1 ? partes.pop().toLowerCase() : "";
  const base = partes.join(".").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "") || "foto";
  return ext ? `${base}.${ext}` : base;
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// Data de hoje no fuso LOCAL do navegador (não em UTC — em UTC, depois das
// 21h no Brasil o sistema achava que já era o dia seguinte).
function dataLocalISO(d) {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function hojeISO() {
  return dataLocalISO(new Date());
}

function formatarDataBR(iso) {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

function nomeDia(iso) {
  const hoje = hojeISO();
  if (iso === hoje) return "Hoje";
  const amanha = new Date();
  amanha.setDate(amanha.getDate() + 1);
  if (iso === dataLocalISO(amanha)) return "Amanhã";
  return formatarDataBR(iso);
}

function linkWhats(telefone) {
  const digitos = (telefone || "").replace(/\D/g, "");
  if (!digitos) return null;
  const numero = digitos.length <= 11 ? `55${digitos}` : digitos;
  return `https://wa.me/${numero}`;
}

/* ---------- Helpers puros da agenda / relatórios / CSV ---------- */
// Mensagem pronta de confirmação por WhatsApp (só texto; nada é enviado
// daqui — o link abre o WhatsApp do cliente com a mensagem preenchida).
function montarMensagemWhats(item) {
  const data = item.data ? formatarDataBR(item.data) : "—";
  const hora = item.hora ? String(item.hora).slice(0, 5) : "—";
  return `Olá ${item.nome || ""}, seu horário na Máfia Barbearia está confirmado para ${data} às ${hora} com ${item.barbeiro || "—"} — ${item.servico || "—"}.`;
}

function linkWhatsConfirmacao(item) {
  const base = linkWhats(item.telefone);
  if (!base) return null;
  return `${base}?text=${encodeURIComponent(montarMensagemWhats(item))}`;
}

// Soma um número de dias a uma data ISO (AAAA-MM-DD), em fuso local.
function somarDiasISO(iso, dias) {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return dataLocalISO(new Date(ano, mes - 1, dia + dias));
}

// Agenda do dia: ordena por hora (e por data, para segurança).
function ordenarAgenda(itens) {
  return [...(itens || [])].sort((a, b) => {
    const da = `${a.data || ""} ${a.hora || ""}`;
    const db = `${b.data || ""} ${b.hora || ""}`;
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

// Filtra a agenda de um dia por barbeiro e, se pedido, só os pendentes.
function filtrarAgendaDia(itens, dataISO, barbeiroId, soPendentes) {
  return ordenarAgenda((itens || []).filter(a => {
    if (dataISO && a.data !== dataISO) return false;
    if (barbeiroId && barbeiroId !== "todos" && a.barbeiro_id !== barbeiroId) return false;
    if (soPendentes && (a.status || "pendente") !== "pendente") return false;
    return true;
  }));
}

// Faturamento (só confirmados/concluídos) agrupado por uma chave.
function somarFaturamentoPor(itens, chaveFn) {
  const totais = {};
  (itens || []).forEach(a => {
    if (a.status !== "confirmado" && a.status !== "concluido") return;
    const chave = chaveFn(a);
    if (!chave) return;
    totais[chave] = (totais[chave] || 0) + precoDoAgendamento(a);
  });
  return Object.entries(totais).sort((x, y) => y[1] - x[1]);
}

// Quantidade de agendamentos por status, no mês.
function contarPorStatus(itens) {
  const contagem = {};
  (itens || []).forEach(a => {
    const status = a.status || "pendente";
    contagem[status] = (contagem[status] || 0) + 1;
  });
  return Object.entries(contagem).sort((x, y) => y[1] - x[1]);
}

function escaparCSV(valor) {
  const texto = String(valor ?? "");
  return /[",;\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

// CSV dos agendamentos do mês (gerado no navegador; nada sai daqui).
function gerarCSVAgendamentos(itens) {
  const linhas = [["data", "hora", "cliente", "telefone", "email", "barbeiro", "servico", "status", "preco_rs"]];
  ordenarAgenda(itens).forEach(a => {
    linhas.push([
      a.data || "", (a.hora || "").slice(0, 5), a.nome || "", a.telefone || "",
      a.email || "", a.barbeiro || "", a.servico || "", a.status || "pendente",
      (precoDoAgendamento(a) || 0).toFixed(2).replace(".", ",")
    ]);
  });
  return linhas.map(l => l.map(escaparCSV).join(";")).join("\r\n") + "\r\n";
}

function escapeHTML(str) {
  return String(str ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

/* ===================================================================
   LOGIN / LOGOUT
   =================================================================== */

function mostrarPainel() {
  loginScreen.style.display = "none";
  painel.style.display = "block";
  filtroData.value = "";
  carregarTudo();
}

function mostrarLogin() {
  painel.style.display = "none";
  loginScreen.style.display = "flex";
}

async function verificarSessao() {
  const { data } = await supabase.auth.getSession();
  if (data.session) mostrarPainel();
  else mostrarLogin();
}

formLogin.addEventListener("submit", async (e) => {
  e.preventDefault();
  const usuario = document.getElementById("adminEmail").value.trim().toLowerCase();
  const senha = document.getElementById("adminSenha").value;
  const email = usuario.includes("@") ? usuario : `${usuario}@mafiabarbearia.local`;

  loginMsg.textContent = "Entrando...";
  loginMsg.classList.remove("success");

  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });

  if (error) {
    loginMsg.textContent = "Usuário ou senha incorretos.";
  } else {
    loginMsg.textContent = "";
    formLogin.reset();
    mostrarPainel();
  }
});

btnLogout.addEventListener("click", async () => {
  await supabase.auth.signOut();
  mostrarLogin();
});

async function carregarTudo() {
  await Promise.all([carregarServicos(), carregarBarbeiros(), carregarGaleria()]);
  await carregarAgendamentos();
  await carregarConfig();
  await renderRelatorios();
}

/* ===================================================================
   ABAS
   =================================================================== */

abas.forEach(btn => {
  btn.addEventListener("click", () => {
    abas.forEach(b => b.classList.remove("admin-tab--ativo"));
    btn.classList.add("admin-tab--ativo");
    const alvo = btn.dataset.tab;
    paineisAbas.forEach(p => p.classList.toggle("admin-tab-painel--ativo", p.dataset.tabPainel === alvo));
    if (alvo === "relatorios") renderRelatorios();
  });
});

/* ===================================================================
   AGENDAMENTOS
   =================================================================== */

// Estatísticas por contagem no banco (head:true), não pela página carregada:
// com paginação, o cache só tem 50 agendamentos e os totais ficariam errados.
async function carregarResumo() {
  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);
  const [ano, mes] = mesAtual.split("-").map(Number);
  const inicioMes = `${mesAtual}-01`;
  const fimMes = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  try {
    const [rHoje, rPend, rConf, rMes] = await Promise.all([
      supabase.from("agendamentos").select("id", { count: "exact", head: true }).eq("data", hoje),
      supabase.from("agendamentos").select("id", { count: "exact", head: true }).eq("status", "pendente"),
      supabase.from("agendamentos").select("id", { count: "exact", head: true }).eq("data", hoje).eq("status", "confirmado"),
      supabase.from("agendamentos").select("id", { count: "exact", head: true }).gte("data", inicioMes).lt("data", fimMes),
    ]);
    if (rHoje.count != null) statHoje.textContent = rHoje.count;
    if (rPend.count != null) statPendentes.textContent = rPend.count;
    if (rConf.count != null) statConfirmados.textContent = rConf.count;
    if (rMes.count != null) statMes.textContent = rMes.count;
  } catch (e) {
    console.error(e);
  }
}

function itemHTML(item) {
  const status = item.status || "pendente";

  return `
    <div class="admin-item" data-id="${item.id}">
      <div class="admin-item-main">
        <strong>${escapeHTML(item.nome)}</strong>
        <span>${item.hora ? item.hora.slice(0,5) : "—"} · ${escapeHTML(item.servico)}${item.barbeiro ? " · " + escapeHTML(item.barbeiro) : ""}</span>
        <span class="status-pill status-pill--${status}">${NOMES_STATUS[status] || status}</span>
      </div>
      <div class="admin-item-contato">
        <span>${escapeHTML(item.telefone) || "—"}</span>
        <span>${escapeHTML(item.email) || "—"}</span>
        ${linkWhatsConfirmacao(item) ? `<a class="whats-link" href="${linkWhatsConfirmacao(item)}" target="_blank" rel="noopener">WhatsApp →</a>` : ""}
      </div>
      <div class="admin-item-actions">
        <div class="admin-actions-row">
          <button class="action-btn action-btn--confirmar ${status === "confirmado" ? "action-btn--ativo" : ""}" data-acao="confirmado" data-id="${item.id}">Confirmar</button>
          <button class="action-btn action-btn--concluir ${status === "concluido" ? "action-btn--ativo" : ""}" data-acao="concluido" data-id="${item.id}">Concluir</button>
          <button class="action-btn action-btn--cancelar ${status === "cancelado" ? "action-btn--ativo" : ""}" data-acao="cancelado" data-id="${item.id}">Cancelar</button>
          <button class="admin-del-btn" data-id="${item.id}" title="Excluir">✕</button>
        </div>
      </div>
    </div>`;
}

function renderLista(agendamentos) {
  if (!agendamentos.length) {
    lista.innerHTML = `<p class="plano-vazio">Nenhum agendamento encontrado com esses filtros.</p>`;
    return;
  }

  const grupos = {};
  agendamentos.forEach(item => {
    if (!grupos[item.data]) grupos[item.data] = [];
    grupos[item.data].push(item);
  });

  lista.innerHTML = Object.keys(grupos).sort().map(data => `
    <div class="dia-grupo">
      <div class="dia-grupo-titulo"><span>${nomeDia(data)}</span> — ${formatarDataBR(data)}</div>
      ${grupos[data].map(itemHTML).join("")}
    </div>
  `).join("");

  ligarAcoesLista(lista);

  const btnMais = document.getElementById("btnCarregarMais");
  if (btnMais) btnMais.style.display = agendamentosTemMais ? "" : "none";
}

// Liga Confirmar/Concluir/Cancelar e Excluir (com confirmação) aos itens
// de qualquer lista de agendamentos — lista geral ou agenda do dia.
function ligarAcoesLista(container) {
  container.querySelectorAll(".action-btn[data-acao]").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (btn.dataset.acao === "cancelado" && !confirm("Cancelar este agendamento?")) return;
      const botoes = btn.closest(".admin-item-actions").querySelectorAll("button");
      botoes.forEach(b => { b.disabled = true; });
      try {
        const { error } = await supabase.from("agendamentos").update({ status: btn.dataset.acao }).eq("id", btn.dataset.id);
        if (error) { console.error(error); alert("Não foi possível atualizar o status."); }
        else { await carregarAgendamentos(); await carregarAgendaDia(); await carregarProximo(); }
      } finally {
        botoes.forEach(b => { b.disabled = false; });
      }
    });
  });

  container.querySelectorAll(".admin-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm("Excluir este agendamento? Essa ação não pode ser desfeita.")) return;
      const { error } = await supabase.from("agendamentos").delete().eq("id", btn.dataset.id);
      if (error) { console.error(error); alert("Não foi possível excluir."); }
      else { await carregarAgendamentos(); await carregarAgendaDia(); await carregarProximo(); }
    });
  });
}

function aplicarFiltrosLocais(agendamentos) {
  let resultado = agendamentos;

  const status = filtroStatus.value;
  if (status && status !== "todos") resultado = resultado.filter(a => (a.status || "pendente") === status);

  const barbeiroId = filtroBarbeiro.value;
  if (barbeiroId && barbeiroId !== "todos") resultado = resultado.filter(a => a.barbeiro_id === barbeiroId);

  const data = filtroData.value;
  if (data) resultado = resultado.filter(a => a.data === data);

  const termo = buscaTexto.value.trim().toLowerCase();
  if (termo) {
    resultado = resultado.filter(a =>
      (a.nome || "").toLowerCase().includes(termo) ||
      (a.telefone || "").toLowerCase().includes(termo) ||
      (a.email || "").toLowerCase().includes(termo)
    );
  }

  return resultado;
}

async function carregarAgendamentos(reset = true) {
  if (reset) {
    agendamentosPagina = 0;
    agendamentosCache = [];
    agendamentosTemMais = false;
    lista.innerHTML = `<p class="plano-vazio">Carregando agendamentos...</p>`;
  }
  const inicio = agendamentosPagina * AGENDAMENTOS_POR_PAGINA;
  const fim = inicio + AGENDAMENTOS_POR_PAGINA - 1;

  // Filtros de data/status/barbeiro vão para o banco; só o texto continua
  // sendo refinado no navegador, sobre as páginas já carregadas.
  let consulta = supabase.from("agendamentos").select("*", { count: "exact" });
  const statusFiltro = filtroStatus.value;
  if (statusFiltro && statusFiltro !== "todos") consulta = consulta.eq("status", statusFiltro);
  const barbeiroFiltro = filtroBarbeiro.value;
  if (barbeiroFiltro && barbeiroFiltro !== "todos") consulta = consulta.eq("barbeiro_id", barbeiroFiltro);
  const dataFiltro = filtroData.value;
  if (dataFiltro) consulta = consulta.eq("data", dataFiltro);
  const termoBusca = buscaTexto.value.trim().toLowerCase().replace(/[%_,\\]/g, "").replace(/,/g, " ");
  if (termoBusca) consulta = consulta.or(`nome.ilike.%${termoBusca}%,telefone.ilike.%${termoBusca}%,email.ilike.%${termoBusca}%`);

  const { data: agendamentos, error, count } = await consulta
    .order("data", { ascending: true })
    .order("hora", { ascending: true })
    .range(inicio, fim);

  if (error) {
    console.error(error);
    if (reset) {
      lista.innerHTML = `<div class="plano-vazio"><p>Não foi possível carregar os agendamentos.</p><button type="button" class="btn btn-outline btn-tentar-agendamentos">Tente novamente</button></div>`;
      lista.querySelector(".btn-tentar-agendamentos").addEventListener("click", () => carregarAgendamentos());
    }
    return;
  }

  const pagina = agendamentos || [];
  agendamentosCache = reset ? pagina : agendamentosCache.concat(pagina);
  agendamentosTemMais = count != null ? (inicio + pagina.length) < count : pagina.length === AGENDAMENTOS_POR_PAGINA;
  renderLista(aplicarFiltrosLocais(agendamentosCache));
  atualizarFiltrosAtivos();
  await carregarResumo();
  await renderRelatorios();
  await carregarAgendaDia();
  await carregarProximo();
}

/* ---------- Filtros ativos (estado visível) ---------- */
const filtrosAtivosEl = document.getElementById("filtrosAtivos");

function atualizarFiltrosAtivos() {
  if (!filtrosAtivosEl) return;
  const ativos = [];
  if (buscaTexto.value.trim()) ativos.push({ rotulo: `Busca: "${buscaTexto.value.trim()}"` });
  if (filtroBarbeiro.value && filtroBarbeiro.value !== "todos") {
    const nome = barbeirosCache.find(b => b.id === filtroBarbeiro.value);
    ativos.push({ rotulo: `Barbeiro: ${nome ? nome.nome : filtroBarbeiro.value}` });
  }
  if (filtroStatus.value && filtroStatus.value !== "todos") ativos.push({ rotulo: `Status: ${NOMES_STATUS[filtroStatus.value] || filtroStatus.value}` });
  if (filtroData.value) ativos.push({ rotulo: `Data: ${formatarDataBR(filtroData.value)}` });
  if (!ativos.length) { filtrosAtivosEl.innerHTML = ""; return; }
  filtrosAtivosEl.innerHTML = `<span class="filtros-ativos-rotulo">Filtros ativos:</span>` +
    ativos.map(a => `<span class="filtro-chip">${escapeHTML(a.rotulo)}</span>`).join("") +
    `<button type="button" class="btn-xs" id="btnLimparFiltros">Limpar filtros</button>`;
  filtrosAtivosEl.querySelector("#btnLimparFiltros").addEventListener("click", () => {
    buscaTexto.value = "";
    filtroBarbeiro.value = "todos";
    filtroStatus.value = "todos";
    filtroData.value = "";
    carregarAgendamentos();
  });
}

/* ---------- Agenda do dia ---------- */
let agendaDiaISO = hojeISO();
let agendaCacheDia = [];
const agendaDiaLista = document.getElementById("agendaDiaLista");
const agendaDiaDataEl = document.getElementById("agendaDiaData");
const agendaDiaContagem = document.getElementById("agendaDiaContagem");
const agendaBarbeiroEl = document.getElementById("agendaBarbeiro");
const agendaSoPendentesEl = document.getElementById("agendaSoPendentes");

function renderAgendaDia() {
  if (!agendaDiaLista) return;
  agendaDiaDataEl.textContent = `${nomeDia(agendaDiaISO)} — ${formatarDataBR(agendaDiaISO)}`;
  const filtrados = filtrarAgendaDia(agendaCacheDia, agendaDiaISO, agendaBarbeiroEl.value, agendaSoPendentesEl.checked);
  agendaDiaContagem.textContent = filtrados.length === 1 ? "1 agendamento" : `${filtrados.length} agendamentos`;
  if (!filtrados.length) {
    agendaDiaLista.innerHTML = `<p class="plano-vazio">Nenhum agendamento neste dia com esses filtros.</p>`;
    return;
  }
  agendaDiaLista.innerHTML = filtrados.map(itemHTML).join("");
  ligarAcoesLista(agendaDiaLista);
}

async function carregarAgendaDia() {
  if (!agendaDiaLista) return;
  agendaDiaLista.innerHTML = `<p class="plano-vazio">Carregando agenda do dia...</p>`;
  try {
    const { data, error } = await supabase.from("agendamentos")
      .select("*").eq("data", agendaDiaISO).order("hora", { ascending: true });
    if (error) throw error;
    agendaCacheDia = data || [];
    renderAgendaDia();
  } catch (e) {
    console.error(e);
    agendaDiaLista.innerHTML = `<div class="plano-vazio"><p>Não foi possível carregar a agenda do dia.</p><button type="button" class="btn btn-outline btn-tentar-agenda">Tente novamente</button></div>`;
    agendaDiaLista.querySelector(".btn-tentar-agenda").addEventListener("click", () => carregarAgendaDia());
  }
}

document.getElementById("agendaDiaAnterior").addEventListener("click", () => {
  agendaDiaISO = somarDiasISO(agendaDiaISO, -1);
  carregarAgendaDia();
});
document.getElementById("agendaDiaProximo").addEventListener("click", () => {
  agendaDiaISO = somarDiasISO(agendaDiaISO, 1);
  carregarAgendaDia();
});
document.getElementById("agendaDiaHoje").addEventListener("click", () => {
  agendaDiaISO = hojeISO();
  carregarAgendaDia();
});
agendaBarbeiroEl.addEventListener("change", () => renderAgendaDia());
agendaSoPendentesEl.addEventListener("change", () => renderAgendaDia());

/* ---------- Próximo agendamento do dia ---------- */
const adminProximoTexto = document.getElementById("adminProximoTexto");

async function carregarProximo() {
  if (!adminProximoTexto) return;
  adminProximoTexto.textContent = "Carregando...";
  try {
    const agora = new Date();
    const horaAgora = `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`;
    const hoje = hojeISO();
    let { data, error } = await supabase.from("agendamentos")
      .select("id,data,hora,nome,servico,barbeiro,status")
      .eq("data", hoje).in("status", ["pendente", "confirmado"])
      .gte("hora", horaAgora).order("hora", { ascending: true }).limit(1);
    if (error) throw error;
    if (!data || !data.length) {
      const prox = await supabase.from("agendamentos")
        .select("id,data,hora,nome,servico,barbeiro,status")
        .gte("data", hoje).neq("status", "cancelado")
        .order("data", { ascending: true }).order("hora", { ascending: true }).limit(1);
      if (prox.error) throw prox.error;
      data = prox.data || [];
    }
    if (!data || !data.length) {
      adminProximoTexto.textContent = "Nenhum agendamento restante.";
      return;
    }
    const p = data[0];
    const quando = p.data === hoje ? `Hoje às ${String(p.hora).slice(0, 5)}` : `${nomeDia(p.data)} às ${String(p.hora).slice(0, 5)}`;
    adminProximoTexto.textContent = `${quando} — ${p.nome} (${p.servico}, ${p.barbeiro || "sem barbeiro"}) — ${NOMES_STATUS[p.status] || p.status}`;
  } catch (e) {
    console.error(e);
    adminProximoTexto.textContent = "Não foi possível carregar o próximo agendamento.";
  }
}

const btnCarregarMais = document.getElementById("btnCarregarMais");
if (btnCarregarMais) {
  btnCarregarMais.addEventListener("click", async () => {
    if (btnCarregarMais.disabled) return;
    btnCarregarMais.disabled = true;
    btnCarregarMais.textContent = "Carregando...";
    agendamentosPagina += 1;
    await carregarAgendamentos(false);
    btnCarregarMais.disabled = false;
    btnCarregarMais.textContent = "Carregar mais";
  });
}

filtroStatus.addEventListener("change", () => carregarAgendamentos());
filtroBarbeiro.addEventListener("change", () => carregarAgendamentos());
filtroData.addEventListener("change", () => carregarAgendamentos());
buscaTexto.addEventListener("input", debounce(() => carregarAgendamentos(), 300));
btnAtualizar.addEventListener("click", () => carregarAgendamentos());
btnHoje.addEventListener("click", () => {
  filtroData.value = hojeISO();
  carregarAgendamentos();
});

/* ===================================================================
   RELATÓRIOS
   =================================================================== */

function formatarReais(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Descobre o preço de um agendamento: primeiro pelo serviço ligado (servico_id),
// e se ele tiver sido apagado, tenta pelo nome. Se não achar, conta como 0.
function precoDoAgendamento(a) {
  const porId = servicosCache.find(s => s.id === a.servico_id);
  if (porId) return Number(porId.preco) || 0;
  const porNome = servicosCache.find(s => s.nome === a.servico);
  return porNome ? Number(porNome.preco) || 0 : 0;
}

function contarPor(lista, chaveFn) {
  const contagem = {};
  lista.forEach(item => {
    const chave = chaveFn(item);
    if (!chave) return;
    contagem[chave] = (contagem[chave] || 0) + 1;
  });
  return Object.entries(contagem).sort((a, b) => b[1] - a[1]);
}

function renderRanking(elementoId, pares, limite = 5) {
  const el = document.getElementById(elementoId);
  if (!el) return;

  if (!pares.length) {
    el.innerHTML = `<p class="plano-vazio" style="padding:24px;">Sem dados ainda neste mês.</p>`;
    return;
  }

  const topo = pares.slice(0, limite);
  const maior = topo[0][1];

  el.innerHTML = topo.map(([nome, qtd]) => `
    <div class="rel-linha">
      <div class="rel-linha-topo">
        <span>${escapeHTML(nome)}</span>
        <strong>${qtd}</strong>
      </div>
      <div class="rel-barra"><div class="rel-barra-preenchida" style="width:${Math.round((qtd / maior) * 100)}%"></div></div>
    </div>
  `).join("");
}

let relatorioDoMes = [];
const relMesEl = document.getElementById("relMes");
if (relMesEl) {
  relMesEl.value = hojeISO().slice(0, 7);
  relMesEl.addEventListener("change", () => renderRelatorios());
}

function renderListaValores(elementoId, pares, formatarValor) {
  const el = document.getElementById(elementoId);
  if (!el) return;
  if (!pares.length) {
    el.innerHTML = `<p class="plano-vazio" style="padding:24px;">Sem dados ainda neste mês.</p>`;
    return;
  }
  const maior = Math.max(...pares.map(p => p[1]), 1);
  el.innerHTML = pares.map(([nome, valor]) => `
    <div class="rel-linha">
      <div class="rel-linha-topo">
        <span>${escapeHTML(nome)}</span>
        <strong>${formatarValor(valor)}</strong>
      </div>
      <div class="rel-barra"><div class="rel-barra-preenchida" style="width:${Math.round((valor / maior) * 100)}%"></div></div>
    </div>
  `).join("");
}

async function renderRelatorios() {
  if (!document.getElementById("relFaturamento")) return;

  const mostrarIndisponivel = () => {
    document.getElementById("relFaturamento").textContent = "não foi possível carregar";
    document.getElementById("relTotalMes").textContent = "–";
    document.getElementById("relTicketMedio").textContent = "–";
    document.getElementById("relCancelamento").textContent = "–";
    ["relServicos", "relBarbeiros", "relHorarios", "relFatBarbeiros", "relFatServicos", "relStatusMes"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = `<p class="plano-vazio" style="padding:24px;">Não foi possível carregar os relatórios.</p>`;
    });
  };

  // Sem a lista de serviços não dá para precificar: mostrar indisponível
  // em vez de um faturamento de R$ 0 errado e silencioso.
  if (!servicosCache.length) { mostrarIndisponivel(); return; }

  const mesAtual = (relMesEl && relMesEl.value) ? relMesEl.value : hojeISO().slice(0, 7);
  const [anoRel, mesRel] = mesAtual.split("-").map(Number);
  const inicioMes = `${mesAtual}-01`;
  const fimMes = mesRel === 12 ? `${anoRel + 1}-01-01` : `${anoRel}-${String(mesRel + 1).padStart(2, "0")}-01`;
  // Busca o mes em paginas de 1000 (limite padrao do Supabase por
  // consulta): sem isso, um mes com mais de 1000 agendamentos teria
  // o relatorio truncado em silencio. Soma todas as paginas.
  let doMes = [];
  try {
    const TAM_PAGINA = 1000;
    let inicio = 0;
    for (;;) {
      const { data, error } = await supabase.from("agendamentos")
        .select("id,data,status,servico,servico_id,barbeiro,barbeiro_id,hora,nome,telefone,email")
        .gte("data", inicioMes).lt("data", fimMes)
        .range(inicio, inicio + TAM_PAGINA - 1);
      if (error) throw error;
      doMes = doMes.concat(data || []);
      if (!data || data.length < TAM_PAGINA) break;
      inicio += TAM_PAGINA;
    }
  } catch (e) {
    console.error(e);
    mostrarIndisponivel();
    return;
  }
  relatorioDoMes = doMes;

  const cancelados = doMes.filter(a => a.status === "cancelado");
  const naoCancelados = doMes.filter(a => a.status !== "cancelado");
  const faturaveis = doMes.filter(a => a.status === "confirmado" || a.status === "concluido");

  const faturamento = faturaveis.reduce((soma, a) => soma + precoDoAgendamento(a), 0);
  const ticketMedio = faturaveis.length ? faturamento / faturaveis.length : 0;
  const taxaCancel = doMes.length ? Math.round((cancelados.length / doMes.length) * 100) : 0;

  document.getElementById("relFaturamento").textContent = formatarReais(faturamento);
  document.getElementById("relTotalMes").textContent = naoCancelados.length;
  document.getElementById("relTicketMedio").textContent = formatarReais(ticketMedio);
  document.getElementById("relCancelamento").textContent = `${taxaCancel}%`;

  renderRanking("relServicos", contarPor(naoCancelados, a => a.servico));
  renderRanking("relBarbeiros", contarPor(naoCancelados, a => a.barbeiro));
  renderRanking("relHorarios", contarPor(naoCancelados, a => a.hora ? `${a.hora.slice(0, 2)}h` : null));

  // Faturamento por barbeiro e por serviço (só confirmados/concluídos).
  renderListaValores("relFatBarbeiros", somarFaturamentoPor(doMes, a => a.barbeiro), formatarReais);
  renderListaValores("relFatServicos", somarFaturamentoPor(doMes, a => a.servico), formatarReais);
  // Quantidade por status, no mês.
  renderListaValores("relStatusMes",
    contarPorStatus(doMes).map(([status, qtd]) => [NOMES_STATUS[status] || status, qtd]),
    qtd => String(qtd));
}

// Exporta os agendamentos do mês em CSV (arquivo gerado no navegador).
const btnExportarCSV = document.getElementById("btnExportarCSV");
const relExportMsg = document.getElementById("relExportMsg");
if (btnExportarCSV) {
  btnExportarCSV.addEventListener("click", () => {
    const mes = (relMesEl && relMesEl.value) ? relMesEl.value : hojeISO().slice(0, 7);
    if (!servicosCache.length) {
      if (relExportMsg) relExportMsg.textContent = "Não foi possível carregar os preços para exportar. Tente novamente.";
      return;
    }
    const csv = gerarCSVAgendamentos(relatorioDoMes);
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agendamentos-${mes}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    if (relExportMsg) relExportMsg.textContent = `CSV do mês ${mes} exportado com ${relatorioDoMes.length} agendamento(s).`;
  });
}

/* ===================================================================
   SERVIÇOS
   =================================================================== */

function servicoCardHTML(s) {
  return `
    <div class="crud-card" data-id="${s.id}">
      <div class="crud-card-topo">
        <span class="crud-card-nome">
          ${escapeHTML(s.nome)}
          <span class="crud-badge ${s.ativo ? "crud-badge--ativo" : "crud-badge--inativo"}">${s.ativo ? "Ativo" : "Inativo"}</span>
        </span>
        <div class="crud-card-acoes">
          <button class="btn-xs btn-editar">Editar</button>
          <button class="btn-xs btn-xs--perigo btn-excluir">Excluir</button>
        </div>
      </div>

      <form class="crud-form" style="display:none;">
        <div class="form-group">
          <label>Nome</label>
          <input type="text" class="f-nome" value="${escapeHTML(s.nome)}" required>
        </div>
        <div class="form-group">
          <label>Preço (R$)</label>
          <input type="number" step="0.01" min="0" class="f-preco" value="${s.preco}" required>
        </div>
        <div class="form-group">
          <label>Duração (minutos)</label>
          <input type="number" step="5" min="5" class="f-duracao" value="${s.duracao_minutos}" required>
        </div>
        <div class="form-group form-group--check">
          <label><input type="checkbox" class="f-ativo" ${s.ativo ? "checked" : ""}> Serviço ativo</label>
        </div>
        <div class="form-group crud-form-full">
          <label>Descrição (aparece no site)</label>
          <textarea class="f-descricao">${escapeHTML(s.descricao || "")}</textarea>
        </div>
        <div class="crud-form-full" style="display:flex;gap:10px;align-items:center;">
          <button type="submit" class="btn-submit" style="max-width:160px;">Salvar</button>
          <span class="admin-msg f-msg"></span>
        </div>
      </form>
    </div>`;
}

async function carregarServicos() {
  listaServicos.innerHTML = `<p class="plano-vazio">Carregando serviços...</p>`;
  const { data, error } = await supabase.from("servicos").select("*").order("ordem", { ascending: true });
  if (error) { console.error(error); listaServicos.innerHTML = `<p class="plano-vazio">Erro ao carregar serviços.</p>`; return; }

  servicosCache = data || [];

  if (!servicosCache.length) {
    listaServicos.innerHTML = `<p class="plano-vazio">Nenhum serviço cadastrado ainda.</p>`;
    return;
  }

  listaServicos.innerHTML = servicosCache.map(servicoCardHTML).join("");
  ligarEventosServicos();
}

function ligarEventosServicos() {
  listaServicos.querySelectorAll(".crud-card").forEach(card => {
    const id = card.dataset.id;
    const form = card.querySelector(".crud-form");

    card.querySelector(".btn-editar").addEventListener("click", () => {
      form.style.display = form.style.display === "none" ? "grid" : "none";
    });

    card.querySelector(".btn-excluir").addEventListener("click", async () => {
      if (!confirm("Excluir este serviço? Agendamentos antigos não são afetados.")) return;
      const { error } = await supabase.from("servicos").delete().eq("id", id);
      if (error) { console.error(error); alert("Não foi possível excluir. Pode haver agendamentos usando esse serviço."); }
      else carregarServicos();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = form.querySelector(".f-msg");
      msg.textContent = "Salvando...";

      const { error } = await supabase.from("servicos").update({
        nome: form.querySelector(".f-nome").value.trim(),
        preco: parseFloat(form.querySelector(".f-preco").value),
        duracao_minutos: parseInt(form.querySelector(".f-duracao").value, 10),
        ativo: form.querySelector(".f-ativo").checked,
        descricao: form.querySelector(".f-descricao").value.trim()
      }).eq("id", id);

      if (error) { console.error(error); msg.textContent = "Erro ao salvar."; return; }
      msg.textContent = "Salvo!";
      setTimeout(() => carregarServicos(), 500);
    });
  });
}

btnNovoServico.addEventListener("click", async () => {
  const { data, error } = await supabase.from("servicos").insert([{
    nome: "Novo serviço", preco: 0, duracao_minutos: 40, ativo: false, ordem: servicosCache.length + 1
  }]).select().single();
  if (error) { console.error(error); alert("Não foi possível criar o serviço."); return; }
  await carregarServicos();
  if (data && data.id) {
    const cardNovo = listaServicos.querySelector(`.crud-card[data-id="${data.id}"]`);
    if (cardNovo) {
      const formNovo = cardNovo.querySelector(".crud-form");
      if (formNovo) {
        formNovo.style.display = "grid";
        formNovo.querySelector(".f-nome")?.focus();
        cardNovo.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }
});

/* ===================================================================
   EQUIPE (barbeiros + horários + folgas)
   =================================================================== */

function barbeiroCardHTML(b) {
  const tags = (b.tags || []).join(", ");
  return `
    <div class="crud-card" data-id="${b.id}">
      <div class="crud-card-topo">
        <span class="crud-card-nome">
          <img class="crud-foto-preview" src="${b.foto_url || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23201a15'/%3E%3C/svg%3E"}" alt="">
          ${escapeHTML(b.nome)}
          <span class="crud-badge ${b.ativo ? "crud-badge--ativo" : "crud-badge--inativo"}">${b.ativo ? "Ativo" : "Inativo"}</span>
        </span>
        <div class="crud-card-acoes">
          <button class="btn-xs btn-editar">Editar</button>
          <button class="btn-xs btn-xs--perigo btn-excluir">Excluir</button>
        </div>
      </div>

      <form class="crud-form" style="display:none;">
        <div class="form-group"><label>Nome</label><input type="text" class="f-nome" value="${escapeHTML(b.nome)}" required></div>
        <div class="form-group"><label>Identificador na URL (slug)</label><input type="text" class="f-slug" value="${escapeHTML(b.slug)}" required></div>
        <div class="form-group"><label>Especialidade / cargo</label><input type="text" class="f-especialidade" value="${escapeHTML(b.especialidade || "")}"></div>
        <div class="form-group"><label>WhatsApp (só números, com DDD e país)</label><input type="text" class="f-whatsapp" value="${escapeHTML(b.whatsapp || "")}" placeholder="5537999999999"></div>
        <div class="form-group crud-form-full"><label>Frase de efeito</label><input type="text" class="f-frase" value="${escapeHTML(b.frase || "")}"></div>
        <div class="form-group crud-form-full"><label>Biografia (texto do perfil)</label><textarea class="f-bio">${escapeHTML(b.bio || "")}</textarea></div>
        <div class="form-group crud-form-full"><label>Especialidades (separadas por vírgula)</label><input type="text" class="f-tags" value="${escapeHTML(tags)}" placeholder="Degradê, Barba, Pigmentação"></div>
        <div class="form-group crud-form-full">
          <label>Foto</label>
          <input type="file" class="f-foto" accept="image/*">
        </div>
        <div class="form-group form-group--check"><label><input type="checkbox" class="f-ativo" ${b.ativo ? "checked" : ""}> Barbeiro ativo (aparece no site)</label></div>
        <div class="crud-form-full" style="display:flex;gap:10px;align-items:center;">
          <button type="submit" class="btn-submit" style="max-width:160px;">Salvar</button>
          <span class="admin-msg f-msg"></span>
        </div>

        <div class="crud-form-full crud-subsecao">
          <h4>Horário semanal de trabalho</h4>
          <div class="horarios-semana-wrap"></div>
        </div>

        <div class="crud-form-full crud-subsecao">
          <h4>Folgas e férias</h4>
          <div class="indisp-lista"></div>
          <div class="indisp-form">
            <input type="date" class="ind-inicio">
            <input type="date" class="ind-fim">
            <input type="text" class="ind-motivo" placeholder="Motivo (opcional)">
            <button type="button" class="btn-xs ind-add">+ Adicionar</button>
          </div>
        </div>
      </form>
    </div>`;
}

async function carregarBarbeiros() {
  listaBarbeiros.innerHTML = `<p class="plano-vazio">Carregando equipe...</p>`;
  const { data, error } = await supabase.from("barbeiros").select("*").order("ordem", { ascending: true });
  if (error) { console.error(error); listaBarbeiros.innerHTML = `<p class="plano-vazio">Erro ao carregar equipe.</p>`; return; }

  barbeirosCache = data || [];

  // Popula os filtros de barbeiro (lista geral e agenda do dia)
  const opcoesBarbeiro = `<option value="todos">Todos os barbeiros</option>` +
    barbeirosCache.map(b => `<option value="${b.id}">${escapeHTML(b.nome)}</option>`).join("");
  filtroBarbeiro.innerHTML = opcoesBarbeiro;
  if (agendaBarbeiroEl) agendaBarbeiroEl.innerHTML = opcoesBarbeiro;

  if (!barbeirosCache.length) {
    listaBarbeiros.innerHTML = `<p class="plano-vazio">Nenhum barbeiro cadastrado ainda.</p>`;
    return;
  }

  listaBarbeiros.innerHTML = barbeirosCache.map(barbeiroCardHTML).join("");
  ligarEventosBarbeiros();
}

function ligarEventosBarbeiros() {
  listaBarbeiros.querySelectorAll(".crud-card").forEach(card => {
    const id = card.dataset.id;
    const form = card.querySelector(".crud-form");
    let carregouSub = false;

    card.querySelector(".btn-editar").addEventListener("click", async () => {
      const abrindo = form.style.display === "none";
      form.style.display = abrindo ? "grid" : "none";
      if (abrindo && !carregouSub) {
        carregouSub = true;
        await carregarHorariosBarbeiro(id, form);
        await carregarIndisponibilidades(id, form);
      }
    });

    card.querySelector(".btn-excluir").addEventListener("click", async () => {
      if (!confirm("Excluir este barbeiro? Agendamentos antigos não são afetados.")) return;
      const { error } = await supabase.from("barbeiros").delete().eq("id", id);
      if (error) { console.error(error); alert("Não foi possível excluir."); }
      else carregarBarbeiros();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = form.querySelector(".f-msg");
      msg.textContent = "Salvando...";

      let foto_url;
      const arquivo = form.querySelector(".f-foto").files[0];
      if (arquivo) {
        const erroFoto = validarArquivoImagem(arquivo);
        if (erroFoto) { msg.textContent = erroFoto; return; }
        const caminho = `${id}-${Date.now()}-${sanitizarNomeArquivo(arquivo.name)}`;
        const { error: erroUpload } = await supabase.storage.from("barbeiros").upload(caminho, arquivo, { upsert: true });
        if (erroUpload) {
          console.error(erroUpload);
          msg.textContent = "Erro ao enviar foto.";
          return;
        }
        const { data: pub } = supabase.storage.from("barbeiros").getPublicUrl(caminho);
        foto_url = pub.publicUrl;
      }

      const tags = form.querySelector(".f-tags").value.split(",").map(t => t.trim()).filter(Boolean);

      const slugNovo = normalizarSlug(form.querySelector(".f-slug").value);
      if (!slugNovo) { msg.textContent = "Informe um identificador válido para a URL."; return; }
      const { data: slugExistente } = await supabase.from("barbeiros").select("id").eq("slug", slugNovo).neq("id", id).limit(1);
      if (slugExistente && slugExistente.length) { msg.textContent = "Já existe um barbeiro com esse identificador."; return; }

      const payload = {
        nome: form.querySelector(".f-nome").value.trim(),
        slug: slugNovo,
        especialidade: form.querySelector(".f-especialidade").value.trim(),
        whatsapp: form.querySelector(".f-whatsapp").value.trim(),
        frase: form.querySelector(".f-frase").value.trim(),
        bio: form.querySelector(".f-bio").value.trim(),
        tags,
        ativo: form.querySelector(".f-ativo").checked
      };
      if (foto_url) payload.foto_url = foto_url;

      const { error } = await supabase.from("barbeiros").update(payload).eq("id", id);
      if (error) { console.error(error); msg.textContent = "Erro ao salvar."; return; }
      msg.textContent = "Salvo!";
      setTimeout(() => carregarBarbeiros(), 500);
    });
  });
}

btnNovoBarbeiro.addEventListener("click", async () => {
  const nome = prompt("Nome do novo barbeiro:");
  if (nome == null) return;
  const nomeLimpo = nome.trim();
  if (nomeLimpo.length < 2) { alert("Informe o nome do barbeiro."); return; }
  const slug = normalizarSlug(nomeLimpo);
  if (!slug) { alert("Não foi possível criar um identificador a partir desse nome."); return; }
  const { data: slugExistente } = await supabase.from("barbeiros").select("id").eq("slug", slug).limit(1);
  if (slugExistente && slugExistente.length) { alert("Já existe um barbeiro com esse identificador."); return; }

  const { data, error } = await supabase.from("barbeiros").insert([{
    nome: nomeLimpo, slug, ativo: false, ordem: barbeirosCache.length + 1
  }]).select().single();

  if (error) { console.error(error); alert("Não foi possível criar. Talvez já exista um barbeiro com esse nome."); return; }

  // Cria uma semana padrão (seg–sáb aberto 08h–18h, domingo fechado; o admin ajusta depois)
  const linhas = [0,1,2,3,4,5,6].map(dia => ({ barbeiro_id: data.id, dia_semana: dia, trabalha: dia >= 1 && dia <= 6, abre: "08:00", fecha: "18:00" }));
  await supabase.from("barbeiro_horarios").insert(linhas);

  await carregarBarbeiros();
});

/* ---------- Horário semanal por barbeiro ---------- */

async function carregarHorariosBarbeiro(barbeiroId, form) {
  const wrap = form.querySelector(".horarios-semana-wrap");
  wrap.innerHTML = "Carregando...";

  const { data, error } = await supabase
    .from("barbeiro_horarios")
    .select("*")
    .eq("barbeiro_id", barbeiroId)
    .order("dia_semana", { ascending: true });

  if (error) {
    console.error(error);
    wrap.innerHTML = `<p class="plano-vazio">Erro ao carregar horários.</p><button type="button" class="btn-xs btn-tentar-horarios">Tentar de novo</button>`;
    wrap.querySelector(".btn-tentar-horarios").addEventListener("click", () => carregarHorariosBarbeiro(barbeiroId, form));
    return;
  }

  const porDia = {};
  (data || []).forEach(h => { porDia[h.dia_semana] = h; });

  wrap.innerHTML = DIAS_SEMANA.map((nome, dia) => {
    const h = porDia[dia] || { trabalha: false, abre: "08:00", fecha: "18:00" };
    return `
      <div class="horario-semana-row" data-dia="${dia}">
        <label><input type="checkbox" class="h-trabalha" ${h.trabalha ? "checked" : ""}> ${nome}</label>
        <span></span>
        <input type="time" class="h-abre" value="${h.abre || "08:00"}" ${h.trabalha ? "" : "disabled"}>
        <input type="time" class="h-fecha" value="${h.fecha || "18:00"}" ${h.trabalha ? "" : "disabled"}>
      </div>`;
  }).join("") + `
      <div style="display:flex;gap:10px;align-items:center;margin-top:10px;">
        <button type="button" class="btn-xs btn-salvar-horarios">Salvar horários</button>
        <span class="admin-msg horarios-msg"></span>
      </div>`;

  wrap.querySelectorAll(".h-trabalha").forEach(chk => {
    chk.addEventListener("change", () => {
      const row = chk.closest(".horario-semana-row");
      row.querySelector(".h-abre").disabled = !chk.checked;
      row.querySelector(".h-fecha").disabled = !chk.checked;
    });
  });

  wrap.querySelector(".btn-salvar-horarios").addEventListener("click", async () => {
    const msg = wrap.querySelector(".horarios-msg");
    msg.textContent = "Salvando...";

    const linhas = Array.from(wrap.querySelectorAll(".horario-semana-row")).map(row => ({
      barbeiro_id: barbeiroId,
      dia_semana: parseInt(row.dataset.dia, 10),
      trabalha: row.querySelector(".h-trabalha").checked,
      abre: row.querySelector(".h-abre").value,
      fecha: row.querySelector(".h-fecha").value
    }));

    const { error: erroUpsert } = await supabase
      .from("barbeiro_horarios")
      .upsert(linhas, { onConflict: "barbeiro_id,dia_semana" });

    msg.textContent = erroUpsert ? "Erro ao salvar." : "Salvo!";
    if (erroUpsert) console.error(erroUpsert);
  });
}

/* ---------- Folgas / férias por barbeiro ---------- */

async function carregarIndisponibilidades(barbeiroId, form) {
  const listaEl = form.querySelector(".indisp-lista");
  listaEl.innerHTML = "Carregando...";

  const { data, error } = await supabase
    .from("barbeiro_indisponibilidades")
    .select("*")
    .eq("barbeiro_id", barbeiroId)
    .order("data_inicio", { ascending: true });

  if (error) {
    console.error(error);
    listaEl.innerHTML = `<p class="plano-vazio">Erro ao carregar.</p><button type="button" class="btn-xs btn-tentar-indisp">Tentar de novo</button>`;
    listaEl.querySelector(".btn-tentar-indisp").addEventListener("click", () => carregarIndisponibilidades(barbeiroId, form));
    return;
  }

  if (!data || !data.length) {
    listaEl.innerHTML = `<p class="plano-vazio" style="padding:20px;">Nenhuma folga ou férias marcadas.</p>`;
  } else {
    listaEl.innerHTML = data.map(ind => `
      <div class="indisp-item" data-id="${ind.id}">
        <span>${formatarDataBR(ind.data_inicio)} até ${formatarDataBR(ind.data_fim)}${ind.motivo ? " — " + escapeHTML(ind.motivo) : ""}</span>
        <button type="button" class="btn-xs btn-xs--perigo ind-del">Remover</button>
      </div>
    `).join("");

    listaEl.querySelectorAll(".ind-del").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remover esta folga/férias?")) return;
        btn.disabled = true;
        const { error: erroDel } = await supabase.from("barbeiro_indisponibilidades").delete().eq("id", btn.closest(".indisp-item").dataset.id);
        if (erroDel) { console.error(erroDel); alert("Não foi possível remover."); btn.disabled = false; }
        else carregarIndisponibilidades(barbeiroId, form);
      });
    });
  }

  form.querySelector(".ind-add").onclick = async () => {
    const inicio = form.querySelector(".ind-inicio").value;
    const fim = form.querySelector(".ind-fim").value;
    const motivo = form.querySelector(".ind-motivo").value.trim();

    if (!inicio || !fim) { alert("Escolha data de início e fim."); return; }

    const { error: erroIns } = await supabase.from("barbeiro_indisponibilidades").insert([{
      barbeiro_id: barbeiroId, data_inicio: inicio, data_fim: fim, motivo: motivo || null
    }]);

    if (erroIns) { console.error(erroIns); alert("Não foi possível adicionar."); return; }

    form.querySelector(".ind-inicio").value = "";
    form.querySelector(".ind-fim").value = "";
    form.querySelector(".ind-motivo").value = "";
    carregarIndisponibilidades(barbeiroId, form);
  };
}

/* ===================================================================
   GALERIA DE TRABALHOS
   =================================================================== */

function galeriaCardHTML(g) {
  return `
    <div class="galeria-card" data-id="${g.id}">
      <img src="${g.foto_url}" alt="${escapeHTML(g.legenda || "")}">
      <div class="galeria-card-corpo">
        <input type="text" class="f-legenda" value="${escapeHTML(g.legenda || "")}" placeholder="Legenda (opcional)">
        <div class="galeria-card-acoes">
          <label style="font-size:12px;color:var(--gray-500);display:flex;gap:6px;align-items:center;">
            <input type="checkbox" class="f-ativo" ${g.ativo ? "checked" : ""}> Ativa
          </label>
          <div style="display:flex;gap:6px;">
            <button class="btn-xs btn-salvar">Salvar</button>
            <button class="btn-xs btn-xs--perigo btn-excluir">Excluir</button>
          </div>
        </div>
      </div>
    </div>`;
}

async function carregarGaleria() {
  listaGaleria.innerHTML = `<p class="plano-vazio">Carregando galeria...</p>`;
  const { data, error } = await supabase.from("galeria").select("*").order("ordem", { ascending: true });
  if (error) { console.error(error); listaGaleria.innerHTML = `<p class="plano-vazio">Erro ao carregar galeria.</p>`; return; }

  if (!data || !data.length) {
    listaGaleria.innerHTML = `<p class="plano-vazio">Nenhuma foto ainda. O site mostra as ilustrações padrão até você adicionar fotos reais.</p>`;
    return;
  }

  listaGaleria.innerHTML = data.map(galeriaCardHTML).join("");

  listaGaleria.querySelectorAll(".galeria-card").forEach(card => {
    const id = card.dataset.id;

    card.querySelector(".btn-salvar").addEventListener("click", async () => {
      const { error: erroUpd } = await supabase.from("galeria").update({
        legenda: card.querySelector(".f-legenda").value.trim(),
        ativo: card.querySelector(".f-ativo").checked
      }).eq("id", id);
      if (erroUpd) { console.error(erroUpd); alert("Não foi possível salvar."); }
    });

    card.querySelector(".btn-excluir").addEventListener("click", async () => {
      if (!confirm("Excluir esta foto?")) return;
      const { error: erroDel } = await supabase.from("galeria").delete().eq("id", id);
      if (erroDel) { console.error(erroDel); alert("Não foi possível excluir."); }
      else carregarGaleria();
    });
  });
}

inputNovaFoto.addEventListener("change", async () => {
  const arquivo = inputNovaFoto.files[0];
  if (!arquivo) return;

  const erroFoto = validarArquivoImagem(arquivo);
  if (erroFoto) { alert(erroFoto); inputNovaFoto.value = ""; return; }

  const caminho = `${Date.now()}-${sanitizarNomeArquivo(arquivo.name)}`;
  const { error: erroUpload } = await supabase.storage.from("galeria").upload(caminho, arquivo);
  if (erroUpload) { console.error(erroUpload); alert("Não foi possível enviar a foto."); return; }

  const { data: pub } = supabase.storage.from("galeria").getPublicUrl(caminho);

  const { error: erroInsert } = await supabase.from("galeria").insert([{
    foto_url: pub.publicUrl, ativo: true, ordem: 0
  }]);
  if (erroInsert) { console.error(erroInsert); alert("Não foi possível salvar a foto."); return; }

  inputNovaFoto.value = "";
  carregarGaleria();
});

/* ===================================================================
   CONFIGURAÇÕES GERAIS
   =================================================================== */

async function carregarConfig() {
  const { data, error } = await supabase.from("configuracoes").select("*").eq("id", 1).single();
  if (error) { console.error(error); return; }

  document.getElementById("cfgNome").value = data.nome_barbearia || "";
  document.getElementById("cfgTagline").value = data.tagline || "";
  document.getElementById("cfgEndereco").value = data.endereco || "";
  document.getElementById("cfgTelefone").value = data.telefone || "";
  document.getElementById("cfgWhatsapp").value = data.whatsapp || "";
  document.getElementById("cfgInstagram").value = data.instagram || "";
  document.getElementById("cfgEmail").value = data.email || "";
  document.getElementById("cfgIntervalo").value = data.intervalo_agendamento_minutos || 40;
  document.getElementById("cfgSegSexAbre").value = (data.seg_sex_abre || "08:00").slice(0,5);
  document.getElementById("cfgSegSexFecha").value = (data.seg_sex_fecha || "20:00").slice(0,5);
  document.getElementById("cfgSabadoAbre").value = (data.sabado_abre || "08:00").slice(0,5);
  document.getElementById("cfgSabadoFecha").value = (data.sabado_fecha || "18:00").slice(0,5);
  document.getElementById("cfgDomingo").checked = !!data.domingo_funciona;
}

formConfig.addEventListener("submit", async (e) => {
  e.preventDefault();
  configMsg.textContent = "Salvando...";
  configMsg.classList.remove("success");

  const nomeCfg = document.getElementById("cfgNome").value.trim();
  const intervaloCfg = parseInt(document.getElementById("cfgIntervalo").value, 10);
  const whatsCfg = document.getElementById("cfgWhatsapp").value.trim();
  const abreSeg = document.getElementById("cfgSegSexAbre").value;
  const fechaSeg = document.getElementById("cfgSegSexFecha").value;
  const abreSab = document.getElementById("cfgSabadoAbre").value;
  const fechaSab = document.getElementById("cfgSabadoFecha").value;
  const erroCfg =
    !nomeCfg ? "Informe o nome da barbearia." :
    Number.isNaN(intervaloCfg) || intervaloCfg < 10 || intervaloCfg > 120 ? "O intervalo deve ser entre 10 e 120 minutos." :
    (abreSeg && fechaSeg && abreSeg >= fechaSeg) ? "O horário de segunda a sexta precisa abrir antes de fechar." :
    (abreSab && fechaSab && abreSab >= fechaSab) ? "O horário de sábado precisa abrir antes de fechar." :
    (whatsCfg && /\D/.test(whatsCfg)) ? "O WhatsApp deve ter só números, com DDD e país." : "";
  if (erroCfg) { configMsg.textContent = erroCfg; return; }

  const { error } = await supabase.from("configuracoes").update({
    nome_barbearia: document.getElementById("cfgNome").value.trim(),
    tagline: document.getElementById("cfgTagline").value.trim(),
    endereco: document.getElementById("cfgEndereco").value.trim(),
    telefone: document.getElementById("cfgTelefone").value.trim(),
    whatsapp: document.getElementById("cfgWhatsapp").value.trim(),
    instagram: document.getElementById("cfgInstagram").value.trim(),
    email: document.getElementById("cfgEmail").value.trim(),
    intervalo_agendamento_minutos: intervaloCfg,
    seg_sex_abre: document.getElementById("cfgSegSexAbre").value,
    seg_sex_fecha: document.getElementById("cfgSegSexFecha").value,
    sabado_abre: document.getElementById("cfgSabadoAbre").value,
    sabado_fecha: document.getElementById("cfgSabadoFecha").value,
    domingo_funciona: document.getElementById("cfgDomingo").checked
  }).eq("id", 1);

  if (error) { console.error(error); configMsg.textContent = "Erro ao salvar."; return; }
  configMsg.textContent = "Configurações salvas!";
  configMsg.classList.add("success");
});

verificarSessao();
