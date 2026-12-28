'use strict';
/* CAMPANHA CONECTA — SPA (state + render + delegacao por data-acao). */

const S = { usuario: null, aba: 'painel', cofre: false, dados: {}, mapa: null, mapaTimer: null, geoWatch: null };
// Módulos adicionais (análise, plataforma, apuração) registram aqui as suas
// abas, telas e ações — o núcleo do app não precisa conhecer cada um.
const EXT = window.CCExt = window.CCExt || { abas: [], telas: {}, acoes: {}, mudancas: {} };
// Arquivos da base oficial do TSE (no servidor passam pelo login; na demonstração são estáticos).
const tseCache = new Map();
function tse(rel) {
  if (!tseCache.has(rel)) {
    const url = (window.CC_TSE_BASE || '/api/tse/') + rel;
    tseCache.set(rel, fetch(url, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw Object.assign(new Error('tse'), { status: r.status }); return r.json(); })
      .catch((e) => { tseCache.delete(rel); throw e; }));
  }
  return tseCache.get(rel);
}

// -------- utils --------
const el = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function quando(iso) {
  if (!iso) return '';
  const d = new Date(iso), ag = Date.now() - d.getTime(), min = Math.floor(ag / 60000);
  if (min < 1) return 'agora'; if (min < 60) return min + ' min';
  const h = Math.floor(min / 60); if (h < 24) return h + 'h';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
async function api(path, opts) {
  opts = opts || {};
  // Demonstração: o "servidor" é simulado no navegador (demo/api-demo.js).
  if (window.API_DEMO) return window.API_DEMO(path, opts);
  const cfg = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opts.body instanceof FormData) cfg.body = opts.body;
  else if (opts.body) { cfg.headers['Content-Type'] = 'application/json'; cfg.body = JSON.stringify(opts.body); }
  const r = await fetch(path, cfg);
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw Object.assign(new Error('http'), { status: r.status, dados: j });
  return j;
}
let toastTimer;
function toast(msg) {
  const t = el('toast'); t.textContent = msg; t.classList.add('ver');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('ver'), 2600);
}
function abrirFolha(html) { el('folha').innerHTML = html; el('overlay').classList.add('ativo'); }
function fecharFolha() { el('overlay').classList.remove('ativo'); el('folha').innerHTML = ''; if (typeof radarAtivo === 'function') radarAtivo(); (EXT.aoFecharFolha || []).forEach((f) => { try { f(); } catch (e) {} }); }
const nivel = { colaborador: 1, coordenador: 2, mediador: 3, master: 4 };
const podeVer = (min) => nivel[(S.usuario || {}).papel] >= nivel[min];

const CATS = [['geral', 'Geral'], ['saude', 'Saúde'], ['iluminacao', 'Iluminação'],
  ['demanda', 'Demanda de eleitor'], ['evento', 'Evento'], ['imprensa', 'Imprensa'],
  ['transporte', 'Transporte'], ['interno', 'Problema interno']];
const catNome = (c) => (CATS.find((x) => x[0] === c) || [c, c])[1];
const PRIOS = [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta'], ['urgente', 'Urgente']];
const STATUS = { aberta: 'Aberta', em_andamento: 'Em andamento', resolvida: 'Resolvida' };

// ============================================================
//                     ENTRADA (login/registro)
// ============================================================
// Dois endereços: o mesmo app se apresenta como "console do master" ou
// "app do apoiador" conforme o subdomínio (master./admin. ou app./apoiador.),
// o caminho (/master, /apoiador) ou ?modo=. O papel real é sempre validado no
// servidor pelo login — os endereços são só a porta de entrada.
const MODO = (function () {
  if (window.CC_MODO) return window.CC_MODO; // demonstração: cada página fixa o seu modo
  try {
    const q = new URLSearchParams(location.search).get('modo');
    if (q === 'master' || q === 'apoiador') return q;
    const p = location.pathname.replace(/\/+$/, '');
    if (/\/master$/.test(p)) return 'master';
    if (/\/apoiador$/.test(p)) return 'apoiador';
    const h = location.hostname;
    if (/^(master|admin)\./.test(h)) return 'master';
    if (/^(app|apoiador)\./.test(h)) return 'apoiador';
  } catch (e) {}
  return 'auto';
})();
const subMarca = () => MODO === 'master' ? 'Console do master' : MODO === 'apoiador' ? 'App do apoiador' : 'Acesso restrito à equipe autorizada';

let modoEntrada = 'login';
let credTmp = null; // guarda {email,senha} durante o passo do código 2FA
function telaEntrada(msg, erro) {
  const marca = `<div class="marca"><div class="selo">CC</div>
    <div><h1>Campanha Conecta</h1><p>${esc(subMarca())}</p></div></div>`;
  const caixa = msg ? `<div class="aviso-caixa ${erro ? 'erro' : ''}">${esc(msg)}</div>` : '';
  let form;
  if (modoEntrada === '2fa') {
    form = `${caixa}
      <div class="campo"><label>Código de verificação (2FA)</label>
        <input id="e-codigo" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" maxlength="6" style="letter-spacing:.3em;text-align:center;font-size:1.2rem"></div>
      <button class="btn btn-primario btn-bloco" data-acao="login">Confirmar</button>
      <div class="link-troca"><button data-acao="ir-login">Voltar</button></div>`;
  } else if (modoEntrada === 'login') {
    form = `${caixa}
      <div class="campo"><label>E-mail</label><input id="e-email" type="email" autocomplete="username" placeholder="voce@campanha"></div>
      <div class="campo"><label>Senha</label><input id="e-senha" type="password" autocomplete="current-password" placeholder="••••••••"></div>
      <button class="btn btn-primario btn-bloco" data-acao="login">Entrar</button>
      ${MODO === 'master' ? '' : `<div class="link-troca">Recebeu um convite? <button data-acao="ir-registro">Criar acesso</button></div>`}
      ${window.CC_DEMO_ENTRADA ? window.CC_DEMO_ENTRADA() : ''}`;
  } else {
    form = `${caixa}
      <div class="campo"><label>Código de convite</label><input id="r-convite" placeholder="Ex.: CAMPANHA1" style="text-transform:uppercase"></div>
      <div class="campo"><label>Nome completo</label><input id="r-nome"></div>
      <div class="campo"><label>E-mail</label><input id="r-email" type="email"></div>
      <div class="campo"><label>Telefone / WhatsApp</label><input id="r-tel" inputmode="tel"></div>
      <div class="campo"><label>Senha (mín. 8 caracteres)</label><input id="r-senha" type="password"></div>
      <button class="btn btn-primario btn-bloco" data-acao="registrar">Solicitar acesso</button>
      <div class="link-troca">Já tem acesso? <button data-acao="ir-login">Entrar</button></div>`;
  }
  el('entrada').innerHTML = `<div class="cartao-entrada">${marca}${form}</div>`;
  el('entrada').style.display = 'grid';
  el('app').classList.remove('ativo');
}

async function fazerLogin() {
  let email, senha, codigo;
  if (modoEntrada === '2fa') { email = credTmp.email; senha = credTmp.senha; codigo = el('e-codigo').value.trim(); }
  else { email = el('e-email').value.trim(); senha = el('e-senha').value; }
  if (!email || !senha) return toast('Preencha e-mail e senha.');
  try {
    const r = await api('/api/login', { method: 'POST', body: { email, senha, codigo } });
    S.usuario = r.usuario; credTmp = null; modoEntrada = 'login'; entrarNoApp();
  } catch (e) {
    const err = e.dados && e.dados.erro;
    if (err === '2fa_necessario') { credTmp = { email, senha }; modoEntrada = '2fa'; return telaEntrada('Digite o código do seu app autenticador.', false); }
    if (err === '2fa_invalido') { credTmp = { email, senha }; modoEntrada = '2fa'; return telaEntrada('Código inválido. Tente de novo.', true); }
    const m = { credenciais: 'E-mail ou senha incorretos.', pendente: 'Seu acesso ainda não foi aprovado pelo mediador.',
      inativo: 'Conta desativada. Fale com a coordenação.', muitas_tentativas: 'Muitas tentativas. Aguarde 5 minutos.',
      cofre_ativo: 'Sistema em modo de emergência. Só o master pode entrar agora.' };
    modoEntrada = 'login'; telaEntrada(m[err] || 'Não foi possível entrar.', true);
  }
}

// ---- Minha conta: trocar senha + 2FA ----
function folhaConta() {
  const u = S.usuario;
  abrirFolha(`
    <div class="folha-topo"><h4>Minha conta</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <p class="mut">${esc(u.nome)} · ${esc(u.email)} · <b>${esc(u.papel)}</b></p>
    <h4 style="font-size:1rem;margin:1.1rem 0 .5rem">🔑 Trocar senha</h4>
    <div class="campo"><label>Senha atual</label><input id="s-atual" type="password"></div>
    <div class="campo"><label>Nova senha (mín. 8)</label><input id="s-nova" type="password"></div>
    <button class="btn btn-primario btn-bloco" data-acao="salvar-senha">Salvar nova senha</button>
    <hr style="border:none;border-top:1px solid var(--linha);margin:1.2rem 0">
    <h4 style="font-size:1rem;margin:0 0 .5rem">🛡️ Verificação em duas etapas (2FA)</h4>
    ${u.duas_etapas
      ? `<p class="mut">2FA está <b>ativa</b> nesta conta. ✅</p>
         <div class="campo"><label>Código atual (para desativar)</label><input id="d-codigo" inputmode="numeric" placeholder="000000"></div>
         <button class="btn btn-fantasma btn-bloco" data-acao="2fa-desativar">Desativar 2FA</button>`
      : `<p class="mut">Proteja a conta com um app autenticador (Google Authenticator, Authy, Microsoft Authenticator). Recomendado para o master.</p>
         <button class="btn btn-acento btn-bloco" data-acao="2fa-iniciar">Ativar 2FA</button>`}`);
}
async function salvarSenha() {
  const atual = el('s-atual').value, nova = el('s-nova').value;
  if (!atual || !nova) return toast('Preencha os dois campos.');
  if (nova.length < 8) return toast('A nova senha precisa de 8+ caracteres.');
  try { await api('/api/senha', { method: 'POST', body: { atual, nova } }); toast('Senha alterada.'); fecharFolha(); }
  catch (e) { toast(e.dados && e.dados.erro === 'senha_atual' ? 'Senha atual incorreta.' : 'Não foi possível alterar.'); }
}
async function iniciar2fa() {
  try {
    const r = await api('/api/2fa/iniciar', { method: 'POST' });
    abrirFolha(`
      <div class="folha-topo"><h4>Ativar 2FA</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <p><b>1.</b> No seu app autenticador, adicione uma conta e informe esta chave:</p>
      <div class="campo"><input id="seg-2fa" readonly value="${esc(r.segredo)}" style="text-align:center;letter-spacing:.15em;font-weight:700"></div>
      <p class="mut" style="margin:.2rem 0 1rem"><a href="${esc(r.otpauth)}">Abrir automaticamente no app autenticador</a> (se estiver no celular).</p>
      <p><b>2.</b> Digite o código de 6 dígitos que o app mostrar:</p>
      <div class="campo"><input id="a-codigo" inputmode="numeric" placeholder="000000" maxlength="6" style="text-align:center;letter-spacing:.3em;font-size:1.2rem"></div>
      <button class="btn btn-acento btn-bloco" data-acao="2fa-ativar">Confirmar e ativar</button>`);
    const seg = el('seg-2fa'); if (seg) seg.addEventListener('click', () => seg.select());
  } catch (e) { toast('Não foi possível iniciar o 2FA.'); }
}
async function ativar2fa() {
  const codigo = el('a-codigo').value.trim();
  try { await api('/api/2fa/ativar', { method: 'POST', body: { codigo } }); S.usuario.duas_etapas = true; toast('2FA ativada. ✅'); fecharFolha(); }
  catch (e) { toast('Código inválido. Confira o horário do aparelho.'); }
}
async function desativar2fa() {
  const codigo = el('d-codigo').value.trim();
  try { await api('/api/2fa/desativar', { method: 'POST', body: { codigo } }); S.usuario.duas_etapas = false; toast('2FA desativada.'); fecharFolha(); }
  catch (e) { toast('Código inválido.'); }
}
async function registrar() {
  const body = { convite: el('r-convite').value.trim().toUpperCase(), nome: el('r-nome').value.trim(),
    email: el('r-email').value.trim(), telefone: el('r-tel').value.trim(), senha: el('r-senha').value };
  if (!body.convite || !body.nome || !body.email || !body.senha) return toast('Preencha os campos obrigatórios.');
  try {
    const r = await api('/api/registro', { method: 'POST', body });
    modoEntrada = 'login';
    telaEntrada(r.mensagem || 'Cadastro enviado! Aguarde a aprovação.', false);
  } catch (e) {
    const m = { convite_invalido: 'Código de convite inválido ou revogado.', convite_esgotado: 'Este convite atingiu o limite.',
      email_ja_existe: 'Já existe um cadastro com este e-mail.', senha_curta: 'A senha precisa ter ao menos 8 caracteres.' };
    telaEntrada(m[e.dados && e.dados.erro] || 'Não foi possível cadastrar.', true);
  }
}

// ============================================================
//                        APP
// ============================================================
function entrarNoApp() {
  el('entrada').style.display = 'none';
  el('app').classList.add('ativo');
  verificarRecados(true).then(() => renderTopo());
  clearInterval(S._recTimer);
  S._recTimer = setInterval(() => verificarRecados(false), 20000);
  // Fila offline: sobe ao reconectar, ao entrar e periodicamente.
  sincronizarFilaOc();
  clearInterval(S._filaTimer);
  S._filaTimer = setInterval(sincronizarFilaOc, 30000);
  window.addEventListener('online', sincronizarFilaOc);
  const abas = abasDoPapel();
  if (!abas.find((a) => a.id === S.aba)) S.aba = abas[0].id;
  renderTudo();
}

function abasDoPapel() {
  // Ordem = prioridade na barra inferior (primeiras 4 + "Mais" no celular).
  const a = [
    { id: 'painel', ic: '📊', nome: 'Painel', min: 'coordenador', ordem: 10 },
    { id: 'ocorrencias', ic: '🚨', nome: 'Ocorrências', min: 'colaborador', ordem: 20 },
    { id: 'mapa', ic: '🗺️', nome: 'Mapa Central', min: 'colaborador', mapa: true, ordem: 30 },
    { id: 'equipe', ic: '✅', nome: 'Equipe', min: 'mediador', ordem: 90 },
    { id: 'pessoas', ic: '👥', nome: 'Contatos', min: 'colaborador', ordem: 50 },
    { id: 'mural', ic: '📣', nome: 'Mural', min: 'colaborador', ordem: 95 },
  ].concat(EXT.abas).sort((x, y) => (x.ordem || 99) - (y.ordem || 99));
  return a.filter((x) => {
    if (x.mapa) return S.usuario.papel === 'master' || S.usuario.ver_mapa;
    return podeVer(x.min);
  });
}

function renderTudo() { renderTopo(); renderLateral(); renderBarra(); renderConteudo(); }

function renderTopo() {
  const cofre = S.cofre ? `<div class="faixa-cofre">🔒 MODO COFRE ATIVO — sistema travado</div>` : '';
  const p = S.usuario;
  el('topo').innerHTML =
    `<div class="selo" style="background:linear-gradient(135deg,var(--primaria),var(--acento));color:#fff;font-weight:800;border-radius:10px;width:34px;height:34px;display:grid;place-items:center">CC</div>
     <h2>${esc(tituloAba())}</h2>
     <span class="crachá">${esc(primeiroNome(p.nome))} · ${esc(p.papel)}</span>
     <button class="icone-btn" data-acao="abrir-recados" title="Avisos" style="position:relative">🔔<span id="badge-recados" class="badge-topo ${S.dados.naoLidos ? '' : 'oculto'}">${S.dados.naoLidos || ''}</span></button>
     <button class="icone-btn" data-acao="conta" title="Minha conta">👤</button>
     <button class="icone-btn" data-acao="tema" title="Tema">◐</button>
     <button class="icone-btn" data-acao="sair" title="Sair">⎋</button>`;
  // faixa de cofre no topo do body
  let faixa = document.getElementById('faixa-cofre-top');
  if (S.cofre && !faixa) { document.body.insertAdjacentHTML('afterbegin', `<div id="faixa-cofre-top" class="faixa-cofre">🔒 MODO COFRE ATIVO — sistema travado. Reabra em Equipe › Cofre.</div>`); }
  else if (!S.cofre && faixa) faixa.remove();
}
const primeiroNome = (n) => String(n || '').split(' ')[0];
const urlFoto = (f) => (window.CC_FOTO ? window.CC_FOTO(f) : '/foto/' + f);
function tituloAba() { return (abasDoPapel().find((a) => a.id === S.aba) || {}).nome || 'Campanha Conecta'; }

function renderLateral() {
  const itens = abasDoPapel().map((a) => `
    <button class="nav-item ${S.aba === a.id ? 'sel' : ''}" data-acao="aba" data-aba="${a.id}">
      <span class="ic">${a.ic}</span> ${a.nome}
      ${a.id === 'equipe' && S.dados.pendentes ? `<span class="badge">${S.dados.pendentes}</span>` : ''}
    </button>`).join('');
  el('lateral').innerHTML =
    `<div class="marca"><div class="selo" style="background:linear-gradient(135deg,var(--primaria),var(--acento));color:#fff;font-weight:800;border-radius:10px;width:34px;height:34px;display:grid;place-items:center">CC</div>
       <div><h1>Conecta</h1></div></div>${itens}
     <div style="margin-top:auto"></div>`;
}
function renderBarra() {
  const todas = abasDoPapel();
  let visiveis = todas, resto = [];
  if (todas.length > 5) { visiveis = todas.slice(0, 4); resto = todas.slice(4); }
  let html = visiveis.map((a) => `
    <button class="${S.aba === a.id ? 'sel' : ''}" data-acao="aba" data-aba="${a.id}">
      <span class="ic">${a.ic}</span>${a.nome}
      ${a.id === 'equipe' && S.dados.pendentes ? `<span class="badge">${S.dados.pendentes}</span>` : ''}
    </button>`).join('');
  if (resto.length) {
    const sel = resto.some((a) => a.id === S.aba);
    const badge = resto.some((a) => a.id === 'equipe') && S.dados.pendentes;
    html += `<button class="${sel ? 'sel' : ''}" data-acao="mais-abas"><span class="ic">•••</span>Mais
      ${badge ? `<span class="badge">${S.dados.pendentes}</span>` : ''}</button>`;
  }
  el('barra').innerHTML = html;
}
function menuMaisAbas() {
  const todas = abasDoPapel(); const resto = todas.slice(4);
  abrirFolha(`<div class="folha-topo"><h4>Mais</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <div class="lista">${resto.map((a) => `<button class="item click" style="width:100%;text-align:left;border:none;cursor:pointer" data-acao="ir-aba" data-aba="${a.id}">
      <span style="font-size:1.3rem">${a.ic}</span><div class="corpo"><div class="tit">${a.nome}
      ${a.id === 'equipe' && S.dados.pendentes ? `<span class="badge" style="background:var(--urgente);color:#fff;padding:.05rem .45rem;border-radius:99px;font-size:.7rem">${S.dados.pendentes}</span>` : ''}</div></div></button>`).join('')}</div>`);
}

// -------- conteudo por aba --------
async function renderConteudo() {
  const c = el('conteudo');
  c.innerHTML = `<div class="vazio"><div class="ic">⏳</div><p>Carregando…</p></div>`;
  try {
    if (EXT.telas[S.aba]) return await EXT.telas[S.aba](c);
    if (S.aba === 'painel') return renderPainel(c);
    if (S.aba === 'ocorrencias') return renderOcorrencias(c);
    if (S.aba === 'pessoas') return renderPessoas(c);
    if (S.aba === 'mural') return renderMural(c);
    if (S.aba === 'mapa') return renderMapa(c);
    if (S.aba === 'equipe') return renderEquipe(c);
  } catch (e) {
    if (e.status === 423) { S.cofre = true; renderTopo(); c.innerHTML = telaCofre(); return; }
    c.innerHTML = `<div class="vazio"><div class="ic">⚠️</div><p>Erro ao carregar.</p></div>`;
  }
}

// ===== PAINEL =====
async function renderPainel(c) {
  const p = await api('/api/painel');
  S.dados.pendentes = p.pendentes_usuarios; renderLateral(); renderBarra();
  const cat = Object.entries(p.por_categoria || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  c.innerHTML = `
    <div class="cabecalho-pg"><div><h3>Visão geral</h3><p>Panorama da campanha em tempo real</p></div></div>
    <div class="grade g2">
      <div class="cartao kpi destaque"><span class="n">${p.ocorrencias_abertas}</span><span class="r">Ocorrências abertas</span></div>
      <div class="cartao kpi ${p.urgentes_sem_dono ? 'alerta' : ''}"><span class="n">${p.urgentes_sem_dono}</span><span class="r">Urgentes sem responsável</span></div>
      <div class="cartao kpi"><span class="n">${p.ocorrencias_andamento}</span><span class="r">Em andamento</span></div>
      <div class="cartao kpi"><span class="n">${p.total_pessoas}</span><span class="r">Pessoas cadastradas</span></div>
      <div class="cartao kpi"><span class="n">${p.em_campo}</span><span class="r">Em campo agora</span></div>
      <div class="cartao kpi"><span class="n">${p.pendentes_usuarios}</span><span class="r">Cadastros pendentes</span></div>
      ${p.atendimentos_abertos !== undefined ? `
      <div class="cartao kpi"><span class="n">${p.atendimentos_abertos}</span><span class="r">Atendimentos em aberto</span></div>
      <div class="cartao kpi"><span class="n">${p.atividades_proximas}</span><span class="r">Atividades marcadas</span></div>
      <div class="cartao kpi"><span class="n">${p.liderancas}</span><span class="r">Lideranças</span></div>
      <div class="cartao kpi"><span class="n">${Number(p.meta_votos || 0).toLocaleString('pt-BR')}</span><span class="r">Meta de votos (municípios)</span></div>` : ''}
    </div>
    ${p.base_oficial === false ? '<div class="aviso-caixa erro" style="margin-top:1rem">A base oficial do TSE não está carregada neste servidor. Rode <b>npm run tse:importar</b> no computador servidor.</div>' : ''}
    ${cat.length ? `<div class="cabecalho-pg" style="margin-top:1.6rem"><h3 style="font-size:1.05rem">Ocorrências por categoria</h3></div>
      <div class="lista">${cat.map(([k, v]) => `<div class="item"><div class="corpo"><div class="tit">${esc(catNome(k))}</div>
        <div style="height:7px;border-radius:99px;background:var(--linha);margin-top:.4rem;overflow:hidden">
        <div style="height:100%;width:${Math.round(v / cat[0][1] * 100)}%;background:var(--primaria)"></div></div></div>
        <b>${v}</b></div>`).join('')}</div>` : ''}
    <div id="desempenho"></div>`;
  renderDesempenho();
}
// Números do dia + ranking de desempenho por membro da equipe.
async function renderDesempenho() {
  const alvo = el('desempenho'); if (!alvo) return;
  let d; try { d = await api('/api/desempenho'); } catch (e) { return; }
  const h = d.hoje;
  const medalha = (i) => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
  alvo.innerHTML = `
    <div class="cabecalho-pg" style="margin-top:1.6rem"><div><h3 style="font-size:1.05rem">📅 Números de hoje</h3></div>
      <button class="btn btn-fantasma btn-sm" data-acao="imprimir-desempenho">🖨 Relatório</button></div>
    <div class="grade g2">
      <div class="cartao kpi"><span class="n">${h.ocorrencias_criadas}</span><span class="r">Ocorrências abertas hoje</span></div>
      <div class="cartao kpi"><span class="n">${h.ocorrencias_resolvidas}</span><span class="r">Resolvidas hoje</span></div>
      <div class="cartao kpi"><span class="n">${h.pessoas_cadastradas}</span><span class="r">Pessoas cadastradas hoje</span></div>
      <div class="cartao kpi"><span class="n">${d.tempo_medio_h != null ? d.tempo_medio_h + 'h' : '—'}</span><span class="r">Tempo médio de resolução (geral)</span></div>
    </div>
    ${d.ranking.length ? `<div class="cabecalho-pg" style="margin-top:1.6rem"><h3 style="font-size:1.05rem">🏆 Desempenho da equipe</h3></div>
      <div class="lista">${d.ranking.slice(0, 10).map((r, i) => `<div class="item">
        <div style="font-size:1.1rem;width:28px;text-align:center">${medalha(i)}</div>
        <div class="corpo"><div class="tit">${esc(primeiroNome(r.nome))} <span class="pilula">${esc(r.papel)}</span>${r.em_campo ? '<span class="pilula" style="color:var(--acento)">📍 em campo</span>' : ''}</div>
          <div class="meta"><span>🚨 ${r.criadas} abertas</span><span>✅ ${r.resolvidas} resolvidas</span><span>👥 ${r.pessoas} pessoas</span></div></div>
        <b>${r.pontos} pts</b></div>`).join('')}</div>` : ''}`;
}

// ===== OCORRENCIAS =====
let filtroOc = 'todas';
let filaOffline = [];
async function renderOcorrencias(c) {
  filaOffline = lerFilaOc();
  let lista = []; try { lista = await api('/api/ocorrencias'); } catch (e) { if (!navigator.onLine) toast('📴 Offline — mostrando o que há no aparelho.'); }
  const filt = filtroOc === 'todas' ? lista : lista.filter((o) => o.status === filtroOc);
  const chips = [['todas', 'Todas'], ['aberta', 'Abertas'], ['em_andamento', 'Em andamento'], ['resolvida', 'Resolvidas']];
  c.innerHTML = `
    <div class="cabecalho-pg"><div><h3>Ocorrências</h3><p>Reporte, encaminhe e resolva</p></div>
      <button class="btn btn-fantasma btn-sm" data-acao="imprimir-oc-geral">🖨 Imprimir</button></div>
    <div id="selo-fila" class="selo-fila ${filaOffline.length ? '' : 'oculto'}">${filaOffline.length ? `📴 ${filaOffline.length} pendente(s) para enviar` : ''}</div>
    <div class="filtros">${chips.map(([k, n]) => `<button class="${filtroOc === k ? 'sel' : ''}" data-acao="filtro-oc" data-f="${k}">${n}</button>`).join('')}</div>
    ${filaOffline.length && filtroOc === 'todas' ? `<div class="lista" style="margin-bottom:.7rem">${filaOffline.map((it) => `<div class="item" style="border-style:dashed;opacity:.85"><span class="selo-prio p-${it.reg.prioridade}"></span><div class="corpo"><div class="tit">${esc(it.reg.titulo)} <span class="pilula">📴 pendente</span></div><div class="meta"><span>${esc(catNome(it.reg.categoria))}</span>${it.reg.local_texto ? `<span>📍 ${esc(it.reg.local_texto)}</span>` : ''}<span>aguardando conexão</span></div></div></div>`).join('')}</div>` : ''}
    ${filt.length ? `<div class="lista">${filt.map(cardOc).join('')}</div>` :
      `<div class="vazio"><div class="ic">🚨</div><p>Nenhuma ocorrência aqui.</p></div>`}
    <button class="fab" data-acao="nova-oc" title="Nova ocorrência">+</button>`;
}
function cardOc(o) {
  const fotos = o.fotos.slice(0, 3).map((f) => `<img src="${urlFoto(f)}" alt="" loading="lazy">`).join('');
  return `<div class="item click" data-acao="abrir-oc" data-id="${o.id}">
    <span class="selo-prio p-${o.prioridade}" title="${o.prioridade}"></span>
    <div class="corpo">
      <div class="tit">${esc(o.titulo)}</div>
      <div class="meta">
        <span class="pilula st-${o.status}">${STATUS[o.status] || o.status}</span>
        <span>${esc(catNome(o.categoria))}</span>
        ${o.local_texto ? `<span>📍 ${esc(o.local_texto)}</span>` : ''}
        ${o.responsavel_nome ? `<span>➡️ ${esc(primeiroNome(o.responsavel_nome))}</span>` : ''}
        <span>${quando(o.criado_em)}</span>
      </div>
      ${fotos ? `<div class="miniaturas">${fotos}</div>` : ''}
    </div></div>`;
}
function folhaNovaOc() {
  const resp = (S.dados.usuarios || []).filter((u) => u.status === 'ativo');
  abrirFolha(`
    <div class="folha-topo"><h4>Nova ocorrência</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <div class="campo"><label>Título *</label><input id="o-titulo" placeholder="Ex.: Poste apagado na Rua X"></div>
    <div class="campo"><label>Descrição</label><textarea id="o-desc" placeholder="Detalhe o que está acontecendo"></textarea></div>
    <div class="seletores" style="grid-template-columns:1fr 1fr">
      <div class="campo"><label>Categoria</label><select id="o-cat">${CATS.map((x) => `<option value="${x[0]}">${x[1]}</option>`).join('')}</select></div>
      <div class="campo"><label>Prioridade</label><select id="o-prio">${PRIOS.map((x) => `<option value="${x[0]}" ${x[0] === 'media' ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></div>
    </div>
    <div class="campo"><label>Local (bairro/endereço)</label><input id="o-local" placeholder="Bairro, referência"></div>
    ${resp.length ? `<div class="campo"><label>Encaminhar para</label><select id="o-resp"><option value="">— ninguém —</option>${resp.map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join('')}</select></div>` : ''}
    <div class="campo"><label>Fotos (câmera ou galeria)</label><input id="o-fotos" type="file" accept="image/*" capture="environment" multiple></div>
    <button class="btn btn-primario btn-bloco" data-acao="salvar-oc">Registrar ocorrência</button>`);
}
// Lê arquivos de foto como dataURL (serializável p/ fila offline).
// fr.onerror resolve com null para a Promise nunca ficar pendurada.
function arquivosParaDataURL(files) {
  return Promise.all([...files].slice(0, 6).map((f) => new Promise((res) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = () => res(null);
    fr.readAsDataURL(f);
  }))).then((a) => a.filter(Boolean));
}
async function salvarOc() {
  const titulo = el('o-titulo').value.trim();
  if (!titulo) return toast('Informe um título.');
  // Monta um registro serializável (fotos como dataURL) — serve tanto para
  // enviar agora quanto para guardar na fila offline. cliente_id evita
  // duplicar no servidor se a resposta se perder e o envio repetir.
  const fotos = el('o-fotos').files.length ? await arquivosParaDataURL(el('o-fotos').files) : [];
  const reg = { cliente_id: 'c' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    titulo, descricao: el('o-desc').value, categoria: el('o-cat').value,
    prioridade: el('o-prio').value, local_texto: el('o-local').value,
    responsavel_id: el('o-resp') ? el('o-resp').value : '', fotos };
  if (!navigator.onLine) {
    if (enfileirarOc(reg)) { fecharFolha(); toast('📴 Sem conexão — salvo no aparelho, subirá sozinho.'); renderConteudo(); }
    return;
  }
  try {
    await enviarOc(reg);
    fecharFolha(); toast('Ocorrência registrada.'); renderConteudo();
  } catch (e) {
    // Falha de rede no campo: guarda offline e tentará sozinho depois.
    if (enfileirarOc(reg)) { fecharFolha(); toast('📴 Rede falhou — salvo no aparelho, subirá ao reconectar.'); renderConteudo(); }
    else toast('Falha de rede e não coube no aparelho — tente sem fotos.');
  }
}
// Envia um registro de ocorrência (fotos dataURL) como multipart ao servidor.
async function enviarOc(reg) {
  const fd = new FormData();
  if (reg.cliente_id) fd.append('cliente_id', reg.cliente_id);
  fd.append('titulo', reg.titulo); fd.append('descricao', reg.descricao || '');
  fd.append('categoria', reg.categoria || 'geral'); fd.append('prioridade', reg.prioridade || 'media');
  fd.append('local_texto', reg.local_texto || '');
  if (reg.responsavel_id) fd.append('responsavel_id', reg.responsavel_id);
  let fotosPerdidas = 0;
  (reg.fotos || []).forEach((durl, i) => {
    const b = dataURLparaBlob(durl);
    if (b) fd.append('fotos', b, `foto${i}.jpg`); else fotosPerdidas++;
  });
  if (fotosPerdidas) toast(`⚠️ ${fotosPerdidas} foto(s) corrompida(s) não pôde(ram) ser enviada(s).`);
  return api('/api/ocorrencias', { method: 'POST', body: fd });
}
function dataURLparaBlob(durl) {
  try {
    const [cab, b64] = durl.split(','); const mime = (cab.match(/:(.*?);/) || [])[1] || 'image/jpeg';
    const bin = atob(b64); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  } catch (e) { return null; }
}
// ---- Fila offline (localStorage): ocorrências pendentes que sobem sozinhas ----
function lerFilaOc() { try { return JSON.parse(localStorage.getItem('cc-fila-oc') || '[]'); } catch (e) { return []; } }
// Retorna false quando não coube (QuotaExceeded com fotos grandes) — quem
// chama precisa avisar o usuário em vez de fingir sucesso.
function gravarFilaOc(f) {
  try { localStorage.setItem('cc-fila-oc', JSON.stringify(f)); return true; }
  catch (e) { return false; }
}
function enfileirarOc(reg) {
  const f = lerFilaOc();
  const id = 'f' + Date.now() + '-' + Math.random().toString(36).slice(2, 8); // único mesmo no mesmo ms
  f.push({ id, reg });
  if (gravarFilaOc(f)) { atualizarSeloFila(); return true; }
  // Não coube com fotos: tenta guardar ao menos o texto (sem fotos).
  if (reg.fotos && reg.fotos.length) {
    const semFotos = { ...reg, fotos: [] };
    const f2 = lerFilaOc(); f2.push({ id, reg: semFotos });
    if (gravarFilaOc(f2)) { atualizarSeloFila(); toast('⚠️ Sem espaço p/ fotos — texto salvo; reenvie as fotos depois.'); return true; }
  }
  toast('⚠️ Aparelho sem espaço — a ocorrência NÃO foi salva.');
  return false;
}
function atualizarSeloFila() {
  const n = lerFilaOc().length; const s = el('selo-fila');
  if (s) { s.textContent = n ? `📴 ${n} pendente(s) para enviar` : ''; s.classList.toggle('oculto', !n); }
}
let sincronizando = false;
async function sincronizarFilaOc() {
  if (sincronizando || !navigator.onLine || !S.usuario) return;
  let f = lerFilaOc(); if (!f.length) return;
  sincronizando = true;
  let enviou = 0, descartou = 0;
  for (const item of [...f]) {
    try {
      await enviarOc(item.reg);
      f = lerFilaOc().filter((x) => x.id !== item.id); gravarFilaOc(f); enviou++;
    } catch (e) {
      // Rejeição PERMANENTE do servidor (4xx, exceto casos transitórios):
      // descarta o item para não travar a fila inteira (item envenenado).
      const st = e && e.status;
      if (st && st >= 400 && st < 500 && st !== 408 && st !== 423 && st !== 429) {
        f = lerFilaOc().filter((x) => x.id !== item.id); gravarFilaOc(f); descartou++;
        continue;
      }
      break; // rede caiu / servidor fora / travado: para e tenta depois
    }
  }
  sincronizando = false; atualizarSeloFila();
  if (enviou) { toast(`✅ ${enviou} ocorrência(s) pendente(s) enviada(s).`); if (S.aba === 'ocorrencias') renderConteudo(); }
  if (descartou) toast(`⚠️ ${descartou} pendente(s) rejeitada(s) pelo servidor e removida(s) da fila.`);
}
async function abrirOc(id) {
  const lista = await api('/api/ocorrencias');
  const o = lista.find((x) => x.id === id); if (!o) return;
  const resp = (S.dados.usuarios || []).filter((u) => u.status === 'ativo');
  const fotos = o.fotos.map((f) => `<img src="${urlFoto(f)}" alt="" loading="lazy">`).join('');
  const evs = o.eventos.map((e) => `<div class="ev"><b>${esc(primeiroNome(e.autor_nome))}</b>
    ${e.tipo === 'status' ? 'mudou o status' : e.tipo === 'atribuicao' ? 'reatribuiu' : 'comentou'}
    ${e.texto ? '— ' + esc(e.texto) : ''} <span class="q">${quando(e.criado_em)}</span></div>`).join('');
  abrirFolha(`
    <div class="folha-topo"><h4>${esc(o.titulo)}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <div class="meta" style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.6rem">
      <span class="pilula st-${o.status}">${STATUS[o.status]}</span>
      <span class="pilula"><span class="selo-prio p-${o.prioridade}"></span>${o.prioridade}</span>
      <span class="pilula">${esc(catNome(o.categoria))}</span></div>
    ${o.descricao ? `<p>${esc(o.descricao)}</p>` : ''}
    ${o.local_texto ? `<p class="mut">📍 ${esc(o.local_texto)}</p>` : ''}
    <p class="mut">Aberta por ${esc(o.autor_nome)} · ${quando(o.criado_em)}${o.responsavel_nome ? ' · responsável: ' + esc(o.responsavel_nome) : ''}</p>
    ${fotos ? `<div class="miniaturas">${fotos}</div>` : ''}
    <hr style="border:none;border-top:1px solid var(--linha);margin:1rem 0">
    <div class="seletores" style="grid-template-columns:1fr 1fr">
      <div class="campo"><label>Status</label><select id="d-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      ${resp.length ? `<div class="campo"><label>Responsável</label><select id="d-resp"><option value="">— ninguém —</option>${resp.map((u) => `<option value="${u.id}" ${u.id === o.responsavel_id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></div>` : ''}
    </div>
    <div class="campo"><label>Comentário</label><textarea id="d-texto" placeholder="Adicione uma atualização"></textarea></div>
    <div class="campo"><label>Anexar fotos</label><input id="d-fotos" type="file" accept="image/*" capture="environment" multiple></div>
    <div style="display:flex;gap:.5rem">
      <button class="btn btn-primario" style="flex:1" data-acao="salvar-evento" data-id="${o.id}">Atualizar</button>
      <button class="btn btn-fantasma" data-acao="imprimir-oc" data-id="${o.id}">🖨 Imprimir</button>
    </div>
    ${evs ? `<div class="linha-eventos">${evs}</div>` : ''}`);
}
async function salvarEvento(id) {
  const fd = new FormData();
  fd.append('texto', el('d-texto').value);
  fd.append('status', el('d-status').value);
  if (el('d-resp')) fd.append('responsavel_id', el('d-resp').value);
  for (const f of el('d-fotos').files) fd.append('fotos', f);
  try { await api(`/api/ocorrencias/${id}/evento`, { method: 'POST', body: fd }); fecharFolha(); toast('Atualizado.'); renderConteudo(); }
  catch (e) { toast('Não foi possível atualizar.'); }
}

// ===== PESSOAS =====
async function renderPessoas(c, q) {
  const lista = await api('/api/pessoas' + (q ? '?q=' + encodeURIComponent(q) : ''));
  c.innerHTML = `
    <div class="cabecalho-pg"><div><h3>Pessoas</h3><p>Cadastro de apoiadores e contatos</p></div></div>
    <div class="campo"><input id="p-busca" placeholder="🔎 Buscar por nome ou telefone" value="${esc(q || '')}"></div>
    ${lista.length ? `<div class="lista">${lista.map((p) => `<div class="item">
      <div class="corpo"><div class="tit">${esc(p.nome)}</div>
        <div class="meta">${p.telefone ? `<span>📞 ${esc(p.telefone)}</span>` : ''}${p.bairro ? `<span>🏘️ ${esc(p.bairro)}</span>` : ''}
        ${(p.tags || []).map((t) => `<span class="pilula">${esc(t)}</span>`).join('')}
        <span>por ${esc(primeiroNome(p.cadastrado_nome))}</span></div></div>
      ${podeVer('coordenador') ? `<button class="btn btn-fantasma btn-sm" data-acao="apagar-pessoa" data-id="${p.id}">🗑</button>` : ''}
      </div>`).join('')}</div>` :
      `<div class="vazio"><div class="ic">👥</div><p>Ninguém cadastrado ainda.</p></div>`}
    <button class="fab" data-acao="nova-pessoa">+</button>`;
  el('p-busca').addEventListener('input', (e) => { clearTimeout(S._pb); S._pb = setTimeout(() => renderPessoas(c, e.target.value), 300); });
}
function folhaNovaPessoa() {
  abrirFolha(`
    <div class="folha-topo"><h4>Cadastrar pessoa</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <div class="campo"><label>Nome *</label><input id="np-nome"></div>
    <div class="campo"><label>Telefone / WhatsApp</label><input id="np-tel" inputmode="tel"></div>
    <div class="campo"><label>Bairro / Zona</label><input id="np-bairro"></div>
    <div class="campo"><label>Como conheceu / origem</label><input id="np-origem"></div>
    <div class="campo"><label>Tags (separadas por vírgula)</label><input id="np-tags" placeholder="líder comunitário, motorista"></div>
    <button class="btn btn-primario btn-bloco" data-acao="salvar-pessoa">Salvar cadastro</button>`);
}
async function salvarPessoa() {
  const nome = el('np-nome').value.trim(); if (!nome) return toast('Informe o nome.');
  const body = { nome, telefone: el('np-tel').value.trim(), bairro: el('np-bairro').value.trim(),
    origem: el('np-origem').value.trim(), tags: el('np-tags').value.split(',').map((t) => t.trim()).filter(Boolean) };
  try { await api('/api/pessoas', { method: 'POST', body }); fecharFolha(); toast('Pessoa cadastrada.'); renderConteudo(); }
  catch (e) { toast(e.dados && e.dados.erro === 'telefone_duplicado' ? 'Já existe cadastro com esse telefone.' : 'Não foi possível salvar.'); }
}
async function apagarPessoa(id) {
  if (!confirm('Apagar este cadastro? (direito ao esquecimento, fica registrado na auditoria)')) return;
  try { await api('/api/pessoas/' + id, { method: 'DELETE' }); toast('Cadastro apagado.'); renderConteudo(); }
  catch (e) { toast('Não foi possível apagar.'); }
}

// ===== MURAL =====
async function renderMural(c) {
  const lista = await api('/api/avisos');
  c.innerHTML = `
    <div class="cabecalho-pg"><div><h3>Mural de avisos</h3><p>Comunicados da coordenação</p></div></div>
    ${lista.length ? `<div class="lista">${lista.map((a) => `<div class="cartao">
      <div class="tit" style="font-weight:700;display:flex;gap:.5rem;align-items:center">${a.fixado ? '📌' : ''}${esc(a.titulo)}</div>
      <p style="margin:.4rem 0 0;white-space:pre-wrap">${esc(a.corpo)}</p>
      <p class="mut" style="margin-top:.5rem">${esc(primeiroNome(a.autor_nome))} · ${quando(a.criado_em)}</p></div>`).join('')}</div>` :
      `<div class="vazio"><div class="ic">📣</div><p>Nenhum aviso publicado.</p></div>`}
    ${podeVer('coordenador') ? `<button class="fab" data-acao="novo-aviso">+</button>` : ''}`;
}
function folhaNovoAviso() {
  abrirFolha(`
    <div class="folha-topo"><h4>Novo aviso</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <div class="campo"><label>Título *</label><input id="a-titulo"></div>
    <div class="campo"><label>Mensagem</label><textarea id="a-corpo" style="min-height:120px"></textarea></div>
    <label style="display:flex;gap:.5rem;align-items:center;font-size:.9rem"><input type="checkbox" id="a-fixado"> Fixar no topo</label>
    <button class="btn btn-primario btn-bloco" style="margin-top:1rem" data-acao="salvar-aviso">Publicar</button>`);
}
async function salvarAviso() {
  const titulo = el('a-titulo').value.trim(); if (!titulo) return toast('Informe um título.');
  try { await api('/api/avisos', { method: 'POST', body: { titulo, corpo: el('a-corpo').value, fixado: el('a-fixado').checked } });
    fecharFolha(); toast('Aviso publicado.'); renderConteudo(); }
  catch (e) { toast('Não foi possível publicar.'); }
}

// ===== MAPA CENTRAL =====
async function renderMapa(c) {
  c.innerHTML = `
    <div class="cabecalho-pg"><div><h3>Mapa da Central</h3><p>Equipe em tempo real · locais de votação oficiais do TSE</p></div>
      <button class="btn btn-fantasma btn-sm" data-acao="atualizar-mapa">↻ Atualizar</button></div>
    <div class="seletores seletores-4">
      <div class="campo"><label>Estado (UF)</label><select id="m-uf"><option value="">Todos</option>${window.MapaBrasil.UFS.map((u) => `<option value="${u[0]}" ${u[0] === 'PA' ? 'selected' : ''}>${u[1]}</option>`).join('')}</select></div>
      <div class="campo"><label>Município / cidade</label><select id="m-mun"><option value="">Todos</option></select></div>
      <div class="campo"><label>Bairro / localidade</label><select id="m-bairro"><option value="">Todos</option></select></div>
      <div class="campo"><label>Buscar local / seção</label><input id="m-loc" placeholder="Nome da escola, zona…"></div>
    </div>
    <div class="mapa-grade">
      <div class="mapa-coluna">
        <div class="mapa-caixa" id="mapa-caixa">
          <div class="zoom-btns">
            <button class="icone-btn" data-acao="zoom-mais" title="Aproximar">+</button>
            <button class="icone-btn" data-acao="zoom-menos" title="Afastar">−</button>
            <button class="icone-btn" data-acao="zoom-reset" title="Enquadrar o recorte">⤢</button>
            <button class="icone-btn" data-acao="mapa-3d" id="btn-3d" title="Vista 3D">3D</button>
            <button class="icone-btn" data-acao="abrir-radar" title="Radar AR">🧭</button>
          </div>
          <button class="camadas-btn" data-acao="abrir-camadas" title="Camadas do mapa">
            <span class="camadas-mini"></span><span>Camadas</span>
          </button>
          <div class="camadas-cartao oculto" id="camadas-cartao">
            <div class="camadas-bases" id="camadas-bases"></div>
            <div class="camadas-overlays" id="camadas-overlays"></div>
          </div>
          <div id="mapa-alvo"></div>
        </div>
        <div class="legenda legenda-mapa">
          <span><span class="ponto-leg" style="background:var(--acento)"></span> Na área da seção (≤ 200 m)</span>
          <span><span class="ponto-leg" style="background:var(--urgente)"></span> Fora da área ⚠️</span>
          <span><span class="ponto-leg" style="background:#94a3b8"></span> Sem sinal há 10 min</span>
          <span><span class="ponto-leg" style="background:var(--primaria)"></span> Local de votação (🗳️ ao aproximar)</span>
          <span id="m-contagem" class="mut" style="margin-left:auto"></span>
        </div>
        <p class="nota-fonte" id="m-nota"></p>
        <p class="nota-fonte">Arraste para mover · role ou use a pinça para dar zoom · toque num colaborador para detalhes${podeVer('mediador') ? ' e enviar aviso' : ''} · toque num local para rota${podeVer('mediador') ? ' e escala' : ''}.</p>
      </div>
      <div id="painel-cobertura" class="cobertura oculto">
        <div class="cob-topo">
          <div>
            <h4>📊 Cobertura eleitoral</h4>
            <p class="mut" id="cob-resumo">Calculando…</p>
          </div>
          <div style="display:flex;gap:.4rem;flex-wrap:wrap">
            ${podeVer('mediador') ? '<button class="btn btn-fantasma btn-sm" data-acao="abrir-escala">📋 Escala</button>' : ''}
            <button class="btn btn-fantasma btn-sm" data-acao="imprimir-cobertura">🖨 Relatório</button>
            <button class="btn btn-fantasma btn-sm" data-acao="cob-alternar" id="cob-btn">Ver detalhes</button>
          </div>
        </div>
        <div class="cob-barra"><div class="cob-progresso" id="cob-progresso"></div></div>
        <div class="cob-listas oculto" id="cob-listas">
          <div class="cob-abas">
            <button class="sel" data-acao="cob-aba" data-t="ausente" id="cob-aba-ausente">⚠️ Escalado ausente <span id="cob-n-ausente">0</span></button>
            <button data-acao="cob-aba" data-t="sem" id="cob-aba-sem">🔴 Sem escala <span id="cob-n-sem">0</span></button>
            <button data-acao="cob-aba" data-t="cob" id="cob-aba-cob">🟢 Coberto <span id="cob-n-cob">0</span></button>
          </div>
          <div class="lista" id="cob-lista"></div>
        </div>
      </div>
    </div>`;
  let camadaSalva = 'padrao';
  try { camadaSalva = localStorage.getItem('cc-camada') || 'padrao'; } catch (e) {}
  if (S.mapa && S.mapa.destruir) S.mapa.destruir();
  mapaCache = { chave: null, dados: null };
  S.mapa = window.MapaBrasil.montarMapa(el('mapa-alvo'), {
    camada: camadaSalva,
    // Clique num colaborador: master/mediador pode mandar aviso direto.
    onColaborador: (usuarioId, nome) => { if (podeVer('mediador')) folhaRecado(usuarioId, nome); },
    // Clique numa seção: traçar rota (GPS) e, para o mediador, escalar ali.
    onSecao: (sec) => folhaSecao(sec),
  });
  if (!S.mapa) return;
  // Trânsito ao vivo: só existe quando o master cadastrou a chave (Equipe › Trânsito).
  api('/api/config/mapa').then((cfg) => {
    if (cfg && cfg.tomtom_key && S.mapa) {
      S.mapa.setTransito(cfg.tomtom_key);
      let ligado = false; try { ligado = localStorage.getItem('cc-transito') === '1'; } catch (e) {}
      if (ligado) S.mapa.setOverlay('transito', true);
    }
    renderCartaoCamadas();
  }).catch(() => {});
  renderCartaoCamadas();
  el('m-uf').addEventListener('change', (e) => { carregarMunicipios(e.target.value); el('m-bairro').innerHTML = '<option value="">Todos</option>'; atualizarMapa(); });
  el('m-mun').addEventListener('change', () => { el('m-bairro').innerHTML = '<option value="">Todos</option>'; atualizarMapa(); atualizarCobertura(true); });
  el('m-bairro').addEventListener('change', () => atualizarMapa());
  el('m-loc').addEventListener('input', () => { clearTimeout(S._ml); S._ml = setTimeout(() => atualizarMapa(), 300); });
  await carregarMunicipios('PA');
  await atualizarMapa();
  await atualizarCobertura();
  clearInterval(S.mapaTimer);
  S.mapaTimer = setInterval(() => {
    if (S.aba === 'mapa') { atualizarMapa(true); atualizarCobertura(true); }
  }, 15000);
}
let cobAba = 'ausente', cobAberto = false, cobUltAlerta = 0, cobUlt = null;
async function atualizarCobertura(silencioso) {
  const painel = el('painel-cobertura'); if (!painel) return;
  const uf = el('m-uf') ? el('m-uf').value : '';
  const mun = el('m-mun') ? el('m-mun').value : '';
  const q = new URLSearchParams(); if (uf) q.set('uf', uf); if (mun) q.set('municipio', mun);
  let d; try { d = await api('/api/cobertura' + (q.toString() ? '?' + q.toString() : '')); }
  catch (e) { if (e.status === 403) painel.classList.add('oculto'); return; }
  cobUlt = d;
  painel.classList.remove('oculto');
  const pct = d.total ? Math.round(d.cobertos / d.total * 100) : 0;
  el('cob-resumo').innerHTML = `<b>${d.cobertos}</b> cobertas · <b style="color:#f59e0b">${d.escalados_ausentes}</b> escaladas ausentes · <b style="color:var(--urgente)">${d.sem_escala}</b> sem escala · ${d.em_campo} em campo`;
  const bar = el('cob-progresso');
  bar.style.width = pct + '%';
  bar.style.background = pct >= 80 ? 'var(--acento)' : pct >= 50 ? '#f59e0b' : 'var(--urgente)';
  el('cob-n-ausente').textContent = d.escalados_ausentes;
  el('cob-n-sem').textContent = d.sem_escala;
  el('cob-n-cob').textContent = d.cobertos;
  // Toast quando aparecem descobertas (só para o master; escalado ausente é prioridade).
  if (!silencioso && Date.now() - cobUltAlerta > 60000 && S.usuario.papel === 'master') {
    if (d.escalados_ausentes > 0) { cobUltAlerta = Date.now(); toast(`⚠️ ${d.escalados_ausentes} escalado(s) fora da sua seção — abra a cobertura`); }
    else if (d.sem_escala > 0 && d.descobertos > d.cobertos) { cobUltAlerta = Date.now(); toast(`⚠️ ${d.sem_escala} seção(ões) sem escala descoberta(s)`); }
  }
  if (cobAberto) renderCobLista(d);
}
function renderCobLista(d) {
  const listas = { ausente: d.lista_escalados_ausentes, sem: d.lista_sem_escala, cob: d.lista_cobertos };
  const lista = listas[cobAba];
  ['ausente', 'sem', 'cob'].forEach((t) => el('cob-aba-' + t).classList.toggle('sel', cobAba === t));
  const icone = { ausente: '⚠️', sem: '🔴', cob: '🟢' }[cobAba];
  el('cob-lista').innerHTML = lista.length ? lista.map((l) => {
    const rot = (l.zona ? 'Z' + l.zona : '') + (l.secao ? ' · S' + l.secao : '');
    let info;
    if (cobAba === 'ausente') {
      info = `👤 escalado(s): <b>${l.escalados_ausentes.map((e) => esc(e.nome)).join(', ')}</b> — <span style="color:var(--urgente)">fora da seção</span>`;
    } else if (cobAba === 'sem') {
      info = l.mais_proximo ? `➡️ mais próximo: <b>${esc(l.mais_proximo.nome)}</b> · ${l.mais_proximo.dist < 1000 ? l.mais_proximo.dist + ' m' : (l.mais_proximo.dist/1000).toFixed(1)+' km'}` : 'ninguém em campo';
    } else {
      info = `✅ ${l.presentes.length} presente(s): ${l.presentes.map((p) => esc(p.nome)).join(', ')}`;
    }
    return `<div class="item"><div class="corpo">
      <div class="tit">${icone} ${esc(l.nome)}</div>
      <div class="meta"><span>${esc(l.municipio)}</span>${rot ? `<span>${rot}</span>` : ''}<span>${info}</span></div>
    </div></div>`;
  }).join('') : `<div class="vazio"><p class="mut">${cobAba === 'ausente' ? '🎉 Nenhum escalado ausente!' : cobAba === 'sem' ? '🎉 Todas as seções têm escala!' : 'Nenhuma seção coberta ainda.'}</p></div>`;
}
async function toggleCobertura() {
  cobAberto = !cobAberto;
  el('cob-listas').classList.toggle('oculto', !cobAberto);
  el('cob-btn').textContent = cobAberto ? 'Recolher' : 'Ver detalhes';
  if (cobAberto) await atualizarCobertura(true);
}

// ---- Escala prévia (mediador+): quem cobre cada seção ----
async function abrirEscala() {
  const uf = el('m-uf') ? el('m-uf').value : '', mun = el('m-mun') ? el('m-mun').value : '';
  if (!mun) return toast('Escolha um município para montar a escala.');
  const qe = new URLSearchParams(); if (uf) qe.set('uf', uf); qe.set('municipio', mun);
  const [locais, usuarios, escala] = await Promise.all([
    api('/api/locais-voto?' + qe.toString()), api('/api/usuarios'), api('/api/escala'),
  ]);
  const ls = locais;
  const ativos = usuarios.filter((u) => u.status === 'ativo');
  const porLocal = {}; escala.forEach((e) => (porLocal[e.local_voto_id] || (porLocal[e.local_voto_id] = [])).push(e));
  abrirFolha(`
    <div class="folha-topo"><h4>📋 Escala prévia</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <p class="mut">Defina antes da eleição quem cobre cada seção. Ausência de escalado gera alerta específico no dia.</p>
    <div class="campo"><input id="esc-busca" placeholder="🔎 Buscar seção por nome/município/zona"></div>
    <p class="mut" id="esc-info">${ls.length} seção(ões) · ${escala.length} escalas ativas · ${ls.length > 100 ? '(mostrando 100; refine com a busca)' : ''}</p>
    <div id="esc-lista"></div>`);
  const state = { ls, ativos, porLocal, filtro: '' };
  const renderEsc = () => {
    const f = state.filtro.toLowerCase();
    const filt = f ? state.ls.filter((l) => ((l.nome || '') + (l.municipio || '') + (l.bairro || '') + (l.zona || '') + (l.secao || '')).toLowerCase().includes(f)) : state.ls;
    el('esc-info').textContent = `${filt.length} de ${state.ls.length} seção(ões)`;
    el('esc-lista').innerHTML = filt.slice(0, 100).map((l) => {
      const escalados = state.porLocal[l.id] || [];
      const rot = (l.bairro ? l.bairro + ' · ' : '') + (l.zona ? 'Z' + l.zona : '') + (l.secao ? ' · S' + l.secao : '');
      const opts = state.ativos.filter((u) => !escalados.some((e) => e.usuario_id === u.id))
        .map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join('');
      return `<div class="item" style="flex-direction:column;align-items:stretch;gap:.5rem">
        <div><div class="tit">${esc(l.nome)}</div><div class="meta"><span>${esc(l.municipio)}</span>${rot ? `<span>${rot}</span>` : ''}</div></div>
        <div style="display:flex;flex-wrap:wrap;gap:.35rem">
          ${escalados.map((e) => {
            const nome = (state.ativos.find((u) => u.id === e.usuario_id) || {}).nome || '?';
            return `<span class="pilula">👤 ${esc(nome)} <button data-acao="remover-escala" data-id="${e.id}" data-local="${l.id}" style="background:none;border:none;color:var(--urgente);cursor:pointer;font-weight:700">✕</button></span>`;
          }).join('') || '<span class="mut">Nenhum escalado ainda</span>'}
        </div>
        <div style="display:flex;gap:.4rem">
          <select id="esc-u-${l.id}" style="flex:1;padding:.4rem;border:1px solid var(--linha);border-radius:8px;background:var(--superficie-2);color:var(--tinta)"><option value="">Escalar apoiador…</option>${opts}</select>
          <button class="btn btn-primario btn-sm" data-acao="add-escala" data-local="${l.id}">+</button>
        </div>
      </div>`;
    }).join('') || '<div class="vazio"><p class="mut">Nenhuma seção encontrada.</p></div>';
  };
  renderEsc();
  el('esc-busca').addEventListener('input', (e) => { state.filtro = e.target.value; renderEsc(); });
  // guarda state pra callbacks
  S._esc = state; S._escRerender = renderEsc;
}
async function addEscala(localId) {
  const sel = el('esc-u-' + localId); if (!sel || !sel.value) return;
  try {
    const e = await api('/api/escala', { method: 'POST', body: { local_voto_id: localId, usuario_id: sel.value } });
    if (S._esc) { (S._esc.porLocal[localId] || (S._esc.porLocal[localId] = [])).push(e); S._escRerender(); }
    toast('Escala adicionada.'); atualizarCobertura(true);
  } catch (err) { toast(err.dados && err.dados.erro === 'ja_escalado' ? 'Já escalado neste local.' : 'Não foi possível escalar.'); }
}
async function removerEscala(escalaId, localId) {
  try {
    await api('/api/escala/' + escalaId, { method: 'DELETE' });
    if (S._esc) { S._esc.porLocal[localId] = (S._esc.porLocal[localId] || []).filter((e) => e.id !== escalaId); S._escRerender(); }
    toast('Escala removida.'); atualizarCobertura(true);
  } catch (err) { toast('Não foi possível remover.'); }
}
async function carregarMunicipios(uf) {
  const sel = el('m-mun'); if (!sel) return;
  sel.innerHTML = '<option value="">Todos</option>';
  if (!uf) return;
  let muns = [];
  // Pará: nomes exatamente como na base oficial do TSE (casam com os locais).
  if (uf === 'PA') {
    try { S.dados.municipios = S.dados.municipios || await api('/api/municipios'); muns = S.dados.municipios.map((m) => m.nome); } catch (e) {}
  }
  if (!muns.length) muns = await window.MapaBrasil.listarMunicipios(uf);
  sel.innerHTML = '<option value="">Todos</option>' + muns.map((m) => `<option>${esc(m)}</option>`).join('');
}
// Recorte atual em memória: a atualização automática (15 s) só busca as posições.
let mapaCache = { chave: null, dados: null };
async function atualizarMapa(silencioso) {
  if (!S.mapa) return;
  const uf = el('m-uf') ? el('m-uf').value : '';
  const mun = el('m-mun') ? el('m-mun').value : '';
  const bai = el('m-bairro') ? el('m-bairro').value : '';
  const loc = (el('m-loc') ? el('m-loc').value : '').toLowerCase();
  // O filtro de UF/município/bairro roda no SERVIDOR (base oficial tem milhares de locais).
  const chave = [uf, mun, bai].join('|');
  let dados;
  try {
    if (silencioso === true && mapaCache.chave === chave && mapaCache.dados) {
      const r = await api('/api/mapa?so_pontos=1');
      dados = Object.assign({}, mapaCache.dados, { pontos: r.pontos });
    } else {
      const q = new URLSearchParams(); if (uf) q.set('uf', uf); if (mun) q.set('municipio', mun); if (bai) q.set('bairro', bai);
      dados = await api('/api/mapa' + (q.toString() ? '?' + q.toString() : ''));
    }
    mapaCache = { chave, dados };
  } catch (e) { if (silencioso !== true) toast('Sem permissão ou erro.'); return; }
  // Seletor de bairros oficiais do município (só remonta quando o município muda).
  const selBai = el('m-bairro');
  if (selBai && dados.bairros && selBai.dataset.de !== uf + '|' + mun) {
    selBai.dataset.de = uf + '|' + mun;
    selBai.innerHTML = '<option value="">Todos</option>' + dados.bairros.map((b) =>
      `<option value="${esc(b.chave)}" ${b.chave === bai ? 'selected' : ''}>${esc(b.nome)} (${b.locais})</option>`).join('');
  }
  let pontos = dados.pontos || [];
  const todosLocais = dados.locais || [];
  let locais = todosLocais;
  if (loc) { locais = locais.filter((l) => ((l.nome || '') + (l.endereco || '') + (l.bairro || '') + (l.zona || '') + (l.secao || '')).toLowerCase().includes(loc)); }

  // Classifica cada colaborador pela distância à seção mais próxima:
  // dentro do raio (200 m) => verde; fora => vermelho com "!".
  // O servidor já manda isso calculado contra TODOS os locais; o cálculo
  // abaixo só entra se a resposta vier sem o campo.
  let longeN = 0;
  pontos.forEach((p) => {
    if (typeof p.longe === 'boolean') { if (p.longe) longeN++; return; }
    let melhor = null;
    for (const l of todosLocais) {
      const d = window.MapaBrasil.distanciaM(p.lat, p.lng, l.lat, l.lng);
      if (melhor == null || d < melhor.d) melhor = { d, raio: l.raio_m || 200 };
    }
    if (melhor) { p.dist = melhor.d; p.longe = melhor.d > (melhor.raio || 200); }
    else { p.dist = null; p.longe = false; } // sem seções cadastradas: neutro (verde)
    if (p.longe) longeN++;
  });

  S.mapa.render(pontos, locais, uf, { chave: chave + '|' + loc, destaque: !!bai });
  const cont = el('m-contagem');
  const secoes = locais.reduce((s, l) => s + (l.n_secoes || 1), 0);
  if (cont) cont.textContent = `${pontos.length} em campo · ${longeN} fora da área · ${locais.length} locais · ${secoes} seções`;
  const nota = el('m-nota');
  if (nota) {
    nota.innerHTML = (dados.base_oficial ? 'Fonte dos locais: TSE (Portal de Dados Abertos). ' : '') +
      (dados.sem_posicao ? `<b>${dados.sem_posicao}</b> local(is) deste recorte não têm coordenada no TSE e não aparecem no mapa.` +
        (S.usuario.papel === 'master' ? ' <button class="btn btn-fantasma btn-sm" data-acao="listar-sem-posicao">📍 Posicionar</button>' : '') : '');
  }
}
// ---- Master corrige/define a posição de um local tocando no mapa ----
function folhaSemPosicao() {
  const lista = (mapaCache.dados && mapaCache.dados.lista_sem_posicao) || [];
  abrirFolha(`<div class="folha-topo"><h4>📍 Locais sem coordenada no TSE</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <p class="mut">Escolha o local e depois toque no mapa no ponto certo. A posição fica gravada (e registrada na auditoria).</p>
    <div class="lista">${lista.map((l) => `<div class="item"><div class="corpo"><div class="tit">${esc(l.nome)}</div>
      <div class="meta"><span>${esc(l.bairro || '')}</span><span>${esc(l.endereco || '')}</span><span>Z${esc(l.zona)}</span></div></div>
      <button class="btn btn-primario btn-sm" data-acao="ajustar-posicao" data-id="${esc(l.id)}" data-nome="${esc(l.nome)}">Posicionar</button></div>`).join('') || '<p class="mut">Nenhum.</p>'}</div>`);
}
function iniciarAjustePosicao(id, nome) {
  fecharFolha();
  if (!S.mapa) return;
  cancelarAjuste();
  el('mapa-caixa').insertAdjacentHTML('beforeend', `<div class="faixa-mira" id="faixa-mira"><span>📍 Toque no mapa no lugar certo de <b>${esc(nome)}</b></span><button data-acao="cancelar-ajuste">Cancelar</button></div>`);
  S.mapa.aoClicar(async (lat, lng) => {
    if (!confirm(`Salvar esta posição para “${nome}”?`)) return;
    try { await api('/api/locais-voto/' + encodeURIComponent(id) + '/posicao', { method: 'PUT', body: { lat, lng } }); toast('Posição salva.'); }
    catch (e) { toast('Não foi possível salvar a posição.'); }
    cancelarAjuste(); mapaCache = { chave: null, dados: null }; atualizarMapa();
  });
}
function cancelarAjuste() { if (S.mapa) S.mapa.aoClicar(null); const f = el('faixa-mira'); if (f) f.remove(); }
// ---- Trânsito ao vivo: chave da conta TomTom (só o master cadastra) ----
function folhaTransito() {
  abrirFolha(`<div class="folha-topo"><h4>🚦 Trânsito ao vivo</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <p class="mut">O trânsito vem da TomTom. Crie uma conta gratuita em <b>developer.tomtom.com</b>, copie a sua chave (API Key) e cole aqui.
      No painel da TomTom, restrinja a chave ao endereço do app. A chave fica guardada criptografada no servidor.</p>
    <div class="campo"><label>Chave TomTom (API Key)</label><input id="tt-chave" autocomplete="off" placeholder="cole a chave aqui"></div>
    <button class="btn btn-primario btn-bloco" data-acao="salvar-transito">Salvar e ligar o trânsito</button>
    <button class="btn btn-fantasma btn-bloco" style="margin-top:.5rem" data-acao="remover-transito">Remover a chave</button>`);
}
async function salvarTransito(remover) {
  const chave = remover ? '' : (el('tt-chave') ? el('tt-chave').value.trim() : '');
  if (!remover && !chave) return toast('Cole a chave da TomTom.');
  try {
    await api('/api/config/mapa', { method: 'PUT', body: { tomtom_key: chave } });
    try { localStorage.setItem('cc-transito', chave ? '1' : '0'); } catch (e) {}
    if (S.mapa) { S.mapa.setTransito(chave); S.mapa.setOverlay('transito', !!chave); renderCartaoCamadas(); }
    fecharFolha(); toast(chave ? 'Trânsito ao vivo ligado.' : 'Chave removida.');
  } catch (e) { toast(e.dados && e.dados.erro === 'chave_invalida' ? 'Chave em formato inválido.' : 'Não foi possível salvar.'); }
}

// ===== EQUIPE (aprovacao + convites + cofre + auditoria) =====
async function renderEquipe(c) {
  const usuarios = await api('/api/usuarios');
  S.dados.usuarios = usuarios;
  const pend = usuarios.filter((u) => u.status === 'pendente');
  const ativos = usuarios.filter((u) => u.status === 'ativo');
  S.dados.pendentes = pend.length; renderLateral(); renderBarra();
  const convites = await api('/api/convites').catch(() => []);
  const ehMaster = S.usuario.papel === 'master';
  c.innerHTML = `
    <div class="cabecalho-pg"><div><h3>Equipe</h3><p>Aprovação, convites e segurança</p></div></div>

    <div class="cartao" style="margin-bottom:1rem">
      <div class="tit" style="font-weight:700;margin-bottom:.6rem">Aguardando aprovação ${pend.length ? `<span class="badge" style="background:var(--urgente);color:#fff;padding:.05rem .45rem;border-radius:99px;font-size:.7rem">${pend.length}</span>` : ''}</div>
      ${pend.length ? pend.map((u) => `<div class="item">
        <div class="corpo"><div class="tit">${esc(u.nome)}</div><div class="meta"><span>${esc(u.email)}</span>${u.telefone ? `<span>${esc(u.telefone)}</span>` : ''}<span>${quando(u.criado_em)}</span></div></div>
        <div style="display:flex;gap:.4rem"><button class="btn btn-acento btn-sm" data-acao="aprovar" data-id="${u.id}">Aprovar</button>
        <button class="btn btn-fantasma btn-sm" data-acao="recusar" data-id="${u.id}">Recusar</button></div></div>`).join('') :
        `<p class="mut">Nenhum cadastro pendente. 👍</p>`}
    </div>

    <div class="cartao" style="margin-bottom:1rem">
      <div class="tit" style="font-weight:700;margin-bottom:.6rem">Convites</div>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.7rem">
        ${convites.filter((cv) => cv.ativo).map((cv) => `<span class="pilula" style="font-size:.8rem">${esc(cv.codigo)} · ${cv.usos}/${cv.usos_max}
          <button data-acao="revogar-convite" data-id="${cv.id}" style="background:none;border:none;color:var(--urgente);cursor:pointer">✕</button></span>`).join('') || '<span class="mut">Nenhum convite ativo.</span>'}
      </div>
      <button class="btn btn-fantasma btn-sm" data-acao="novo-convite">+ Gerar convite</button>
    </div>

    <div class="cartao" style="margin-bottom:1rem">
      <div class="tit" style="font-weight:700;margin-bottom:.6rem">Equipe ativa (${ativos.length})</div>
      ${ativos.map((u) => `<div class="item"><div class="corpo"><div class="tit">${esc(u.nome)} <span class="pilula">${u.papel}</span>${u.ver_mapa ? '<span class="pilula">🗺️</span>' : ''}</div>
        <div class="meta"><span>${esc(u.email)}</span></div></div>
        ${u.id !== S.usuario.id && !(u.papel === 'master' && !ehMaster) ? `<button class="btn btn-fantasma btn-sm" data-acao="desativar" data-id="${u.id}">Desativar</button>` : ''}</div>`).join('')}
    </div>

    <div class="cartao" style="margin-bottom:1rem">
      <div class="tit" style="font-weight:700;margin-bottom:.4rem">📜 Auditoria (últimos registros)</div>
      <div id="aud-lista" class="mut">Carregando…</div>
    </div>

    ${ehMaster ? `<div class="cartao" style="margin-bottom:1rem">
      <div class="tit" style="font-weight:700;margin-bottom:.4rem">🚦 Trânsito ao vivo no mapa</div>
      <p class="mut" style="margin:0 0 .8rem">Camada de trânsito (verde, amarelo, vermelho) no Mapa Central. Precisa de uma chave gratuita da TomTom, cadastrada uma única vez.</p>
      <button class="btn btn-fantasma btn-sm" data-acao="abrir-transito">Cadastrar ou trocar a chave</button>
    </div>` : ''}
    <div class="cartao" style="margin-bottom:1rem">
      <div class="tit" style="font-weight:700;margin-bottom:.4rem">🗳️ Base oficial do TSE</div>
      <div id="tse-info" class="mut">Carregando…</div>
    </div>

    ${ehMaster ? `<div class="cartao" style="border-color:var(--urgente)">
      <div class="tit" style="font-weight:700;color:var(--urgente);margin-bottom:.4rem">🔒 Modo Cofre de Emergência</div>
      <p class="mut" style="margin:0 0 .8rem">Em um toque, derruba todas as sessões, congela o app e exige novo login. Reversível. Só contas master.</p>
      ${S.cofre ? `<button class="btn btn-acento btn-bloco" data-acao="cofre-reabrir">Reabrir o sistema</button>` :
        `<button class="btn btn-perigo btn-bloco" data-acao="cofre-ativar">Ativar Modo Cofre</button>`}
    </div>` : ''}`;
  tse('manifest.json').then((m) => {
    const i = el('tse-info'); if (!i) return;
    const l = m.locais[m.ano_locais] || {};
    i.innerHTML = `Pará: <b>${m.municipios.length}</b> municípios · <b>${Number(l.locais || 0).toLocaleString('pt-BR')}</b> locais de votação · <b>${Number(l.secoes || 0).toLocaleString('pt-BR')}</b> seções · <b>${Number(l.eleitores || 0).toLocaleString('pt-BR')}</b> eleitores (cadastro de ${m.ano_locais}).<br>
      Eleições carregadas: ${m.eleicoes.map((e) => esc(e.nome)).join('; ')}.<br>
      ${l.sem_coordenada ? `<b>${l.sem_coordenada}</b> locais vieram sem coordenada do TSE — o master pode posicioná-los no Mapa Central.<br>` : ''}
      Importada em ${new Date(m.gerado_em).toLocaleDateString('pt-BR')}. Para atualizar: <b>npm run tse:importar</b> no computador servidor.`;
  }).catch(() => { const i = el('tse-info'); if (i) i.innerHTML = 'Base não carregada. Rode <b>npm run tse:importar</b> no computador servidor.'; });
  // auditoria
  api('/api/auditoria').then((a) => {
    const l = el('aud-lista'); if (!l) return;
    l.innerHTML = a.slice(0, 30).map((x) => `<div style="font-size:.8rem;padding:.25rem 0;border-bottom:1px solid var(--linha)">
      <b>${esc(x.usuario_nome || 'sistema')}</b> · ${esc(x.acao)} ${x.detalhes ? '· ' + esc(x.detalhes) : ''}
      <span class="q" style="color:var(--tinta-suave)">${quando(x.criado_em)}</span></div>`).join('');
  }).catch(() => {});
}
async function aprovar(id) {
  let papel = 'colaborador';
  if (S.usuario.papel === 'master') { papel = prompt('Papel do usuário (colaborador, coordenador, mediador, master):', 'colaborador') || 'colaborador'; }
  try { await api(`/api/usuarios/${id}/aprovar`, { method: 'POST', body: { papel } }); toast('Usuário aprovado.'); renderConteudo(); }
  catch (e) { toast('Não foi possível aprovar.'); }
}
async function acaoUsuario(id, acao, msg) {
  if (acao !== 'aprovar' && !confirm('Confirmar?')) return;
  try { await api(`/api/usuarios/${id}/${acao}`, { method: 'POST' }); toast(msg); renderConteudo(); }
  catch (e) { toast('Ação não permitida.'); }
}
async function novoConvite() {
  const n = prompt('Quantos usos o convite permite?', '10'); if (n === null) return;
  try { const cv = await api('/api/convites', { method: 'POST', body: { usos_max: Number(n) || 10 } });
    toast('Convite: ' + cv.codigo); renderConteudo(); } catch (e) { toast('Erro.'); }
}
async function cofreAtivar() {
  const senha = prompt('⚠️ ATIVAR MODO COFRE — isto travará o sistema para todos.\nDigite sua senha master para confirmar:');
  if (!senha) return;
  try { await api('/api/cofre/ativar', { method: 'POST', body: { senha } }); S.cofre = true; toast('Modo Cofre ativado.'); renderTopo(); renderConteudo(); }
  catch (e) { toast(e.status === 401 ? 'Senha incorreta.' : 'Erro.'); }
}
async function cofreReabrir() {
  const senha = prompt('Reabrir o sistema. Digite sua senha master:');
  if (!senha) return;
  try { await api('/api/cofre/reabrir', { method: 'POST', body: { senha } }); S.cofre = false; toast('Sistema reaberto.'); renderTopo(); renderConteudo(); }
  catch (e) { toast(e.status === 401 ? 'Senha incorreta.' : 'Erro.'); }
}
function telaCofre() {
  return `<div class="vazio"><div class="ic">🔒</div><p><b>Sistema em Modo Cofre.</b><br>Todas as ações estão travadas.
    ${S.usuario.papel === 'master' ? 'Vá em Equipe › Cofre para reabrir.' : 'Aguarde a coordenação reabrir.'}</p></div>`;
}

// ===== EM CAMPO (localizacao) =====
function widgetCampo() {
  const on = S.usuario.em_campo;
  return `<div class="toggle-campo ${on ? 'ligado' : ''}" style="margin:.5rem 0 1rem">
    ${on ? '<span class="pulso"></span>' : '<span style="font-size:1.3rem">📍</span>'}
    <div style="flex:1"><div style="font-weight:650;font-size:.9rem">${on ? 'Você está em campo' : 'Compartilhar localização'}</div>
      <div class="mut" style="font-size:.76rem">${on ? 'Sua posição aparece no Mapa da Central' : 'Ative ao sair para trabalhar em campo'}</div></div>
    <button class="switch ${on ? 'on' : ''}" data-acao="toggle-campo" aria-label="Alternar em campo"></button></div>`;
}
async function toggleCampo() {
  const ligar = !S.usuario.em_campo;
  if (ligar && !navigator.geolocation) return toast('Este aparelho não tem GPS disponível.');
  try {
    await api('/api/campo', { method: 'POST', body: { ligado: ligar } });
    S.usuario.em_campo = ligar;
    if (ligar) iniciarGeo(); else pararGeo();
    toast(ligar ? 'Modo em campo ligado.' : 'Modo em campo desligado.');
    renderConteudo();
  } catch (e) { toast('Não foi possível alternar.'); }
}
// Localização PRECISA e resistente a falhas:
// - descarta leituras fracas (precisão > 100 m — ruído de wifi/célula);
// - fila com reenvio: se a rede falhar, tenta de novo em 5 s (campo tem 3G ruim);
// - re-arma o watch sozinho se o navegador derrubá-lo.
let geoFila = null, geoRetry = null, geoUltimaBoa = null;
async function geoEnviar(leitura) {
  geoFila = leitura; // fica na fila até confirmar
  try {
    await api('/api/posicao', { method: 'POST', body: leitura });
    if (geoFila === leitura) geoFila = null;
    clearTimeout(geoRetry); geoRetry = null;
  } catch (e) {
    // Rede falhou: re-tenta a leitura mais recente em 5 s.
    clearTimeout(geoRetry);
    geoRetry = setTimeout(() => { if (geoFila && S.usuario && S.usuario.em_campo) geoEnviar(geoFila); }, 5000);
  }
}
function geoAoReceber(pos) {
  const prec = pos.coords.accuracy;
  const leitura = { lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: Math.round(prec || 0) };
  if (isFinite(prec) && prec > 100) {
    // Leitura fraca: guarda como reserva; só envia se ficarmos 30 s sem uma boa.
    if (!geoUltimaBoa || Date.now() - geoUltimaBoa > 30000) geoEnviar(leitura);
    return;
  }
  geoUltimaBoa = Date.now();
  geoEnviar(leitura);
}
function iniciarGeo() {
  pararGeo();
  navigator.geolocation.getCurrentPosition(geoAoReceber, () => toast('Permita o acesso à localização.'),
    { enableHighAccuracy: true, timeout: 15000 });
  S.geoWatch = navigator.geolocation.watchPosition(geoAoReceber,
    () => { // watch caiu (permissão intermitente/economia de bateria): re-arma em 10 s
      clearTimeout(S._geoRearm);
      S._geoRearm = setTimeout(() => { if (S.usuario && S.usuario.em_campo) iniciarGeo(); }, 10000);
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
}
function pararGeo() {
  if (S.geoWatch != null) { navigator.geolocation.clearWatch(S.geoWatch); S.geoWatch = null; }
  clearTimeout(geoRetry); geoRetry = null; clearTimeout(S._geoRearm); geoFila = null;
}

// ============================================================
//        CAMADAS DO MAPA (estilo Google Maps) + 3D + RADAR
// ============================================================
function renderCartaoCamadas() {
  const bases = el('camadas-bases'), overs = el('camadas-overlays');
  if (!bases || !S.mapa) return;
  const est = S.mapa.getEstado();
  const CAM = window.MapaBrasil.CAMADAS;
  bases.innerHTML = Object.keys(CAM).map((k) => `
    <button class="camada-base ${est.camada === k ? 'sel' : ''}" data-acao="set-camada" data-k="${k}">
      <span class="mini mini-${k}"></span>${CAM[k].nome}
    </button>`).join('');
  const OV = [['secoes', '🗳️ Locais de votação'], ['raios', '⭕ Raios 200 m'], ['equipe', '🚶 Equipe'], ['pa', '🗺️ Contorno PA']];
  if (est.temTransito) OV.push(['transito', '🚦 Trânsito ao vivo']);
  overs.innerHTML = OV.map(([k, n]) => `
    <label class="camada-ov"><input type="checkbox" data-acao="set-overlay" data-k="${k}" ${est.overlays[k] ? 'checked' : ''}> ${n}</label>`).join('') +
    (!est.temTransito ? (S.usuario.papel === 'master'
      ? '<button class="btn btn-fantasma btn-sm" style="margin-top:.4rem" data-acao="abrir-transito">🚦 Ativar trânsito ao vivo</button>'
      : '<span class="mut" style="font-size:.74rem">🚦 Trânsito: o master precisa cadastrar a chave.</span>') : '');
}
function setCamada(k) {
  if (!S.mapa) return;
  S.mapa.setCamada(k);
  try { localStorage.setItem('cc-camada', k); } catch (e) {}
  renderCartaoCamadas();
}
function toggleMapa3D() {
  const caixa = el('mapa-caixa'); if (!caixa) return;
  caixa.classList.toggle('tilt');
  const inclinado = caixa.classList.contains('tilt');
  // Inclinado é só para ver: arrastar/zoom ficam travados até desligar o 3D.
  if (S.mapa && S.mapa.travar) S.mapa.travar(inclinado);
  if (inclinado) toast('Vista 3D: toque em 3D de novo para voltar a mover o mapa.');
  const b = el('btn-3d'); if (b) b.classList.toggle('sel', inclinado);
}

// Radar AR: bússola + GPS apontando a seção mais próxima (celular).
let radarAtivo = null;
async function abrirRadar() {
  if (!window.DeviceOrientationEvent || !('ontouchstart' in window)) {
    return abrirFolha(`<div class="folha-topo"><h4>🧭 Radar AR</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="vazio"><div class="ic">🧭</div><p>O Radar usa a bússola e o GPS do <b>celular</b>.<br>Abra esta tela no seu telefone para apontar e encontrar a seção mais próxima.</p></div>`);
  }
  // iOS pede permissão explícita para a bússola.
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    try { const p = await DeviceOrientationEvent.requestPermission(); if (p !== 'granted') return toast('Permita o acesso à bússola.'); }
    catch (e) { return toast('Permita o acesso à bússola.'); }
  }
  abrirFolha(`<div class="folha-topo"><h4>🧭 Radar AR — seção mais próxima</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <div class="radar-caixa">
      <svg viewBox="-60 -60 120 120" class="radar-svg">
        <circle r="54" fill="var(--superficie-2)" stroke="var(--linha)" stroke-width="2"/>
        <circle r="36" fill="none" stroke="var(--linha)" stroke-dasharray="3 3"/>
        <circle r="18" fill="none" stroke="var(--linha)" stroke-dasharray="3 3"/>
        <text y="-44" text-anchor="middle" font-size="8" fill="var(--tinta-suave)" font-weight="700">N</text>
        <g id="radar-seta"><path d="M0 -30 L8 6 L0 0 L-8 6 Z" fill="var(--acento)"/></g>
        <circle r="3.2" fill="var(--primaria)"/>
      </svg>
      <p id="radar-info" class="mut" style="text-align:center">Obtendo GPS e bússola…</p>
    </div>`);
  let pos = null, rumo = 0, alvo = null;
  const atualizar = () => {
    const seta = el('radar-seta'), info = el('radar-info');
    if (!seta || !info) return;
    if (!pos) { info.textContent = 'Aguardando o GPS…'; return; }
    if (!alvo) { info.textContent = 'Nenhuma seção cadastrada.'; return; }
    // Rumo geográfico até o alvo - orientação do aparelho = ângulo da seta.
    const dLon = (alvo.lng - pos.lng) * Math.PI / 180;
    const la1 = pos.lat * Math.PI / 180, la2 = alvo.lat * Math.PI / 180;
    const brg = Math.atan2(Math.sin(dLon) * Math.cos(la2),
      Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLon)) * 180 / Math.PI;
    seta.setAttribute('transform', `rotate(${((brg - rumo) + 360) % 360})`);
    const dist = window.MapaBrasil.distanciaM(pos.lat, pos.lng, alvo.lat, alvo.lng);
    info.innerHTML = `<b>${esc(alvo.nome)}</b><br>${dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(2) + ' km'} · siga a seta`;
  };
  const aoOrientar = (e) => {
    rumo = (e.webkitCompassHeading != null) ? e.webkitCompassHeading : (e.alpha != null ? 360 - e.alpha : 0);
    atualizar();
  };
  window.addEventListener('deviceorientationabsolute', aoOrientar, true);
  window.addEventListener('deviceorientation', aoOrientar, true);
  const watch = navigator.geolocation.watchPosition(async (p) => {
    pos = { lat: p.coords.latitude, lng: p.coords.longitude };
    if (!alvo) {
      try { // seção mais próxima da posição atual
        const d = await api('/api/mapa');
        let melhor = null;
        for (const l of (d.locais || [])) {
          const dd = window.MapaBrasil.distanciaM(pos.lat, pos.lng, l.lat, l.lng);
          if (!melhor || dd < melhor.d) melhor = { d: dd, ...l };
        }
        alvo = melhor;
      } catch (e) {}
    }
    atualizar();
  }, () => { const i = el('radar-info'); if (i) i.textContent = 'Permita o acesso à localização.'; },
  { enableHighAccuracy: true });
  radarAtivo = () => {
    window.removeEventListener('deviceorientationabsolute', aoOrientar, true);
    window.removeEventListener('deviceorientation', aoOrientar, true);
    navigator.geolocation.clearWatch(watch);
    radarAtivo = null;
  };
}

// ============================================================
//     RECADOS DIRETOS (clique no colaborador -> popup do master)
// ============================================================
// Clique numa seção: traçar rota (abre app de mapas do aparelho) + escalar.
function folhaSecao(sec) {
  if (!sec || !isFinite(sec.lat)) return;
  const rota = `https://www.google.com/maps/dir/?api=1&destination=${sec.lat},${sec.lng}&travelmode=driving`;
  abrirFolha(`<div class="folha-topo"><h4>🗳️ ${esc(sec.nome)}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <p class="mut">${esc(sec.sub || '')}</p>
    ${sec.local && sec.local.endereco ? `<p class="mut">📍 ${esc(sec.local.endereco)}${sec.local.secao ? ' · seções ' + esc(sec.local.secao) : ''}</p>` : ''}
    <a class="btn btn-primario btn-bloco" href="${rota}" target="_blank" rel="noopener" style="margin-bottom:.5rem">🧭 Traçar rota até aqui</a>
    ${podeVer('mediador') ? `<button class="btn btn-fantasma btn-bloco" style="margin-bottom:.5rem" data-acao="escalar-secao" data-id="${sec.id}" data-nome="${esc(sec.nome)}">📋 Escalar apoiador aqui</button>` : ''}
    ${podeVer('coordenador') && sec.local && sec.local.oficial ? `<button class="btn btn-fantasma btn-bloco" style="margin-bottom:.5rem" data-acao="analise-local" data-id="${esc(sec.id)}">📊 Votos e eleitorado deste local</button>` : ''}
    ${S.usuario.papel === 'master' ? `<button class="btn btn-fantasma btn-bloco" data-acao="ajustar-posicao" data-id="${esc(sec.id)}" data-nome="${esc(sec.nome)}">📍 Corrigir posição no mapa</button>` : ''}`);
}
function folhaRecado(usuarioId, nome) {
  abrirFolha(`<div class="folha-topo"><h4>✉️ Aviso para ${esc(primeiroNome(nome))}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    <p class="mut">${esc(nome)} recebe o aviso no app (sino 🔔) em até 20 segundos.</p>
    <div class="campo"><label>Mensagem</label><textarea id="rec-texto" maxlength="1000" placeholder="Ex.: Vá para a seção Z001 — está descoberta."></textarea></div>
    <button class="btn btn-primario btn-bloco" data-acao="enviar-recado" data-id="${usuarioId}">Enviar aviso</button>`);
  const t = el('rec-texto'); if (t) t.focus();
}
async function enviarRecado(usuarioId) {
  const texto = (el('rec-texto') ? el('rec-texto').value : '').trim();
  if (!texto) return toast('Escreva a mensagem.');
  try { await api('/api/recados', { method: 'POST', body: { para_id: usuarioId, texto } });
    fecharFolha(); toast('Aviso enviado. ✉️'); }
  catch (e) { toast('Não foi possível enviar.'); }
}
async function verificarRecados(silencioso) {
  if (!S.usuario) return;
  let d; try { d = await api('/api/recados'); } catch (e) { return; }
  const antes = S.dados.naoLidos || 0;
  S.dados.naoLidos = d.nao_lidos; S.dados.recados = d.recados;
  const badge = el('badge-recados');
  if (badge) { badge.textContent = d.nao_lidos; badge.classList.toggle('oculto', !d.nao_lidos); }
  if (!silencioso && d.nao_lidos > antes) toast('🔔 Novo aviso da coordenação!');
}
function folhaRecados() {
  const lista = S.dados.recados || [];
  abrirFolha(`<div class="folha-topo"><h4>🔔 Avisos recebidos</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
    ${lista.length ? `<div class="lista">${lista.map((r) => `
      <div class="item" style="${r.lido_em ? 'opacity:.6' : ''}"><div class="corpo">
        <div class="tit">${r.lido_em ? '' : '🔵 '}${esc(primeiroNome(r.de_nome))} <span class="mut" style="font-weight:400">· ${quando(r.criado_em)}</span></div>
        <div style="white-space:pre-wrap;font-size:.9rem">${esc(r.texto)}</div></div>
        ${!r.lido_em ? `<button class="btn btn-fantasma btn-sm" data-acao="recado-lido" data-id="${r.id}">✓ Lido</button>` : ''}
      </div>`).join('')}</div>` : '<div class="vazio"><div class="ic">🔔</div><p>Nenhum aviso.</p></div>'}`);
}
async function marcarRecadoLido(id) {
  try { await api('/api/recados/' + id + '/lido', { method: 'POST' }); await verificarRecados(true); folhaRecados(); }
  catch (e) {}
}

// inserir widget de campo no topo de algumas abas
const _rc = renderConteudo;
renderConteudo = async function () {
  await _rc();
  if (['ocorrencias', 'pessoas', 'mural'].includes(S.aba) && S.usuario) {
    const c = el('conteudo'); const cab = c.querySelector('.cabecalho-pg');
    if (cab) cab.insertAdjacentHTML('afterend', widgetCampo());
  }
};

// ============================================================
//                    IMPRESSAO (geral e individual)
// ============================================================
function cabecalhoImpressao(sub) {
  return `<div class="imp-cab"><div class="imp-marca">CC</div>
    <div><h1>Campanha Conecta</h1><p>${esc(sub)}</p></div>
    <div class="imp-data">${new Date().toLocaleString('pt-BR')}</div></div>`;
}
function blocoOcImpressao(o, completo) {
  const fotos = (o.fotos || []).map((f) => `<img src="${urlFoto(f)}" alt="">`).join('');
  return `<div class="imp-oc">
    <div class="imp-oc-tit"><span class="imp-prio p-${o.prioridade}">${o.prioridade}</span> ${esc(o.titulo)}</div>
    <div class="imp-meta">${STATUS[o.status] || o.status} · ${esc(catNome(o.categoria))}
      ${o.local_texto ? '· 📍 ' + esc(o.local_texto) : ''} · aberta por ${esc(o.autor_nome)}
      ${o.responsavel_nome ? '· responsável: ' + esc(o.responsavel_nome) : ''} · ${new Date(o.criado_em).toLocaleString('pt-BR')}</div>
    ${completo && o.descricao ? `<p>${esc(o.descricao)}</p>` : ''}
    ${completo && fotos ? `<div class="imp-fotos">${fotos}</div>` : ''}
    ${completo && (o.eventos || []).length ? `<div class="imp-eventos"><b>Histórico:</b>${o.eventos.map((e) =>
      `<div>• ${esc(primeiroNome(e.autor_nome))} (${new Date(e.criado_em).toLocaleString('pt-BR')})${e.texto ? ': ' + esc(e.texto) : ' — ' + e.tipo}</div>`).join('')}</div>` : ''}
  </div>`;
}
function dispararImpressao(html) {
  const area = el('area-impressao');
  // Limpeza idempotente: garante estado limpo mesmo se o 'afterprint'
  // anterior nunca disparou (WebViews móveis às vezes não o emitem).
  document.body.classList.remove('imprimindo'); area.innerHTML = '';
  area.innerHTML = html;
  document.body.classList.add('imprimindo');
  const limpar = () => { document.body.classList.remove('imprimindo'); area.innerHTML = ''; window.removeEventListener('afterprint', limpar); window.removeEventListener('focus', limparTarde); };
  const limparTarde = () => setTimeout(limpar, 500); // fallback: volta do diálogo sem afterprint
  window.addEventListener('afterprint', limpar);
  window.addEventListener('focus', limparTarde, { once: true });
  // Espera as fotos do relatório carregarem (com teto de 4 s) antes de imprimir.
  const imgs = [...area.querySelectorAll('img')];
  const prontas = Promise.all(imgs.map((im) => (im.decode ? im.decode() : Promise.resolve()).catch(() => {})));
  Promise.race([prontas, new Promise((r) => setTimeout(r, 4000))]).then(() => window.print());
}
async function imprimirOcorrenciasGeral() {
  const lista = await api('/api/ocorrencias');
  const filt = filtroOc === 'todas' ? lista : lista.filter((o) => o.status === filtroOc);
  const LIM = 300; // relatório gigante travaria a aba
  const resumo = `${filt.length} ocorrência(s) — ${filtroOc === 'todas' ? 'todas' : STATUS[filtroOc] || filtroOc}` +
    (filt.length > LIM ? ` (mostrando as ${LIM} mais recentes)` : '');
  dispararImpressao(cabecalhoImpressao('Relatório geral de ocorrências · ' + resumo) +
    filt.slice(0, LIM).map((o) => blocoOcImpressao(o, false)).join(''));
  toast('Preparando impressão…');
}
// Relatório de desempenho / números do dia (imprime → salvar como PDF).
async function imprimirDesempenho() {
  let d; try { d = await api('/api/desempenho'); } catch (e) { return toast('Não foi possível gerar.'); }
  const h = d.hoje;
  const linhas = d.ranking.map((r, i) => `<tr><td>${i + 1}º</td><td>${esc(r.nome)}</td><td>${esc(r.papel)}</td>
    <td style="text-align:center">${r.criadas}</td><td style="text-align:center">${r.resolvidas}</td>
    <td style="text-align:center">${r.pessoas}</td><td style="text-align:center"><b>${r.pontos}</b></td></tr>`).join('');
  const notaCap = d.total_ativos && d.total_ativos > d.ranking.length
    ? `<p style="font-size:10px;color:#666">Mostrando os ${d.ranking.length} primeiros de ${d.total_ativos} membros ativos.</p>` : '';
  dispararImpressao(cabecalhoImpressao('Relatório de desempenho da equipe') + notaCap + `
    <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:12px">
      <tr><td style="padding:6px;border:1px solid #ccc"><b>${h.ocorrencias_criadas}</b> ocorrências abertas hoje</td>
      <td style="padding:6px;border:1px solid #ccc"><b>${h.ocorrencias_resolvidas}</b> resolvidas hoje</td>
      <td style="padding:6px;border:1px solid #ccc"><b>${h.pessoas_cadastradas}</b> pessoas hoje</td>
      <td style="padding:6px;border:1px solid #ccc"><b>${d.tempo_medio_h != null ? d.tempo_medio_h + 'h' : '—'}</b> tempo médio</td></tr></table>
    <table style="width:100%;border-collapse:collapse;font-size:11px">
      <tr style="background:#eef">${['#', 'Nome', 'Papel', 'Abertas', 'Resolvidas', 'Pessoas', 'Pontos'].map((c) => `<th style="padding:5px;border:1px solid #ccc;text-align:left">${c}</th>`).join('')}</tr>
      ${linhas}</table>`);
  toast('Preparando relatório…');
}
// Relatório de cobertura eleitoral (dia da eleição) → PDF.
async function imprimirCobertura() {
  const uf = el('m-uf') ? el('m-uf').value : ''; const mun = el('m-mun') ? el('m-mun').value : '';
  const q = new URLSearchParams(); if (uf) q.set('uf', uf); if (mun) q.set('municipio', mun);
  let d; try { d = await api('/api/cobertura' + (q.toString() ? '?' + q.toString() : '')); } catch (e) { return toast('Não foi possível gerar.'); }
  const sub = 'Cobertura eleitoral' + (mun ? ' — ' + mun : uf ? ' — ' + uf : '');
  const secao = (titulo, cor, itens, tipo) => itens.length ? `
    <h3 style="font-size:13px;color:${cor};margin:10px 0 4px">${titulo} (${itens.length})</h3>
    <table style="width:100%;border-collapse:collapse;font-size:10px">
      ${itens.map((l) => `<tr><td style="padding:3px 5px;border:1px solid #ddd">${esc(l.nome)}</td>
        <td style="padding:3px 5px;border:1px solid #ddd">${esc(l.municipio || '')} ${l.zona ? 'Z' + esc(l.zona) : ''} ${l.secao ? 'S' + esc(l.secao) : ''}</td>
        <td style="padding:3px 5px;border:1px solid #ddd">${tipo === 'ausente' ? 'escalado: ' + esc((l.escalados_ausentes || []).map((e) => e.nome).join(', '))
          : tipo === 'sem' ? (l.mais_proximo ? 'mais próx.: ' + esc(l.mais_proximo.nome) + ' (' + (l.mais_proximo.dist < 1000 ? l.mais_proximo.dist + 'm' : (l.mais_proximo.dist / 1000).toFixed(1) + 'km') + ')' : 'ninguém em campo')
          : (l.presentes || []).map((p) => esc(p.nome)).join(', ')}</td></tr>`).join('')}
    </table>` : '';
  dispararImpressao(cabecalhoImpressao(sub) + `
    <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px"><tr>
      <td style="padding:6px;border:1px solid #ccc">Total: <b>${d.total}</b></td>
      <td style="padding:6px;border:1px solid #ccc;color:#0a7">Cobertas: <b>${d.cobertos}</b></td>
      <td style="padding:6px;border:1px solid #ccc;color:#b58900">Escaladas ausentes: <b>${d.escalados_ausentes}</b></td>
      <td style="padding:6px;border:1px solid #ccc;color:#c00">Sem escala: <b>${d.sem_escala}</b></td>
      <td style="padding:6px;border:1px solid #ccc">Em campo: <b>${d.em_campo}</b></td></tr></table>
    ${secao('⚠️ Escaladas mas ausentes', '#b58900', d.lista_escalados_ausentes, 'ausente')}
    ${secao('🔴 Sem escala', '#c00', d.lista_sem_escala, 'sem')}
    ${secao('🟢 Cobertas', '#0a7', d.lista_cobertos, 'cob')}`);
  toast('Preparando relatório…');
}
async function imprimirOcorrencia(id) {
  const lista = await api('/api/ocorrencias');
  const o = lista.find((x) => x.id === id); if (!o) return;
  dispararImpressao(cabecalhoImpressao('Ocorrência individual') + blocoOcImpressao(o, true));
  toast('Preparando impressão…');
}

// ============================================================
//                    DELEGACAO DE EVENTOS
// ============================================================
document.addEventListener('click', (ev) => {
  const alvo = ev.target.closest('[data-acao]'); if (!alvo) return;
  const a = alvo.dataset.acao, id = alvo.dataset.id;
  const acoes = {
    'ir-registro': () => { modoEntrada = 'registro'; telaEntrada(); },
    'ir-login': () => { modoEntrada = 'login'; telaEntrada(); },
    login: fazerLogin, registrar,
    conta: folhaConta, 'salvar-senha': salvarSenha,
    '2fa-iniciar': iniciar2fa, '2fa-ativar': ativar2fa, '2fa-desativar': desativar2fa,
    tema: alternarTema, sair: sair,
    aba: () => { S.aba = alvo.dataset.aba; if (S.aba !== 'mapa') { clearInterval(S.mapaTimer); if (S.mapa && S.mapa.destruir) { S.mapa.destruir(); S.mapa = null; } } renderTudo(); },
    'mais-abas': menuMaisAbas,
    'ir-aba': () => { S.aba = alvo.dataset.aba; fecharFolha(); if (S.aba !== 'mapa') { clearInterval(S.mapaTimer); if (S.mapa && S.mapa.destruir) { S.mapa.destruir(); S.mapa = null; } } renderTudo(); },
    'fechar-folha': fecharFolha,
    'nova-oc': folhaNovaOc, 'salvar-oc': salvarOc, 'abrir-oc': () => abrirOc(id), 'salvar-evento': () => salvarEvento(id),
    'filtro-oc': () => { filtroOc = alvo.dataset.f; renderConteudo(); },
    'nova-pessoa': folhaNovaPessoa, 'salvar-pessoa': salvarPessoa, 'apagar-pessoa': () => apagarPessoa(id),
    'novo-aviso': folhaNovoAviso, 'salvar-aviso': salvarAviso,
    'atualizar-mapa': () => { atualizarMapa(); atualizarCobertura(); },
    'cob-alternar': toggleCobertura,
    'cob-aba': () => { cobAba = alvo.dataset.t; if (cobUlt) renderCobLista(cobUlt); },
    'abrir-escala': abrirEscala,
    'add-escala': () => addEscala(alvo.dataset.local),
    'remover-escala': () => removerEscala(id, alvo.dataset.local),
    'zoom-mais': () => S.mapa && S.mapa.zoom(0.8),
    'zoom-menos': () => S.mapa && S.mapa.zoom(1.25),
    'zoom-reset': () => S.mapa && S.mapa.reset(),
    'mapa-3d': toggleMapa3D,
    'abrir-radar': abrirRadar,
    'abrir-camadas': () => { const cc = el('camadas-cartao'); if (cc) { cc.classList.toggle('oculto'); renderCartaoCamadas(); } },
    'set-camada': () => setCamada(alvo.dataset.k),
    'set-overlay': () => { if (S.mapa) S.mapa.setOverlay(alvo.dataset.k, alvo.checked); if (alvo.dataset.k === 'transito') { try { localStorage.setItem('cc-transito', alvo.checked ? '1' : '0'); } catch (e) {} } },
    'abrir-recados': folhaRecados,
    'recado-lido': () => marcarRecadoLido(id),
    'enviar-recado': () => enviarRecado(id),
    'escalar-secao': () => { fecharFolha(); if (typeof abrirEscala === 'function') { abrirEscala(); setTimeout(() => { const bq = el('esc-busca'); if (bq) { bq.value = alvo.dataset.nome; bq.dispatchEvent(new Event('input')); } }, 400); } },
    'imprimir-oc-geral': imprimirOcorrenciasGeral,
    'imprimir-oc': () => imprimirOcorrencia(id),
    'imprimir-desempenho': imprimirDesempenho,
    'imprimir-cobertura': imprimirCobertura,
    aprovar: () => aprovar(id), recusar: () => acaoUsuario(id, 'recusar', 'Recusado.'),
    desativar: () => acaoUsuario(id, 'desativar', 'Desativado.'),
    'novo-convite': novoConvite, 'revogar-convite': () => api(`/api/convites/${id}/revogar`, { method: 'POST' }).then(() => { toast('Convite revogado.'); renderConteudo(); }),
    'cofre-ativar': cofreAtivar, 'cofre-reabrir': cofreReabrir,
    'toggle-campo': toggleCampo,
    'listar-sem-posicao': folhaSemPosicao,
    'ajustar-posicao': () => iniciarAjustePosicao(id, alvo.dataset.nome),
    'cancelar-ajuste': cancelarAjuste,
    'abrir-transito': folhaTransito,
    'salvar-transito': () => salvarTransito(false),
    'remover-transito': () => salvarTransito(true),
  };
  // preventDefault desfaria o toggle de checkboxes (ex.: sobreposições do mapa)
  const fn = acoes[a] || (EXT.acoes[a] ? () => EXT.acoes[a](alvo, ev) : null);
  if (fn) { if (alvo.tagName !== 'INPUT' && alvo.tagName !== 'SELECT' && alvo.tagName !== 'TEXTAREA' && alvo.tagName !== 'LABEL') ev.preventDefault(); fn(); }
});
// Campos dos módulos novos: <select data-mudar="acao"> / <input data-mudar="acao">
document.addEventListener('change', (ev) => {
  const alvo = ev.target.closest('[data-mudar]'); if (!alvo) return;
  const f = EXT.mudancas[alvo.dataset.mudar]; if (f) f(alvo, ev);
});
el('overlay').addEventListener('click', (e) => { if (e.target === el('overlay')) fecharFolha(); });
document.addEventListener('keydown', (e) => {
  if (modoEntrada && el('entrada').style.display !== 'none' && e.key === 'Enter') {
    if (el('e-codigo') || el('e-senha')) fazerLogin(); else if (el('r-senha')) registrar();
  }
});

function alternarTema() {
  const atual = document.documentElement.getAttribute('data-tema');
  const novo = atual === 'escuro' ? 'claro' : 'escuro';
  document.documentElement.setAttribute('data-tema', novo);
  try { localStorage.setItem('cc-tema', novo); } catch (e) {}
}
async function sair() {
  pararGeo(); clearInterval(S.mapaTimer);
  try { await api('/api/logout', { method: 'POST' }); } catch (e) {}
  S.usuario = null; modoEntrada = 'login'; telaEntrada('Sessão encerrada.');
}

// ============================================================
//                        INIT
// ============================================================
async function iniciarApp() {
  try { const t = localStorage.getItem('cc-tema'); if (t) document.documentElement.setAttribute('data-tema', t); } catch (e) {}
  if ('serviceWorker' in navigator && !window.API_DEMO) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try {
    const st = await api('/api/estado');
    S.cofre = st.cofre_ativo;
    if (st.logado) { S.usuario = st.usuario; entrarNoApp(); }
    else telaEntrada();
  } catch (e) { telaEntrada(); }
}
