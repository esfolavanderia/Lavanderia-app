import { auth, db } from "./firebase.js";
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut, updateProfile, sendEmailVerification, reload,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, onSnapshot, query, where,
  orderBy, limit, runTransaction, serverTimestamp, Timestamp, getDocs, writeBatch,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  SUPER_ADMIN_EMAIL, PREFIXO_NOME, DOMINIO_EMAIL, PAPEIS, COTAS, TIPOS, EQUIPAMENTOS_INICIAIS, NUM_CAIXAS_PADRAO,
  CARGAS, PRAZO_CAIXA_SECA_HORAS, TOLERANCIA_FILA_MIN, ITENS_PROIBIDOS,
} from "./config.js";

// ---------------------------------------------------------------- estado
const S = {
  user: null,
  perfil: null,
  tab: "equipamentos",
  equipamentos: [],
  caixas: [],
  usuarios: [],
  meusUsos: [],
  gestao: { ocorrencias: [], usosHoje: [], historico: [] },
  unsub: [],
  unsubGestao: [],
};

const $ = (sel, el = document) => el.querySelector(sel);
const root = $("#app");
const modalRoot = $("#modal");

// ---------------------------------------------------------------- utilidades
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toDate = (t) => (t ? (t.toDate ? t.toDate() : new Date(t)) : null);
const pad = (n) => String(n).padStart(2, "0");
const fmtHora = (d) => (d ? `${pad(d.getHours())}h${pad(d.getMinutes())}` : "");
const fmtData = (d) => (d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : "");
const fmtDataHora = (d) => (d ? `${fmtData(d)} ${fmtHora(d)}` : "");
const diaDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoje = () => diaDe(new Date());
const minutosEntre = (a, b) => Math.round((b - a) / 60000);
function duracao(min) {
  min = Math.abs(min);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${pad(m)}` : `${h}h`;
}
const isSuper = () => S.user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL;
const isAdmin = () => isSuper() || S.perfil?.papel === "admin";
const isStaff = () => isAdmin() || S.perfil?.papel === "missao";
const eu = () => ({ uid: S.user.uid, nome: S.perfil?.nome || S.user.email });

function toast(msg, tipo = "ok") {
  const t = document.createElement("div");
  t.className = `toast ${tipo}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

function erroAmigavel(e) {
  const c = e?.code || "";
  const mapa = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/wrong-password": "E-mail ou senha incorretos.",
    "auth/user-not-found": "E-mail ou senha incorretos.",
    "auth/email-already-in-use": "Este e-mail já está cadastrado. Use \"Entrar\".",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/invalid-email": "E-mail inválido.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
    "auth/operation-not-allowed": "O login por e-mail/senha ainda não foi ativado no Firebase.",
    "permission-denied": "Sem permissão para esta ação.",
    "unavailable": "Sem conexão. Verifique a internet.",
  };
  return mapa[c] || e?.message || "Erro inesperado.";
}

async function registrar(acao, detalhe) {
  try {
    await addDoc(collection(db, "historico"), {
      acao, detalhe, uid: S.user.uid, nome: eu().nome, em: serverTimestamp(),
    });
  } catch (e) { console.warn("historico", e); }
}

// ---------------------------------------------------------------- modo noturno
const temaAtual = () => document.documentElement.dataset.tema === "escuro" ? "escuro" : "claro";
function atualizarBotaoTema() {
  const b = $("#btn-tema");
  if (!b) return;
  const escuro = temaAtual() === "escuro";
  b.textContent = escuro ? "Claro" : "Noturno";
  b.title = escuro ? "Modo claro" : "Modo noturno";
  b.setAttribute("aria-label", b.title);
}
function alternarTema() {
  const novo = temaAtual() === "escuro" ? "claro" : "escuro";
  document.documentElement.dataset.tema = novo;
  try { localStorage.setItem("lav-tema", novo); } catch (e) { /* sem armazenamento: vale só nesta visita */ }
  atualizarBotaoTema();
}

// ---------------------------------------------------------------- modal
function abrirModal(titulo, corpo, { ok = "Confirmar", perigo = false, onOk, semBotoes = false } = {}) {
  modalRoot.innerHTML = `
    <div class="modal-fundo">
      <form class="modal-caixa" novalidate>
        <h3>${titulo}</h3>
        <div class="modal-corpo">${corpo}</div>
        <p class="modal-erro" hidden></p>
        ${semBotoes ? `<div class="modal-botoes"><button type="button" class="btn" data-fechar>Fechar</button></div>` : `
        <div class="modal-botoes">
          <button type="button" class="btn" data-fechar>Cancelar</button>
          <button type="submit" class="btn ${perigo ? "perigo" : "primario"}">${ok}</button>
        </div>`}
      </form>
    </div>`;
  const form = $("form", modalRoot);
  const erro = $(".modal-erro", modalRoot);
  modalRoot.querySelectorAll("[data-fechar]").forEach((b) => (b.onclick = fecharModal));
  $(".modal-fundo", modalRoot).onclick = (ev) => { if (ev.target.classList.contains("modal-fundo")) fecharModal(); };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!onOk) return fecharModal();
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    erro.hidden = true;
    try {
      const r = await onOk(new FormData(form), form);
      if (r !== false) fecharModal();
    } catch (e) {
      console.error(e);
      erro.textContent = erroAmigavel(e);
      erro.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
  return form;
}
function fecharModal() { modalRoot.innerHTML = ""; }

// ---------------------------------------------------------------- autenticação
function telaLogin(modo = "entrar") {
  pararOuvintes();
  const cad = modo === "cadastrar";
  root.innerHTML = `
    <div class="login">
      <img src="assets/brasao.png" alt="Brasão EsFO" class="login-brasao">
      <h1>Lavanderia EsFO</h1>
      <p class="sub">Controle de utilização dos equipamentos</p>
      <form id="form-login" class="cartao">
        ${cad ? `<label>Nome de guerra<input name="nome" required minlength="2" maxlength="40" placeholder="Ex.: Silva" autocomplete="off"></label>
                 <p class="pequeno previa-nome">Você aparecerá no sistema como: <b>${PREFIXO_NOME} …</b></p>` : ""}
        <label>${cad ? `E-mail institucional (@${DOMINIO_EMAIL})` : "E-mail"}<input name="email" type="email" required autocomplete="email" ${cad ? `placeholder="nome@${DOMINIO_EMAIL}"` : ""}></label>
        <label>Senha<input name="senha" type="password" required minlength="6" autocomplete="${cad ? "new-password" : "current-password"}"></label>
        ${cad ? `<label>Confirme a senha<input name="senha2" type="password" required minlength="6" autocomplete="new-password"></label>` : ""}
        <p class="erro" hidden></p>
        <button class="btn primario largo" type="submit">${cad ? "Criar conta" : "Entrar"}</button>
      </form>
      <p class="links">
        ${cad ? `Já tem conta? <a href="#" data-modo="entrar">Entrar</a>`
              : `Primeiro acesso? <a href="#" data-modo="cadastrar">Criar conta</a> · <a href="#" data-modo="reset">Esqueci a senha</a>`}
      </p>
    </div>`;
  root.querySelectorAll("[data-modo]").forEach((a) => (a.onclick = (ev) => {
    ev.preventDefault();
    if (a.dataset.modo === "reset") return esqueciSenha();
    telaLogin(a.dataset.modo);
  }));
  const form = $("#form-login");
  const campoNome = form.querySelector("[name=nome]");
  if (campoNome) campoNome.oninput = () => {
    const g = formatarNomeGuerra(campoNome.value);
    $(".previa-nome b", form).textContent = `${PREFIXO_NOME} ${g || "…"}`;
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const erro = $(".erro", form);
    erro.hidden = true;
    const btn = $("button", form);
    btn.disabled = true;
    try {
      const email = f.get("email").trim();
      if (cad) {
        const guerra = formatarNomeGuerra(f.get("nome"));
        if (guerra.length < 2) throw new Error("Informe seu nome de guerra.");
        const nome = email.toLowerCase() === SUPER_ADMIN_EMAIL ? guerra : `${PREFIXO_NOME} ${guerra}`;
        if (!emailPermitido(email)) throw new Error(`Use seu e-mail institucional @${DOMINIO_EMAIL}.`);
        if (f.get("senha") !== f.get("senha2")) throw new Error("As senhas não conferem.");
        cadastroEmAndamento = (async () => {
          const cred = await createUserWithEmailAndPassword(auth, email, f.get("senha"));
          await updateProfile(cred.user, { displayName: nome });
          // o pedido de acesso só é criado depois que o e-mail for confirmado
          if (ehSuperEmail(email)) await criarPerfil(cred.user, nome, guerra);
          else await sendEmailVerification(cred.user);
        })();
        try { await cadastroEmAndamento; } finally { cadastroEmAndamento = null; }
      } else {
        await signInWithEmailAndPassword(auth, email, f.get("senha"));
      }
    } catch (e) {
      erro.textContent = erroAmigavel(e);
      erro.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

function esqueciSenha() {
  abrirModal("Redefinir senha", `
    <p>Informe seu e-mail. Você receberá um link para criar uma nova senha.</p>
    <label>E-mail<input name="email" type="email" required></label>`, {
    ok: "Enviar link",
    onOk: async (f) => {
      await sendPasswordResetEmail(auth, f.get("email").trim());
      toast("Link enviado. Confira seu e-mail (e a caixa de spam).");
    },
  });
}

async function criarPerfil(user, nome, nomeGuerra = null) {
  const superAdmin = user.email?.toLowerCase() === SUPER_ADMIN_EMAIL;
  await setDoc(doc(db, "users", user.uid), {
    nome, ...(nomeGuerra ? { nomeGuerra } : {}), email: user.email,
    papel: superAdmin ? "admin" : "usuario",
    status: superAdmin ? "aprovado" : "pendente", // novos cadastros aguardam aprovação da missão
    criadoEm: serverTimestamp(),
  });
}

// "  cad. joão  da silva " → "João da Silva" (o prefixo "Cadete" é colocado pelo sistema)
function formatarNomeGuerra(txt) {
  const minusculas = new Set(["da", "de", "do", "das", "dos", "e"]);
  return String(txt || "")
    .replace(/^\s*(cadete|cad\.?)\s+/i, "")
    .trim().replace(/\s+/g, " ")
    .split(" ")
    .map((p, i) => (i > 0 && minusculas.has(p.toLowerCase())) ? p.toLowerCase()
      : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1).toLocaleLowerCase("pt-BR"))
    .join(" ");
}

let cadastroEmAndamento = null;
const ehSuperEmail = (e) => String(e || "").toLowerCase() === SUPER_ADMIN_EMAIL;
const emailPermitido = (e) => ehSuperEmail(e) || String(e || "").toLowerCase().endsWith(`@${DOMINIO_EMAIL}`);
let verificacaoTimer = null;

onAuthStateChanged(auth, (user) => entrar(user));

async function entrar(user) {
  clearInterval(verificacaoTimer);
  S.user = user;
  if (!user) { S.perfil = null; return telaLogin(); }
  root.innerHTML = `<div class="carregando">Carregando…</div>`;
  try {
    // durante o cadastro, espera a conta terminar de ser criada
    if (cadastroEmAndamento) await cadastroEmAndamento.catch(() => {});
    if (!emailPermitido(user.email)) return telaMensagem(
      `O acesso é permitido somente com e-mail institucional <b>@${DOMINIO_EMAIL}</b>.<br><br>Saia e crie a conta com o seu e-mail institucional.`);
    if (!ehSuperEmail(user.email)) {
      if (!user.emailVerified) return telaVerificarEmail(user);
      await user.getIdToken(true); // atualiza a confirmação do e-mail para o banco
    }
    let snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists()) {
      // e-mail confirmado → cria o pedido de acesso (aguardando aprovação da missão)
      const nome = user.displayName || user.email.split("@")[0];
      const guerra = ehSuperEmail(user.email) ? null : formatarNomeGuerra(nome);
      await criarPerfil(user, guerra ? `${PREFIXO_NOME} ${guerra}` : nome, guerra);
      snap = await getDoc(doc(db, "users", user.uid));
    }
    S.perfil = snap.data();
    if (statusDe(S.perfil) === "aprovado") iniciarApp();
    else telaAguardando();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="carregando">Não foi possível carregar seu perfil: ${esc(erroAmigavel(e))}<br><br><button class="btn" id="sair">Sair</button></div>`;
    $("#sair").onclick = () => signOut(auth);
  }
}

function telaMensagem(html, extra = "") {
  pararOuvintes();
  root.innerHTML = `
    <div class="login">
      <img src="assets/brasao.png" alt="Brasão EsFO" class="login-brasao">
      <h1>Lavanderia EsFO</h1>
      <div class="cartao aguardando"><p>${html}</p>${extra}
        <button class="btn largo" id="sair">Sair</button></div>
    </div>`;
  $("#sair").onclick = () => signOut(auth);
}

function telaVerificarEmail(user) {
  telaMensagem(
    `Enviamos um link de confirmação para <b>${esc(user.email)}</b>.<br><br>Abra o e-mail e clique no link para confirmar seu cadastro. Depois disso, seu pedido de acesso vai para a aprovação da missão da lavanderia.<br><br><small>Não chegou? Confira a caixa de spam ou lixo eletrônico.</small>`,
    `<button class="btn primario largo" id="ja-confirmei">Já confirmei</button>
     <button class="btn largo" id="reenviar">Reenviar e-mail</button>`);
  const conferir = async (manual) => {
    try {
      await reload(user);
      if (user.emailVerified) { clearInterval(verificacaoTimer); toast("E-mail confirmado!"); return entrar(user); }
      if (manual) toast("O e-mail ainda não foi confirmado. Clique no link enviado.", "erro");
    } catch (e) { if (manual) toast(erroAmigavel(e), "erro"); }
  };
  $("#ja-confirmei").onclick = () => conferir(true);
  $("#reenviar").onclick = async (ev) => {
    ev.target.disabled = true;
    try { await sendEmailVerification(user); toast("E-mail reenviado. Confira também o spam."); }
    catch (e) { toast(erroAmigavel(e), "erro"); }
    setTimeout(() => (ev.target.disabled = false), 30000);
  };
  // confere sozinho a cada 5 segundos enquanto esta tela estiver aberta
  clearInterval(verificacaoTimer);
  verificacaoTimer = setInterval(() => conferir(false), 5000);
}

// ---------------------------------------------------------------- aprovação de cadastro
// Cadastros antigos, sem o campo "status", contam como aprovados.
const statusDe = (u) => u?.status || "aprovado";
const STATUS_TXT = { pendente: "Aguardando aprovação", aprovado: "Ativo", recusado: "Recusado", bloqueado: "Bloqueado" };

function telaAguardando() {
  pararOuvintes();
  const desenha = () => {
    const st = statusDe(S.perfil);
    const msg = {
      pendente: `Seu cadastro como <b>${esc(S.perfil?.nome)}</b> foi recebido e está <b>aguardando aprovação</b> pela missão da lavanderia.<br><br>Assim que for aprovado, o app abre automaticamente nesta tela.`,
      recusado: `Seu cadastro como <b>${esc(S.perfil?.nome)}</b> <b>foi recusado</b> pela missão da lavanderia.${S.perfil?.motivo ? `<br>Motivo: ${esc(S.perfil.motivo)}` : ""}<br><br>Confira seu nome de guerra e solicite o cadastro novamente.`,
      bloqueado: `Seu acesso como <b>${esc(S.perfil?.nome)}</b> está <b>bloqueado</b>.<br><br>Procure a missão da lavanderia.`,
    }[st] || "";
    root.innerHTML = `
      <div class="login">
        <img src="assets/brasao.png" alt="Brasão EsFO" class="login-brasao">
        <h1>Lavanderia EsFO</h1>
        <div class="cartao aguardando"><p>${msg}</p>
          ${st === "recusado" ? `
          <form id="form-resolicitar" class="resolicitar">
            <label>Nome de guerra<input name="nome" required minlength="2" maxlength="40" value="${esc(S.perfil?.nomeGuerra || "")}" autocomplete="off"></label>
            <p class="pequeno previa-nome">Você aparecerá no sistema como: <b>${PREFIXO_NOME} ${esc(S.perfil?.nomeGuerra || "…")}</b></p>
            <p class="erro" hidden></p>
            <button class="btn primario largo" type="submit">Solicitar cadastro novamente</button>
          </form>` : ""}
          <button class="btn largo" id="sair">Sair</button></div>
      </div>`;
    $("#sair").onclick = () => signOut(auth);
    const form = $("#form-resolicitar");
    if (form) {
      const campo = form.querySelector("[name=nome]");
      campo.oninput = () => { $(".previa-nome b", form).textContent = `${PREFIXO_NOME} ${formatarNomeGuerra(campo.value) || "…"}`; };
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const erro = $(".erro", form), btn = $("button[type=submit]", form);
        erro.hidden = true; btn.disabled = true;
        try {
          const guerra = formatarNomeGuerra(campo.value);
          if (guerra.length < 2) throw new Error("Informe seu nome de guerra.");
          await updateDoc(doc(db, "users", S.user.uid), {
            nome: `${PREFIXO_NOME} ${guerra}`, nomeGuerra: guerra, status: "pendente", motivo: "", criadoEm: serverTimestamp(),
          });
          toast("Solicitação enviada. Aguarde a aprovação da missão.");
        } catch (e) {
          erro.textContent = erroAmigavel(e); erro.hidden = false; btn.disabled = false;
        }
      };
    }
  };
  desenha();
  S.unsub.push(onSnapshot(doc(db, "users", S.user.uid), (snap) => {
    if (!snap.exists()) return;
    S.perfil = snap.data();
    if (statusDe(S.perfil) === "aprovado") { toast("Cadastro aprovado. Bem-vindo!"); iniciarApp(); }
    else desenha();
  }));
}

// ---------------------------------------------------------------- dados em tempo real
function pararOuvintes() {
  S.unsub.forEach((u) => u()); S.unsub = [];
  pararGestao();
}
function pararGestao() { S.unsubGestao.forEach((u) => u()); S.unsubGestao = []; }

function iniciarApp() {
  pararOuvintes();
  root.innerHTML = `
    <header class="topo">
      <img src="assets/brasao.png" alt="" class="topo-brasao">
      <div class="topo-titulo"><strong>Lavanderia EsFO</strong><span id="topo-user"></span></div>
      <div class="topo-acoes">
        <button class="btn pequeno" id="btn-tema"></button>
        <button class="btn pequeno" id="btn-sair" title="Sair da conta" aria-label="Sair da conta">Sair</button>
      </div>
    </header>
    <nav class="abas" id="abas"></nav>
    <main id="conteudo"></main>`;
  $("#btn-sair").onclick = confirmarSair;
  $("#btn-tema").onclick = alternarTema;
  atualizarBotaoTema();
  atualizarTopo();

  const carregou = { eq: false, cx: false };
  S.unsub.push(onSnapshot(query(collection(db, "equipamentos"), orderBy("ordem")), (s) => {
    S.equipamentos = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    carregou.eq = true; autoCriarEstrutura(carregou);
    render();
  }, (e) => toast(erroAmigavel(e), "erro")));
  S.unsub.push(onSnapshot(query(collection(db, "caixas"), orderBy("numero")), (s) => {
    S.caixas = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    carregou.cx = true; autoCriarEstrutura(carregou);
    render();
  }, (e) => toast(erroAmigavel(e), "erro")));
  S.unsub.push(onSnapshot(query(collection(db, "usos"), where("uid", "==", S.user.uid)), (s) => {
    S.meusUsos = s.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (toDate(b.inicio) || 0) - (toDate(a.inicio) || 0));
    render();
  }));
  S.unsub.push(onSnapshot(doc(db, "users", S.user.uid), (s) => {
    if (!s.exists()) return;
    S.perfil = s.data();
    if (statusDe(S.perfil) !== "aprovado") return telaAguardando();
    atualizarTopo(); renderAbas();
  }));
  S.unsub.push(onSnapshot(collection(db, "users"), (s) => {
    S.usuarios = s.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
    if (S.tab === "gestao" || S.tab === "acessos") render(); else renderAbas();
  }));
  render();
}

function atualizarTopo() {
  const el = $("#topo-user");
  if (el) el.textContent = `${eu().nome} · ${PAPEIS[S.perfil?.papel] || ""}`;
}

setInterval(() => { if (S.user && !modalRoot.innerHTML && ["equipamentos", "caixas"].includes(S.tab)) render(); }, 30000);

// ---------------------------------------------------------------- navegação
const ABAS = [
  { id: "equipamentos", nome: "Equipamentos" },
  { id: "caixas", nome: "Caixas" },
  { id: "meus", nome: "Meus usos" },
  { id: "normas", nome: "Normas" },
  { id: "gestao", nome: "Gestão", staff: true },
  { id: "acessos", nome: "Acessos", staff: true },
];
function renderAbas() {
  const nav = $("#abas");
  if (!nav) return;
  const pend = S.usuarios.filter((u) => statusDe(u) === "pendente").length;
  nav.innerHTML = ABAS.filter((a) => !a.staff || isStaff()).map((a) =>
    `<button class="aba ${S.tab === a.id ? "ativa" : ""}" data-aba="${a.id}">${a.nome}${a.id === "acessos" && pend ? ` <span class="contador">${pend}</span>` : ""}</button>`).join("");
  nav.querySelectorAll("[data-aba]").forEach((b) => (b.onclick = () => {
    S.tab = b.dataset.aba;
    if (S.tab !== "gestao") pararGestao(); else iniciarGestao();
    render();
  }));
}

function render() {
  const c = $("#conteudo");
  if (!c) return;
  renderAbas();
  const telas = { equipamentos: telaEquipamentos, caixas: telaCaixas, meus: telaMeus, normas: telaNormas, gestao: telaGestao, acessos: telaAcessos };
  if ((S.tab === "gestao" || S.tab === "acessos") && !isStaff()) S.tab = "equipamentos";
  c.innerHTML = telas[S.tab]();
  ligarAcoes(c);
}

// todas as ações usam data-acao + data-id
function ligarAcoes(c) {
  c.querySelectorAll("[data-acao]").forEach((b) => {
    b.onclick = () => ACOES[b.dataset.acao]?.(b.dataset.id, b);
  });
  c.querySelectorAll("[data-papel]").forEach((sel) => {
    sel.onchange = () => alterarPapel(sel.dataset.papel, sel.value);
  });
  const busca = c.querySelector("#busca-usuarios");
  if (busca) busca.oninput = () => {
    const t = normalizar(busca.value);
    c.querySelectorAll("[data-busca]").forEach((tr) => { tr.hidden = t && !tr.dataset.busca.includes(t); });
  };
}

// ---------------------------------------------------------------- tela: equipamentos
function situacaoUso(eq) {
  const u = eq.uso;
  if (!u) return null;
  const ini = toDate(u.inicio), fim = toDate(u.fim), agora = new Date();
  const restante = minutosEntre(agora, fim);
  return { u, ini, fim, restante, terminou: restante <= 0, meu: u.uid === S.user.uid };
}

function cartaoEquipamento(eq) {
  const tipo = TIPOS[eq.tipo] || { nome: eq.tipo };
  const st = eq.status || "livre";
  let corpo = "", botoes = "";
  if (st === "livre") {
    corpo = `<span class="selo livre">Livre</span>`;
    botoes = `<button class="btn primario" data-acao="usar" data-id="${eq.id}">Usar</button>
              <button class="btn fantasma" data-acao="defeito" data-id="${eq.id}" title="Informar defeito" aria-label="Informar defeito">⚠️</button>`;
  } else if (st === "manutencao") {
    corpo = `<span class="selo manut">Em manutenção</span>${eq.motivo ? `<small>${esc(eq.motivo)}</small>` : ""}`;
    if (isStaff()) botoes = `<button class="btn" data-acao="fimManutencao" data-id="${eq.id}">Liberar</button>`;
  } else {
    const s = situacaoUso(eq);
    const secadora = eq.tipo === "secar" || eq.tipo === "mueller";
    corpo = `
      <span class="selo ${s.terminou ? "terminou" : "ocupado"}">${s.terminou ? "Ciclo terminado" : "Em uso"}</span>
      <div class="uso-nome">${esc(s.u.nome)}${s.meu ? " (você)" : ""}</div>
      <div class="uso-hora">${fmtData(s.ini)} ${fmtHora(s.ini)} às ${fmtHora(s.fim)}${s.u.estendido ? " · estendido" : ""}</div>
      <div class="uso-rest ${s.terminou ? "atrasado" : ""}">${s.terminou ? `terminou há ${duracao(-s.restante)}` : `faltam ${duracao(s.restante)}`}</div>
      ${s.u.cargaNome && secadora ? `<small>${esc(s.u.cargaNome)}</small>` : ""}`;
    if (s.meu || s.terminou || isStaff()) botoes += `<button class="btn primario" data-acao="liberar" data-id="${eq.id}">${s.meu ? "Liberar" : "Retirar roupas"}</button>`;
    if (secadora && !s.u.estendido && (s.meu || s.terminou)) botoes += `<button class="btn" data-acao="estender" data-id="${eq.id}">+ tempo</button>`;
    botoes += `<button class="btn fantasma" data-acao="defeito" data-id="${eq.id}" title="Informar defeito" aria-label="Informar defeito">⚠️</button>`;
  }
  return `
    <div class="equip ${st}">
      <div class="equip-topo"><span class="equip-nome">${esc(eq.nome)}</span></div>
      <div class="equip-corpo">${corpo}</div>
      <div class="equip-botoes">${botoes}</div>
    </div>`;
}

function telaEquipamentos() {
  if (!S.equipamentos.length) {
    return `<div class="vazio">Nenhum equipamento cadastrado ainda.${isAdmin() ? `<br><br><button class="btn primario" data-acao="inicializar">Criar equipamentos e caixas</button>` : "<br>Aguarde a configuração pela missão da lavanderia."}</div>`;
  }
  const grupos = [
    ["Máquinas de lavar", (e) => e.tipo === "lavar"],
    ["Secadoras", (e) => e.tipo === "secar"],
    ["Tanquinho e Mueller", (e) => e.tipo === "tanquinho" || e.tipo === "mueller"],
  ];
  const fila = filaSecadora();
  const avisoFila = fila.length
    ? `<div class="aviso"><b>${fila.length}</b> caixa(s) de roupas molhadas aguardando secadora. Quem for usar a secadora deve colocá-las para secar antes das suas (Art. 13). <a href="#" data-acao="irCaixas">Ver fila</a></div>` : "";
  return avisoFila + grupos.map(([titulo, filtro]) => {
    const lista = S.equipamentos.filter(filtro);
    if (!lista.length) return "";
    return `<section><h2>${titulo}</h2><div class="grade">${lista.map(cartaoEquipamento).join("")}</div></section>`;
  }).join("") + `<p class="rodape">Passador a vapor e vaporizadores não precisam de registro — use por ordem de chegada.</p>`;
}

function filaSecadora() {
  return S.caixas.filter((c) => c.estado === "molhada")
    .sort((a, b) => (toDate(a.registradoEm) || 0) - (toDate(b.registradoEm) || 0));
}

function cotaUsadaHoje(uid, cota) {
  const id = `${hoje()}_${cota}_${uid}`;
  if (uid === S.user.uid) return S.meusUsos.some((u) => u.id === id);
  return false; // para outros usuários, a regra do banco confere
}

// ---------------------------------------------------------------- ação: usar
function acaoUsar(eqId) {
  const eq = S.equipamentos.find((e) => e.id === eqId);
  if (!eq) return;
  const tipo = TIPOS[eq.tipo];
  const cargas = CARGAS[eq.tipo] || CARGAS.lavar;
  const secadora = eq.tipo === "secar" || eq.tipo === "mueller";
  const fila = secadora ? filaSecadora() : [];
  const jaUsei = cotaUsadaHoje(S.user.uid, tipo.cota);

  let filaHtml = "";
  if (secadora) {
    const agora = new Date();
    filaHtml = `
      <fieldset><legend>De quem são as roupas?</legend>
        ${fila.map((c, i) => {
          const espera = minutosEntre(toDate(c.registradoEm), agora);
          return `<label class="radio"><input type="radio" name="origem" value="${c.id}" ${i === 0 ? "checked" : ""}>
            <span><b>${i + 1}º da fila</b> — Cx ${c.numero} · ${esc(c.dono?.nome)} <small>(aguardando há ${duracao(espera)})</small></span></label>`;
        }).join("")}
        <label class="radio"><input type="radio" name="origem" value="minhas" ${fila.length ? "" : "checked"}>
          <span>Minhas roupas${jaUsei ? " <small class='erro-txt'>(você já usou esta cota hoje)</small>" : ""}</span></label>
      </fieldset>
      ${fila.length ? `<p class="aviso pequeno">As roupas da fila têm prioridade (Art. 13). Você só pode colocar as suas na frente se a primeira da fila estiver esperando há mais de ${TOLERANCIA_FILA_MIN} min sem que o dono as tenha colocado para secar (Art. 13, § 3º).</p>` : ""}`;
  } else if (jaUsei) {
    filaHtml = `<p class="aviso erro-txt">Você já utilizou a cota de ${COTAS[tipo.cota].toLowerCase()} hoje (1 por dia — Art. 4º).</p>`;
  }

  const form = abrirModal(`Usar ${esc(eq.nome)} — ${tipo.nome}`, `
    ${filaHtml}
    ${cargas.length > 1 ? `<label>Tipo de carga<select name="carga">${cargas.map((c) => `<option value="${c.id}">${c.nome} — até ${c.max} min</option>`).join("")}</select></label>`
                        : `<input type="hidden" name="carga" value="${cargas[0].id}">`}
    <label>Duração (minutos)<input name="minutos" type="number" min="5" max="${cargas[0].max}" value="${cargas[0].padrao}" required></label>
    <p class="fim-previsto"></p>
    <details><summary>Itens proibidos nas máquinas (Art. 5º)</summary><ul>${ITENS_PROIBIDOS.map((i) => `<li>${i}</li>`).join("")}</ul></details>
    ${eq.tipo === "mueller" ? `<p class="pequeno">Tênis/coturnos: máximo 4 pares, sem encostar no fundo plástico do tambor (Art. 11).</p>` : ""}`, {
    ok: "Iniciar",
    onOk: async (f) => {
      const carga = cargas.find((c) => c.id === f.get("carga")) || cargas[0];
      const minutos = parseInt(f.get("minutos"), 10);
      if (!(minutos >= 5 && minutos <= carga.max)) throw new Error(`Duração deve ser entre 5 e ${carga.max} minutos para esta carga.`);
      const origem = f.get("origem") || "minhas";
      let dono = eu(), caixaId = null;
      if (origem !== "minhas") {
        const cx = S.caixas.find((c) => c.id === origem);
        dono = { uid: cx.dono.uid, nome: cx.dono.nome };
        caixaId = cx.id;
      }
      await iniciarUso(eq, carga, minutos, dono, caixaId);
      toast(`${eq.nome} registrada para ${dono.nome} até ${fmtHora(new Date(Date.now() + minutos * 60000))}.`);
    },
  });
  const selCarga = form.querySelector("[name=carga]");
  const inpMin = form.querySelector("[name=minutos]");
  const prev = form.querySelector(".fim-previsto");
  const atualiza = () => {
    const c = cargas.find((x) => x.id === selCarga.value) || cargas[0];
    inpMin.max = c.max;
    const m = parseInt(inpMin.value, 10) || 0;
    prev.textContent = m ? `Término previsto: ${fmtHora(new Date(Date.now() + m * 60000))}` : "";
  };
  if (selCarga.tagName === "SELECT") selCarga.onchange = () => {
    const c = cargas.find((x) => x.id === selCarga.value);
    inpMin.value = c.padrao; atualiza();
  };
  inpMin.oninput = atualiza;
  atualiza();
}

async function iniciarUso(eq, carga, minutos, dono, caixaId) {
  const tipo = TIPOS[eq.tipo];
  const agora = new Date();
  const fim = new Date(agora.getTime() + minutos * 60000);
  const dia = diaDe(agora);
  const usoId = `${dia}_${tipo.cota}_${dono.uid}`;
  const eqRef = doc(db, "equipamentos", eq.id);
  const usoRef = doc(db, "usos", usoId);
  const cxRef = caixaId ? doc(db, "caixas", caixaId) : null;
  const quem = eu();
  await runTransaction(db, async (tx) => {
    const eqSnap = await tx.get(eqRef);
    if ((eqSnap.data()?.status || "livre") !== "livre") throw new Error(`${eq.nome} acabou de ser ocupada por outra pessoa.`);
    const usoSnap = await tx.get(usoRef);
    if (usoSnap.exists()) {
      throw new Error(dono.uid === quem.uid
        ? `Você já utilizou a cota de ${COTAS[tipo.cota].toLowerCase()} hoje (Art. 4º).`
        : `${dono.nome} já utilizou a cota de ${COTAS[tipo.cota].toLowerCase()} hoje (Art. 4º).`);
    }
    if (cxRef) {
      const cx = await tx.get(cxRef);
      if (cx.data()?.estado !== "molhada") throw new Error("Essa caixa já foi retirada da fila.");
    }
    const registro = {
      equipamentoId: eq.id, equipamentoNome: eq.nome, tipo: eq.tipo, cota: tipo.cota, dia,
      uid: dono.uid, nome: dono.nome, carga: carga.id, cargaNome: carga.nome, extraMin: carga.extra,
      inicio: Timestamp.fromDate(agora), fim: Timestamp.fromDate(fim), estendido: false,
      realizadoPor: quem.uid, realizadoPorNome: quem.nome, viaCaixa: caixaId,
    };
    tx.set(usoRef, registro);
    tx.update(eqRef, {
      status: "ocupado",
      uso: { usoId, uid: dono.uid, nome: dono.nome, inicio: registro.inicio, fim: registro.fim,
             carga: carga.id, cargaNome: carga.nome, extraMin: carga.extra, estendido: false,
             realizadoPor: quem.uid, realizadoPorNome: quem.nome },
    });
    if (cxRef) tx.update(cxRef, { estado: "vazia", dono: null, registradoEm: null, registradoPor: quem.uid, registradoPorNome: quem.nome });
  });
  registrar("uso", `${eq.nome}: ${dono.nome} ${fmtData(agora)} ${fmtHora(agora)} às ${fmtHora(fim)}${caixaId ? ` (da caixa ${caixaId}, colocado por ${quem.nome})` : ""}`);
}

// ---------------------------------------------------------------- ação: liberar / retirar
function acaoLiberar(eqId) {
  const eq = S.equipamentos.find((e) => e.id === eqId);
  const s = eq && situacaoUso(eq);
  if (!s) return;
  const secadora = eq.tipo === "secar" || eq.tipo === "mueller";
  const vazias = S.caixas.filter((c) => c.estado === "vazia");
  const optsCaixa = vazias.map((c) => `<option value="${c.id}">Cx ${c.numero}</option>`).join("");
  let corpo;
  if (s.meu) {
    corpo = `<p>Confirma que retirou suas roupas e liberou <b>${esc(eq.nome)}</b>?</p>
      ${secadora ? `<p class="aviso pequeno">Limpe o filtro da secadora (Art. 9º).</p>` : ""}
      ${secadora && filaSecadora().length ? `<p class="aviso pequeno">Há roupas na fila. Se possível, coloque-as para secar agora (Art. 13, § 2º).</p>` : ""}`;
  } else {
    corpo = `
      <p>Roupas de <b>${esc(s.u.nome)}</b> em ${esc(eq.nome)}${s.terminou ? "" : ` — <span class="erro-txt">o ciclo ainda não terminou</span>`}.</p>
      ${secadora ? `<p class="pequeno">Verifique se as roupas estão realmente secas (Art. 10). Se não estiverem, use “+ tempo”.</p>` : ""}
      <fieldset><legend>Para onde vão as roupas?</legend>
        <label class="radio"><input type="radio" name="destino" value="caixa" checked>
          <span>Guardar em caixa de roupas ${secadora ? "<b>secas</b>" : "<b>molhadas</b> (entra na fila da secadora)"}</span></label>
        ${vazias.length ? `<label>Caixa<select name="caixa">${optsCaixa}</select></label>` : `<p class="erro-txt pequeno">Não há caixas vazias — avise a missão (Art. 15, § 2º).</p>`}
        ${!secadora ? `<label class="radio"><input type="radio" name="destino" value="secadora"><span>Vou colocar direto numa secadora (registre na secadora em seguida, escolhendo a pessoa)</span></label>` : ""}
        <label class="radio"><input type="radio" name="destino" value="dono"><span>O próprio dono retirou / outro destino</span></label>
      </fieldset>
      ${secadora ? `<p class="aviso pequeno">Quem retira as roupas da secadora limpa o filtro (Art. 9º).</p>` : ""}`;
  }
  abrirModal(s.meu ? `Liberar ${esc(eq.nome)}` : `Retirar roupas de ${esc(eq.nome)}`, corpo, {
    ok: s.meu ? "Liberar" : "Confirmar",
    onOk: async (f) => {
      const destino = s.meu ? "dono" : f.get("destino");
      let caixaId = null;
      if (destino === "caixa") {
        caixaId = f.get("caixa");
        if (!caixaId) throw new Error("Escolha uma caixa vazia ou outro destino.");
      }
      await liberar(eq, caixaId, secadora ? "seca" : "molhada");
      if (destino === "secadora") {
        toast(`${eq.nome} liberada. Agora registre a secadora para ${s.u.nome}.`);
        const caixa = null; // sem caixa: registra direto pela secadora
        abrirSecadoraPara({ uid: s.u.uid, nome: s.u.nome }, caixa);
        return false;
      }
      toast(caixaId ? `${eq.nome} liberada. Roupas registradas na caixa.` : `${eq.nome} liberada.`);
    },
  });
}

async function liberar(eq, caixaId, estadoCaixa) {
  const quem = eu();
  const eqRef = doc(db, "equipamentos", eq.id);
  const cxRef = caixaId ? doc(db, "caixas", caixaId) : null;
  let usoAnt = null;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(eqRef);
    const d = snap.data();
    if (d?.status !== "ocupado" || !d.uso) throw new Error("Este equipamento já foi liberado.");
    usoAnt = d.uso;
    if (cxRef) {
      const cx = await tx.get(cxRef);
      if (cx.data()?.estado !== "vazia") throw new Error("Essa caixa acabou de ser ocupada. Escolha outra.");
      tx.update(cxRef, {
        estado: estadoCaixa, dono: { uid: d.uso.uid, nome: d.uso.nome },
        registradoEm: serverTimestamp(), registradoPor: quem.uid, registradoPorNome: quem.nome,
      });
    }
    tx.update(doc(db, "usos", d.uso.usoId), { liberadoEm: serverTimestamp(), liberadoPor: quem.uid, liberadoPorNome: quem.nome });
    tx.update(eqRef, { status: "livre", uso: null });
  });
  registrar("liberacao", `${eq.nome} liberada por ${quem.nome} (uso de ${usoAnt.nome})${caixaId ? ` → caixa ${caixaId} (${estadoCaixa})` : ""}`);
}

// abre a escolha de secadora livre para colocar roupas de outra pessoa
function abrirSecadoraPara(dono) {
  const livres = S.equipamentos.filter((e) => (e.tipo === "secar" || e.tipo === "mueller") && (e.status || "livre") === "livre");
  if (!livres.length) {
    toast("Nenhuma secadora livre. Guarde as roupas numa caixa (fila de roupas molhadas).", "erro");
    fecharModal();
    return;
  }
  const cargas = CARGAS.secar;
  abrirModal(`Secar roupas de ${esc(dono.nome)}`, `
    <label>Secadora<select name="eq">${livres.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join("")}</select></label>
    <label>Tipo de carga<select name="carga">${cargas.map((c) => `<option value="${c.id}">${c.nome} — até ${c.max} min</option>`).join("")}</select></label>
    <label>Duração (minutos)<input name="minutos" type="number" min="5" max="180" value="50" required></label>
    <p class="pequeno">A utilização conta para ${esc(dono.nome)}, não para você (Art. 4º, § 4º, II).</p>`, {
    ok: "Iniciar secagem",
    onOk: async (f) => {
      const eq = S.equipamentos.find((e) => e.id === f.get("eq"));
      const lista = CARGAS[eq.tipo] || cargas;
      const carga = lista.find((c) => c.id === f.get("carga")) || lista[0];
      const minutos = parseInt(f.get("minutos"), 10);
      if (!(minutos >= 5 && minutos <= carga.max)) throw new Error(`Duração deve ser entre 5 e ${carga.max} minutos para esta carga.`);
      await iniciarUso(eq, carga, minutos, dono, null);
      toast(`${eq.nome} registrada para ${dono.nome}.`);
    },
  });
}

// ---------------------------------------------------------------- ação: estender
function acaoEstender(eqId) {
  const eq = S.equipamentos.find((e) => e.id === eqId);
  const s = eq && situacaoUso(eq);
  if (!s) return;
  const extra = s.u.extraMin || 30;
  const novoFim = new Date(Math.max(s.fim.getTime(), Date.now()) + extra * 60000);
  abrirModal(`Estender secagem — ${esc(eq.nome)}`, `
    <p>Acrescentar <b>${extra} min</b> (permitido uma única vez — Art. 8º). Novo término: <b>${fmtHora(novoFim)}</b>.</p>
    ${!s.meu ? `<p class="pequeno">Roupas de ${esc(s.u.nome)}: o tempo extra não conta como utilização sua (Art. 10, § 2º).</p>` : ""}
    <label>Justificativa<input name="just" required minlength="3" maxlength="200" placeholder="Ex.: roupas ainda úmidas"></label>`, {
    ok: "Estender",
    onOk: async (f) => {
      const just = f.get("just").trim();
      if (just.length < 3) throw new Error("Informe a justificativa.");
      const eqRef = doc(db, "equipamentos", eq.id);
      await runTransaction(db, async (tx) => {
        const d = (await tx.get(eqRef)).data();
        if (d?.status !== "ocupado" || d.uso?.usoId !== s.u.usoId) throw new Error("O uso mudou. Atualize a tela.");
        if (d.uso.estendido) throw new Error("Esta secagem já foi estendida uma vez.");
        const fim = Timestamp.fromDate(novoFim);
        tx.update(eqRef, { uso: { ...d.uso, fim, estendido: true, justificativa: just } });
        tx.update(doc(db, "usos", d.uso.usoId), { fim, estendido: true, justificativa: just });
      });
      registrar("extensao", `${eq.nome} (${s.u.nome}) estendida +${extra} min por ${eu().nome}: ${just}`);
      toast(`Secagem estendida até ${fmtHora(novoFim)}.`);
    },
  });
}

// ---------------------------------------------------------------- ação: defeito / manutenção
function acaoDefeito(eqId) {
  const eq = S.equipamentos.find((e) => e.id === eqId);
  const livre = (eq.status || "livre") === "livre";
  abrirModal(`Informar problema — ${esc(eq.nome)}`, `
    <label>O que aconteceu?<textarea name="desc" required minlength="5" maxlength="500" rows="3" placeholder="Ex.: vazando água pela porta"></textarea></label>
    ${livre ? `<label class="check"><input type="checkbox" name="baixar" checked> Sinalizar equipamento como <b>baixado para manutenção</b></label>` : ""}
    <p class="pequeno">A missão da lavanderia será notificada pelo app (Art. 18). Em caso de vazamento, seque o piso (Art. 17).</p>`, {
    ok: "Enviar",
    onOk: async (f) => {
      const desc = f.get("desc").trim();
      if (desc.length < 5) throw new Error("Descreva o problema.");
      await addDoc(collection(db, "ocorrencias"), {
        equipamentoId: eq.id, equipamentoNome: eq.nome, descricao: desc,
        uid: S.user.uid, nome: eu().nome, criadoEm: serverTimestamp(), resolvida: false,
      });
      if (livre && f.get("baixar")) await updateDoc(doc(db, "equipamentos", eq.id), { status: "manutencao", uso: null });
      registrar("defeito", `${eq.nome}: ${desc}`);
      toast("Problema registrado. Obrigado!");
    },
  });
}

async function acaoFimManutencao(eqId) {
  const eq = S.equipamentos.find((e) => e.id === eqId);
  abrirModal(`Liberar ${esc(eq.nome)}`, `<p>O equipamento voltou a funcionar e pode ser usado?</p>`, {
    ok: "Liberar para uso",
    onOk: async () => {
      await updateDoc(doc(db, "equipamentos", eq.id), { status: "livre", uso: null, motivo: null });
      registrar("manutencao", `${eq.nome} liberado da manutenção`);
    },
  });
}

// ---------------------------------------------------------------- tela: caixas
function telaCaixas() {
  if (!S.caixas.length) return `<div class="vazio">Nenhuma caixa cadastrada.</div>`;
  const agora = new Date();
  const fila = filaSecadora();
  const secas = S.caixas.filter((c) => c.estado === "seca")
    .sort((a, b) => (toDate(a.registradoEm) || 0) - (toDate(b.registradoEm) || 0));
  const vazias = S.caixas.filter((c) => c.estado === "vazia");
  const linha = (c, i, tipo) => {
    const reg = toDate(c.registradoEm);
    const min = reg ? minutosEntre(reg, agora) : 0;
    const vencida = tipo === "seca" && min > PRAZO_CAIXA_SECA_HORAS * 60;
    const meu = c.dono?.uid === S.user.uid;
    return `<li class="${vencida ? "vencida" : ""}">
      <span class="cx-num">Cx ${c.numero}</span>
      <span class="cx-info"><b>${esc(c.dono?.nome)}</b>${meu ? " (você)" : ""}<br>
        <small>${fmtDataHora(reg)} · há ${duracao(min)}${vencida ? " · <b>prazo de 12h vencido</b>" : ""}${tipo === "molhada" ? ` · ${i + 1}º da fila` : ""}</small></span>
      <span class="cx-botoes">
        ${meu || isStaff() ? `<button class="btn pequeno" data-acao="retirarCaixa" data-id="${c.id}">Retirei</button>` : ""}
        ${tipo === "seca" && isStaff() && vencida ? `<button class="btn pequeno perigo" data-acao="ensacar" data-id="${c.id}">Ensacar</button>` : ""}
      </span></li>`;
  };
  return `
    <section><h2>Fila da secadora — roupas molhadas</h2>
      ${fila.length ? `<ol class="caixas">${fila.map((c, i) => linha(c, i, "molhada")).join("")}</ol>` : `<p class="vazio">Fila vazia.</p>`}
      <p class="pequeno">Para secar roupas da fila, use “Usar” numa secadora livre e escolha a caixa.</p>
    </section>
    <section><h2>Roupas secas</h2>
      ${secas.length ? `<ul class="caixas">${secas.map((c, i) => linha(c, i, "seca")).join("")}</ul>` : `<p class="vazio">Nenhuma caixa com roupas secas.</p>`}
      <p class="pequeno">Retire em até ${PRAZO_CAIXA_SECA_HORAS}h após o registro (Art. 14).</p>
    </section>
    <section><h2>Caixas vazias (${vazias.length})</h2>
      <div class="chips">${vazias.map((c) => `<button class="chip" data-acao="registrarCaixa" data-id="${c.id}">Cx ${c.numero}</button>`).join("") || `<span class="erro-txt">Todas as caixas estão ocupadas — avise a missão (Art. 15, § 2º).</span>`}</div>
      <p class="pequeno">Toque numa caixa vazia para registrar roupas nela.</p>
    </section>`;
}

function opcoesUsuarios(selecionado) {
  return S.usuarios.filter((u) => statusDe(u) === "aprovado").map((u) => `<option value="${u.id}" ${u.id === selecionado ? "selected" : ""}>${esc(u.nome)}</option>`).join("");
}

function acaoRegistrarCaixa(cxId) {
  const cx = S.caixas.find((c) => c.id === cxId);
  abrirModal(`Registrar Cx ${cx.numero}`, `
    <fieldset><legend>Tipo</legend>
      <label class="radio"><input type="radio" name="estado" value="seca" checked><span>Roupas secas</span></label>
      <label class="radio"><input type="radio" name="estado" value="molhada"><span>Roupas molhadas (entra na fila da secadora)</span></label>
    </fieldset>
    <label>Dono das roupas<select name="dono">${opcoesUsuarios(S.user.uid)}</select></label>`, {
    ok: "Registrar",
    onOk: async (f) => {
      const u = S.usuarios.find((x) => x.id === f.get("dono")) || { id: S.user.uid, nome: eu().nome };
      const ref = doc(db, "caixas", cx.id);
      await runTransaction(db, async (tx) => {
        const d = (await tx.get(ref)).data();
        if (d?.estado !== "vazia") throw new Error("Essa caixa acabou de ser ocupada.");
        tx.update(ref, {
          estado: f.get("estado"), dono: { uid: u.id, nome: u.nome },
          registradoEm: serverTimestamp(), registradoPor: S.user.uid, registradoPorNome: eu().nome,
        });
      });
      registrar("caixa", `Cx ${cx.numero}: ${u.nome} (${f.get("estado")}) registrada por ${eu().nome}`);
      toast(`Cx ${cx.numero} registrada.`);
    },
  });
}

function acaoRetirarCaixa(cxId, _b, ensacar = false) {
  const cx = S.caixas.find((c) => c.id === cxId);
  abrirModal(ensacar ? `Ensacar roupas da Cx ${cx.numero}` : `Retirar roupas da Cx ${cx.numero}`,
    ensacar ? `<p>Prazo de ${PRAZO_CAIXA_SECA_HORAS}h vencido. Coloque as roupas de <b>${esc(cx.dono?.nome)}</b> em saco plástico identificado e deixe no balcão (Art. 14, parágrafo único).</p>`
            : `<p>Confirma que as roupas de <b>${esc(cx.dono?.nome)}</b> foram retiradas da Cx ${cx.numero}?</p>`, {
    ok: ensacar ? "Ensacado" : "Confirmar",
    perigo: ensacar,
    onOk: async () => {
      await updateDoc(doc(db, "caixas", cx.id), {
        estado: "vazia", dono: null, registradoEm: null, registradoPor: S.user.uid, registradoPorNome: eu().nome,
      });
      registrar(ensacar ? "ensacado" : "caixa", `Cx ${cx.numero} (${cx.dono?.nome}) ${ensacar ? "ensacada" : "retirada"} por ${eu().nome}`);
    },
  });
}

// ---------------------------------------------------------------- tela: meus usos
function telaMeus() {
  const dia = hoje();
  const cotas = Object.entries(COTAS).map(([k, nome]) => {
    const usado = S.meusUsos.some((u) => u.id === `${dia}_${k}_${S.user.uid}`);
    return `<div class="cota ${usado ? "usada" : ""}"><span>${nome}</span><b>${usado ? "Usada" : "Disponível"}</b></div>`;
  }).join("");
  const minhasCaixas = S.caixas.filter((c) => c.dono?.uid === S.user.uid && c.estado !== "vazia");
  const usos = S.meusUsos.slice(0, 40);
  return `
    <section><h2>Minhas cotas de hoje</h2><div class="cotas">${cotas}</div>
      <p class="pequeno">1 utilização por dia de cada tipo (Art. 4º). O dia vai de 0h00 às 23h59.</p></section>
    ${minhasCaixas.length ? `<section><h2>Minhas caixas</h2><ul class="lista">${minhasCaixas.map((c) =>
      `<li>Cx ${c.numero} — ${c.estado === "seca" ? "roupas secas" : "roupas molhadas (na fila)"} · ${fmtDataHora(toDate(c.registradoEm))}</li>`).join("")}</ul></section>` : ""}
    <section><h2>Histórico</h2>
      ${usos.length ? `<ul class="lista">${usos.map((u) => {
        const i = toDate(u.inicio), f = toDate(u.fim);
        return `<li><b>${esc(u.equipamentoNome)}</b> · ${fmtData(i)} ${fmtHora(i)} às ${fmtHora(f)}${u.estendido ? " (estendido)" : ""}
          ${u.realizadoPor !== u.uid ? `<br><small>colocado por ${esc(u.realizadoPorNome)}</small>` : ""}</li>`;
      }).join("")}</ul>` : `<p class="vazio">Nenhum uso registrado.</p>`}
    </section>`;
}

// ---------------------------------------------------------------- tela: normas
function telaNormas() {
  return `
    <section class="normas"><h2>Resumo das normas (V10 — nov/2026)</h2>
      <ol>
        <li><b>Cota diária:</b> 1 uso por dia da máquina de lavar, 1 da secadora, 1 do tanquinho e 1 da secadora Mueller (Art. 4º). Dia = 0h00 às 23h59, inclusive madrugada.</li>
        <li><b>Registro obrigatório</b> de todo uso de máquina, secadora, tanquinho, Mueller e caixa — agora feito por este app (Art. 6º e 24).</li>
        <li><b>Proibido</b> colocar nas máquinas: ${ITENS_PROIBIDOS.join("; ").toLowerCase()} (Art. 5º).</li>
        <li><b>Tempo de secagem:</b> até 50 min (roupas leves) ou 180 min (pesadas/cobertores). Pode estender <b>uma vez</b>: +50 min cobertores, +30 min demais, com justificativa (Art. 7º e 8º).</li>
        <li><b>Filtro da secadora:</b> limpeza obrigatória por quem retira as roupas (Art. 9º).</li>
        <li><b>Roupas de outra pessoa</b> só saem da secadora após o horário de fim, verificando se estão secas (Art. 10).</li>
        <li><b>Mueller:</b> até 4 pares de tênis/coturnos, máx. 8 kg, até 90 min, sem apoiar no fundo plástico (Art. 11).</li>
        <li><b>Ordem de chegada</b> para todos os equipamentos; a <b>fila de roupas molhadas</b> tem prioridade na secadora (Art. 12 e 13).</li>
        <li>Pode-se furar a fila só se a roupa da fila espera há mais de 10 min sem o dono colocá-la para secar, ou se a lavagem de outro terminou há mais de 10 min sem retirada (Art. 13, § 3º).</li>
        <li><b>Caixas de roupas secas:</b> retirar em até 12h; depois, as roupas vão para saco plástico no balcão (Art. 14).</li>
        <li>Não retire caixas nem vaporizadores da lavanderia; mantenha o local organizado e seque o piso em caso de vazamento (Art. 16 e 17).</li>
        <li><b>Defeitos:</b> informe pelo app (botão ⚠️) e sinalize o equipamento como baixado. Não use equipamento em manutenção (Art. 18 e 19).</li>
        <li>Descumprimentos são anotados e apreciados pelo Sistema Disciplinar Especial (Art. 21 e 22).</li>
      </ol>
      <p class="pequeno">Este é um resumo. Vale o texto integral das Normas de Utilização da Lavanderia.</p>
    </section>`;
}

// ---------------------------------------------------------------- sair
function confirmarSair() {
  abrirModal("Sair da conta", `<p>Deseja sair da sua conta neste aparelho?</p>`, {
    ok: "Sair",
    onOk: async () => { await signOut(auth); },
  });
}

// ---------------------------------------------------------------- gestão (missão / admin)
function iniciarGestao() {
  pararGestao();
  const atualiza = () => { if (S.tab === "gestao") render(); };
  S.unsubGestao.push(onSnapshot(query(collection(db, "ocorrencias"), where("resolvida", "==", false)), (s) => {
    S.gestao.ocorrencias = s.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (toDate(b.criadoEm) || 0) - (toDate(a.criadoEm) || 0));
    atualiza();
  }));
  S.unsubGestao.push(onSnapshot(query(collection(db, "usos"), where("dia", "==", hoje())), (s) => {
    S.gestao.usosHoje = s.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (toDate(b.inicio) || 0) - (toDate(a.inicio) || 0));
    atualiza();
  }));
  S.unsubGestao.push(onSnapshot(query(collection(db, "historico"), orderBy("em", "desc"), limit(100)), (s) => {
    S.gestao.historico = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    atualiza();
  }));
}

function telaGestao() {
  const g = S.gestao;
  const manut = S.equipamentos.filter((e) => e.status === "manutencao");
  return `
    <section><h2>Ocorrências abertas (${g.ocorrencias.length})</h2>
      ${g.ocorrencias.length ? `<ul class="lista">${g.ocorrencias.map((o) => `
        <li><b>${esc(o.equipamentoNome)}</b> — ${esc(o.descricao)}<br>
          <small>${esc(o.nome)} · ${fmtDataHora(toDate(o.criadoEm))}</small>
          <div><button class="btn pequeno" data-acao="resolverOcorrencia" data-id="${o.id}">Marcar como resolvida</button></div></li>`).join("")}</ul>`
        : `<p class="vazio">Nenhuma ocorrência aberta.</p>`}
    </section>
    <section><h2>Em manutenção (${manut.length})</h2>
      ${manut.length ? `<div class="chips">${manut.map((e) => `<button class="chip" data-acao="fimManutencao" data-id="${e.id}">${esc(e.nome)} — liberar</button>`).join("")}</div>` : `<p class="vazio">Nenhum equipamento em manutenção.</p>`}
    </section>
    <section><h2>Usos de hoje (${g.usosHoje.length})</h2>
      ${g.usosHoje.length ? `<table class="tabela"><thead><tr><th>Equip.</th><th>Usuário</th><th>Horário</th><th></th></tr></thead><tbody>
        ${g.usosHoje.map((u) => `<tr><td>${esc(u.equipamentoNome)}</td><td>${esc(u.nome)}${u.realizadoPor !== u.uid ? `<br><small>por ${esc(u.realizadoPorNome)}</small>` : ""}</td>
          <td>${fmtHora(toDate(u.inicio))}–${fmtHora(toDate(u.fim))}${u.estendido ? "*" : ""}</td>
          <td><button class="btn pequeno fantasma" data-acao="excluirUso" data-id="${u.id}" title="Excluir registro (libera a cota)">Excluir</button></td></tr>`).join("")}
      </tbody></table><p class="pequeno">* estendido. O botão Excluir apaga o registro e devolve a cota ao usuário (use para corrigir erros).</p>` : `<p class="vazio">Nenhum uso hoje.</p>`}
    </section>
    <section><h2>Histórico recente</h2>
      ${g.historico.length ? `<ul class="lista historico">${g.historico.map((h) => `<li><small>${fmtDataHora(toDate(h.em))}</small> ${esc(h.detalhe)}</li>`).join("")}</ul>` : `<p class="vazio">Sem registros.</p>`}
    </section>
    ${isAdmin() ? `
    <section><h2>Configuração</h2>
      <p>${S.equipamentos.length} equipamentos · ${S.caixas.length} caixas</p>
      <div class="chips">
        <button class="btn" data-acao="inicializar">Criar equipamentos/caixas que faltam</button>
        <button class="btn" data-acao="addCaixa">+ Adicionar caixa</button>
        <button class="btn" data-acao="remCaixa">− Remover última caixa</button>
        <button class="btn" data-acao="addEquip">+ Adicionar equipamento</button>
      </div>
    </section>` : ""}`;
}

// ---------------------------------------------------------------- acessos (aprovação de cadastros)
const normalizar = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const guerraDe = (u) => normalizar(u.nomeGuerra || String(u.nome || "").replace(/^cadete\s+/i, ""));

// outros cadastros (não recusados) com o mesmo nome de guerra
function possiveisDuplicados(u) {
  const g = guerraDe(u);
  return S.usuarios.filter((x) => x.id !== u.id && statusDe(x) !== "recusado" && guerraDe(x) === g);
}

function telaAcessos() {
  const pendentes = S.usuarios.filter((u) => statusDe(u) === "pendente")
    .sort((a, b) => (toDate(a.criadoEm) || 0) - (toDate(b.criadoEm) || 0));
  const ativos = S.usuarios.filter((u) => statusDe(u) === "aprovado");
  // recusados não ficam listados: o cadete precisa solicitar de novo pelo app
  const inativos = S.usuarios.filter((u) => statusDe(u) === "bloqueado");
  const ehSuper = (u) => u.email?.toLowerCase() === SUPER_ADMIN_EMAIL;
  const seletorPapel = (u) => ehSuper(u) || !isAdmin()
    ? PAPEIS[u.papel] || "-"
    : `<select data-papel="${u.id}">${Object.entries(PAPEIS).map(([k, v]) => `<option value="${k}" ${u.papel === k ? "selected" : ""}>${v}</option>`).join("")}</select>`;
  const podeBloquear = (u) => !ehSuper(u) && u.id !== S.user.uid && (isAdmin() || u.papel === "usuario");

  return `
    <section><h2>Aguardando aprovação (${pendentes.length})</h2>
      ${pendentes.length ? `<ul class="lista">${pendentes.map((u) => {
        const dup = possiveisDuplicados(u);
        return `<li>
          <b>${esc(u.nome)}</b><br><small>${esc(u.email)} · cadastrado em ${fmtDataHora(toDate(u.criadoEm))}</small>
          ${dup.length ? `<p class="aviso pequeno">Possível duplicidade: já existe ${dup.map((d) => `<b>${esc(d.nome)}</b> (${esc(d.email)}, ${STATUS_TXT[statusDe(d)].toLowerCase()})`).join(", ")}.</p>` : ""}
          <div class="chips">
            <button class="btn primario pequeno" data-acao="aprovarUsuario" data-id="${u.id}">Aprovar</button>
            <button class="btn pequeno" data-acao="recusarUsuario" data-id="${u.id}">Recusar</button>
          </div></li>`;
      }).join("")}</ul>` : `<p class="vazio">Nenhum cadastro aguardando aprovação.</p>`}
    </section>
    <section><h2>Usuários ativos (${ativos.length})</h2>
      <input id="busca-usuarios" type="search" placeholder="Buscar por nome ou e-mail">
      <table class="tabela"><thead><tr><th>Nome</th><th>Perfil</th><th></th></tr></thead><tbody>
        ${ativos.map((u) => `<tr data-busca="${esc(normalizar(`${u.nome} ${u.email}`))}">
          <td>${esc(u.nome)}<br><small>${esc(u.email)}</small></td>
          <td>${seletorPapel(u)}</td>
          <td>${podeBloquear(u) ? `<button class="btn pequeno" data-acao="bloquearUsuario" data-id="${u.id}">Bloquear</button>` : ""}</td></tr>`).join("")}
      </tbody></table>
    </section>
    ${inativos.length ? `
    <section><h2>Bloqueados (${inativos.length})</h2>
      <ul class="lista">${inativos.map((u) => `<li>
        <b>${esc(u.nome)}</b> — ${STATUS_TXT[statusDe(u)]}<br><small>${esc(u.email)}${u.avaliadoPorNome ? ` · por ${esc(u.avaliadoPorNome)}` : ""}${u.motivo ? ` · ${esc(u.motivo)}` : ""}</small>
        ${isAdmin() || u.papel === "usuario" ? `<div><button class="btn pequeno" data-acao="reativarUsuario" data-id="${u.id}">Aprovar / reativar</button></div>` : ""}
      </li>`).join("")}</ul>
    </section>` : ""}
    <p class="pequeno">Novos cadastros só conseguem usar o app depois de aprovados. Cadastros recusados somem desta lista; o cadete vê a recusa ao entrar e pode solicitar novamente.</p>`;
}

async function mudarStatusUsuario(uid, status, motivo = "") {
  const u = S.usuarios.find((x) => x.id === uid);
  await updateDoc(doc(db, "users", uid), {
    status, motivo, avaliadoPor: S.user.uid, avaliadoPorNome: eu().nome, avaliadoEm: serverTimestamp(),
  });
  registrar("acesso", `${u?.nome} (${u?.email}): ${STATUS_TXT[status].toLowerCase()} por ${eu().nome}${motivo ? ` — ${motivo}` : ""}`);
}

function acaoAprovarUsuario(uid) {
  const u = S.usuarios.find((x) => x.id === uid);
  const dup = possiveisDuplicados(u);
  abrirModal("Aprovar cadastro", `
    <p>Aprovar <b>${esc(u.nome)}</b> (${esc(u.email)})?</p>
    ${dup.length ? `<p class="aviso pequeno">Atenção: já existe ${dup.map((d) => `<b>${esc(d.nome)}</b> (${esc(d.email)})`).join(", ")}. Confira se não é a mesma pessoa.</p>` : ""}`, {
    ok: "Aprovar",
    onOk: async () => { await mudarStatusUsuario(uid, "aprovado"); toast(`${u.nome} aprovado.`); },
  });
}

function acaoRecusarUsuario(uid, _b, status = "recusado") {
  const u = S.usuarios.find((x) => x.id === uid);
  const bloquear = status === "bloqueado";
  abrirModal(bloquear ? "Bloquear acesso" : "Recusar cadastro", `
    <p>${bloquear ? "Bloquear o acesso de" : "Recusar o cadastro de"} <b>${esc(u.nome)}</b> (${esc(u.email)})?</p>
    <label>Motivo (opcional)<input name="motivo" maxlength="120" placeholder="${bloquear ? "Ex.: desligado do curso" : "Ex.: cadastro duplicado"}"></label>`, {
    ok: bloquear ? "Bloquear" : "Recusar", perigo: true,
    onOk: async (f) => { await mudarStatusUsuario(uid, status, (f.get("motivo") || "").trim()); },
  });
}

async function acaoReativarUsuario(uid) {
  const u = S.usuarios.find((x) => x.id === uid);
  abrirModal("Aprovar / reativar", `<p>Liberar o acesso de <b>${esc(u.nome)}</b> (${esc(u.email)})?</p>`, {
    ok: "Liberar acesso",
    onOk: async () => { await mudarStatusUsuario(uid, "aprovado"); toast(`${u.nome} liberado.`); },
  });
}

async function alterarPapel(uid, papel) {
  try {
    await updateDoc(doc(db, "users", uid), { papel });
    const u = S.usuarios.find((x) => x.id === uid);
    registrar("papel", `${u?.nome} agora é ${PAPEIS[papel]}`);
    toast("Perfil alterado.");
  } catch (e) { toast(erroAmigavel(e), "erro"); }
}

// Na primeira abertura pelo administrador, cria sozinho os equipamentos e caixas
// previstos nas normas, se o banco ainda estiver vazio.
let estruturaVerificada = false;
async function autoCriarEstrutura(carregou) {
  if (estruturaVerificada || !carregou.eq || !carregou.cx || !isAdmin()) return;
  estruturaVerificada = true;
  if (S.equipamentos.length && S.caixas.length) return;
  try {
    await criarEstrutura(S.caixas.length ? 0 : NUM_CAIXAS_PADRAO);
    toast("Equipamentos e caixas da lavanderia criados.");
  } catch (e) {
    console.error(e);
    toast(`Não foi possível criar os equipamentos: ${erroAmigavel(e)}`, "erro");
  }
}

async function criarEstrutura(qtdCaixas) {
  const batch = writeBatch(db);
  const existentes = new Set(S.equipamentos.map((e) => e.id));
  const novos = EQUIPAMENTOS_INICIAIS.filter((e) => !existentes.has(e.id));
  novos.forEach((e) =>
    batch.set(doc(db, "equipamentos", e.id), { nome: e.nome, tipo: e.tipo, ordem: e.ordem, status: "livre", uso: null }));
  for (let i = 1; i <= qtdCaixas; i++) {
    batch.set(doc(db, "caixas", `cx${pad(i)}`), { numero: i, estado: "vazia", dono: null, registradoEm: null });
  }
  await batch.commit();
  registrar("config", `Estrutura criada: ${novos.map((e) => e.nome).join(", ") || "nenhum equipamento novo"}${qtdCaixas ? `; ${qtdCaixas} caixas` : ""}`);
}

async function acaoInicializar() {
  const n = S.caixas.length ? 0 : NUM_CAIXAS_PADRAO;
  abrirModal("Criar estrutura inicial", `
    <p>Cria os equipamentos que ainda não existem (M1–M5, S1–S6, Tanquinho, Mueller)${n ? ` e as caixas` : ""}.</p>
    ${n ? `<label>Quantidade de caixas<input name="n" type="number" min="1" max="200" value="${n}"></label>` : ""}`, {
    ok: "Criar",
    onOk: async (f) => {
      await criarEstrutura(n ? parseInt(f.get("n"), 10) || NUM_CAIXAS_PADRAO : 0);
      toast("Estrutura criada.");
    },
  });
}

async function acaoAddCaixa() {
  const prox = Math.max(0, ...S.caixas.map((c) => c.numero || 0)) + 1;
  await setDoc(doc(db, "caixas", `cx${pad(prox)}`), { numero: prox, estado: "vazia", dono: null, registradoEm: null });
  registrar("config", `Caixa ${prox} adicionada`);
  toast(`Caixa ${prox} adicionada.`);
}

async function acaoRemCaixa() {
  const ultima = [...S.caixas].sort((a, b) => b.numero - a.numero)[0];
  if (!ultima) return toast("Não há caixas.", "erro");
  if (ultima.estado !== "vazia") return toast(`A Cx ${ultima.numero} está ocupada. Esvazie antes de remover.`, "erro");
  abrirModal(`Remover Cx ${ultima.numero}`, `<p>A caixa ${ultima.numero} deixará de aparecer no app.</p>`, {
    ok: "Remover", perigo: true,
    onOk: async () => {
      await deleteDoc(doc(db, "caixas", ultima.id));
      registrar("config", `Caixa ${ultima.numero} removida`);
    },
  });
}

function acaoAddEquip() {
  abrirModal("Adicionar equipamento", `
    <label>Identificação<input name="nome" required maxlength="20" placeholder="Ex.: M6"></label>
    <label>Tipo<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t.nome}</option>`).join("")}</select></label>`, {
    ok: "Adicionar",
    onOk: async (f) => {
      const nome = f.get("nome").trim();
      const id = nome.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!id) throw new Error("Informe a identificação.");
      if (S.equipamentos.some((e) => e.id === id)) throw new Error("Já existe um equipamento com esse nome.");
      const ordem = Math.max(0, ...S.equipamentos.map((e) => e.ordem || 0)) + 1;
      await setDoc(doc(db, "equipamentos", id), { nome, tipo: f.get("tipo"), ordem, status: "livre", uso: null });
      registrar("config", `Equipamento ${nome} adicionado`);
    },
  });
}

function acaoResolverOcorrencia(id) {
  const o = S.gestao.ocorrencias.find((x) => x.id === id);
  const eq = S.equipamentos.find((e) => e.id === o.equipamentoId);
  abrirModal("Resolver ocorrência", `
    <p><b>${esc(o.equipamentoNome)}</b> — ${esc(o.descricao)}</p>
    <label>Observação (opcional)<input name="obs" maxlength="200"></label>
    ${eq?.status === "manutencao" ? `<label class="check"><input type="checkbox" name="liberar" checked> Liberar ${esc(eq.nome)} para uso</label>` : ""}`, {
    ok: "Resolver",
    onOk: async (f) => {
      await updateDoc(doc(db, "ocorrencias", id), {
        resolvida: true, resolvidaEm: serverTimestamp(), resolvidaPor: eu().nome, obs: f.get("obs") || "",
      });
      if (f.get("liberar")) await updateDoc(doc(db, "equipamentos", eq.id), { status: "livre", uso: null, motivo: null });
      registrar("ocorrencia", `Ocorrência em ${o.equipamentoNome} resolvida`);
    },
  });
}

function acaoExcluirUso(id) {
  const u = S.gestao.usosHoje.find((x) => x.id === id);
  const emUso = S.equipamentos.find((e) => e.uso?.usoId === id);
  abrirModal("Excluir registro de uso", `
    <p>Excluir o uso de <b>${esc(u.equipamentoNome)}</b> por <b>${esc(u.nome)}</b>? A cota do dia volta a ficar disponível para ele.</p>
    ${emUso ? `<p class="pequeno">${esc(emUso.nome)} também será marcada como livre.</p>` : ""}`, {
    ok: "Excluir", perigo: true,
    onOk: async () => {
      const batch = writeBatch(db);
      batch.delete(doc(db, "usos", id));
      if (emUso) batch.update(doc(db, "equipamentos", emUso.id), { status: "livre", uso: null });
      await batch.commit();
      registrar("correcao", `Uso ${u.equipamentoNome} de ${u.nome} excluído`);
    },
  });
}

const ACOES = {
  usar: acaoUsar,
  liberar: acaoLiberar,
  estender: acaoEstender,
  defeito: acaoDefeito,
  fimManutencao: acaoFimManutencao,
  irCaixas: () => { S.tab = "caixas"; render(); },
  registrarCaixa: acaoRegistrarCaixa,
  retirarCaixa: (id) => acaoRetirarCaixa(id),
  ensacar: (id) => acaoRetirarCaixa(id, null, true),
  inicializar: acaoInicializar,
  addCaixa: acaoAddCaixa,
  aprovarUsuario: acaoAprovarUsuario,
  recusarUsuario: (id) => acaoRecusarUsuario(id, null, "recusado"),
  bloquearUsuario: (id) => acaoRecusarUsuario(id, null, "bloqueado"),
  reativarUsuario: acaoReativarUsuario,
  remCaixa: acaoRemCaixa,
  addEquip: acaoAddEquip,
  resolverOcorrencia: acaoResolverOcorrencia,
  excluirUso: acaoExcluirUso,
};

// links <a data-acao> não devem navegar
document.addEventListener("click", (ev) => {
  const a = ev.target.closest("a[data-acao]");
  if (a) ev.preventDefault();
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
