'use strict';
/* CAMPANHA CONECTA — DEMONSTRAÇÃO.
   "Servidor" simulado dentro do navegador (localStorage): imita as rotas do
   server.js para o mesmo app rodar como página estática. Os locais de votação,
   votos e perfil do eleitorado são os arquivos OFICIAIS do TSE (dados/tse/).
   Pessoas, ocorrências e posições da equipe são de exemplo e ficam só neste
   navegador. Não use a demonstração para dados reais. */
(function () {
  const Comum = window.CCComum;
  const MODO = document.documentElement.dataset.demo === 'usuario' ? 'usuario' : 'master';
  const CHAVE = 'cc-demo-v4', CHAVE_SESSAO = 'cc-demo-sessao-' + MODO, CHAVE_FOTOS = 'cc-demo-fotos';
  window.CC_TSE_BASE = 'dados/tse/';
  window.CC_BASE = '';
  window.CC_MODO = MODO === 'master' ? 'master' : 'apoiador';
  window.CC_URL_CADASTRO = new URL('cadastro.html', location.href).href.split('?')[0];
  window.CCExt = window.CCExt || { abas: [], telas: {}, acoes: {}, mudancas: {} };

  const agora = () => new Date().toISOString();
  const uid = () => 'id' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  const NIVEL = { colaborador: 1, coordenador: 2, mediador: 3, master: 4 };
  const erro = (status, e, extra) => Promise.reject({ status, dados: Object.assign({ erro: e }, extra || {}) });
  const hojeLocal = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Belem' });
  const emDias = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Belem' });
  function distanciaM(la1, lo1, la2, lo2) {
    const R = 6371000, r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
    const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  // ---------- TOTP real (Web Crypto) — funciona com Google Authenticator/Authy ----------
  const _B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function randB32(n=32){const a=crypto.getRandomValues(new Uint8Array(n));let s='';for(const x of a)s+=_B32[x%32];return s}
  function b32Bytes(s){let bits='';for(const c of s.toUpperCase()){const v=_B32.indexOf(c);if(v<0)continue;bits+=v.toString(2).padStart(5,'0')}const by=[];for(let i=0;i+8<=bits.length;i+=8)by.push(parseInt(bits.substr(i,8),2));return new Uint8Array(by)}
  async function totpCode(sec,ct){const k=await crypto.subtle.importKey('raw',b32Bytes(sec),{name:'HMAC',hash:'SHA-1'},false,['sign']);const buf=new ArrayBuffer(8),dv=new DataView(buf);dv.setUint32(4,ct>>>0);dv.setUint32(0,Math.floor(ct/2**32));const sig=new Uint8Array(await crypto.subtle.sign('HMAC',k,buf));const o=sig[19]&0xf;const bin=((sig[o]&0x7f)<<24)|(sig[o+1]<<16)|(sig[o+2]<<8)|sig[o+3];return (bin%1000000).toString().padStart(6,'0')}
  async function totpVerify(sec,code){code=String(code||'').replace(/\s/g,'');if(!/^\d{6}$/.test(code))return false;const st=Math.floor(Date.now()/1000/30);for(let i=-1;i<=1;i++){if(await totpCode(sec,st+i)===code)return true}return false}
  function otpauth(sec,acc){return `otpauth://totp/${encodeURIComponent('Campanha Conecta:'+acc)}?secret=${sec}&issuer=Campanha%20Conecta&period=30&digits=6&algorithm=SHA1`}

  // ---------- base oficial do TSE ----------
  let MAN = null, LOCAIS = [], IND = new Map(), basePronta = null;
  function carregarBase() {
    if (!basePronta) basePronta = (async () => {
      MAN = await (await fetch(window.CC_TSE_BASE + 'manifest.json')).json();
      const j = await (await fetch(window.CC_TSE_BASE + `locais-${MAN.ano_locais}.json`)).json();
      LOCAIS = Comum.montarLocaisTse(j);
      IND = new Map(LOCAIS.map((l) => [l.id, l]));
    })().catch((e) => { basePronta = null; throw e; });
    return basePronta;
  }

  // ---------- banco (localStorage) ----------
  let DB = null;
  const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { return null; } };
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(DB)); } catch (e) {} };
  const fotos = () => { try { return JSON.parse(localStorage.getItem(CHAVE_FOTOS) || '{}'); } catch (e) { return {}; } };
  window.CC_FOTO = (id) => fotos()[id] || '';
  function semear() {
    const d = { v: 4, usuarios: [], convites: [], ocorrencias: [], pessoas: [], avisos: [], posicoes: [], locais_voto: [], locais_ajustes: {}, escala: [], recados: [], auditoria: [],
      atendimentos: [], atividades: [], metas: [], enquetes: [], links_cadastro: [], apuracao: [], config: { cofre_ativo: false, tomtom_key: '', apelidos: {} } };
    const mk = (nome, email, papel, mapa, status) => { const u = { id: uid(), nome, email, telefone: '', papel, area_id: null, status: status || 'ativo', ver_mapa: !!mapa, em_campo: false, senha: 'demo', criado_em: agora() }; d.usuarios.push(u); return u; };
    const master = mk('Você (Master)', 'master@demo', 'master', true);
    const sofia = mk('Mediadora Sofia', 'sofia@demo', 'mediador', true);
    const ana = mk('Ana (campo)', 'ana@demo', 'colaborador');
    const bruno = mk('Bruno (campo)', 'bruno@demo', 'colaborador');
    const carla = mk('Carla (campo)', 'carla@demo', 'colaborador');
    mk('João Novato', 'joao@demo', 'colaborador', false, 'pendente');
    d.convites.push({ id: uid(), codigo: 'CAMPANHA1', usos: 2, usos_max: 50, ativo: true, criado_em: agora() });
    // Posições de exemplo em cima de locais OFICIAIS (Abaetetuba e Belém).
    const doMun = (m, b) => LOCAIS.filter((l) => l.municipio === m && !l.sem_posicao && (!b || l.bairro === b));
    const alg = doMun('Abaetetuba', 'Algodoal'), avi = doMun('Abaetetuba', 'Aviação'), bel = doMun('Belém');
    const pos = (u, lat, lng, prec) => { u.em_campo = true; d.posicoes.push({ id: uid(), usuario_id: u.id, lat, lng, precisao: prec || 12, criado_em: agora() }); };
    if (alg[0]) pos(ana, alg[0].lat + 0.0004, alg[0].lng + 0.0003);          // perto -> verde
    if (avi[0]) pos(carla, avi[0].lat + 0.006, avi[0].lng + 0.007, 45);       // longe -> vermelho com "!"
    if (bel[0]) pos(bruno, bel[0].lat - 0.0003, bel[0].lng + 0.0004);         // perto -> verde
    if (alg[0]) d.escala.push({ id: uid(), local_voto_id: alg[0].id, usuario_id: ana.id, criado_em: agora() });
    if (avi[0]) d.escala.push({ id: uid(), local_voto_id: avi[0].id, usuario_id: carla.id, criado_em: agora() });
    const consent = (via) => ({ ok: true, em: agora(), finalidade: 'Contato e comunicação da campanha', via });
    const pes = (o) => { const p = Object.assign({ id: uid(), telefone: '', bairro: '', municipio: 'Abaetetuba', tags: [], origem: '', classificacao: 'apoiador', lideranca_id: '', local_voto_id: '', local_voto_nome: '', nascimento: '', email: '', meta_votos: 0, observacoes: '', via: 'app', consentimento: consent('registrado pela equipe'), cadastrado_por: ana.id, criado_em: agora() }, o); d.pessoas.push(p); return p; };
    const lour = pes({ nome: 'Dona Lourdes (exemplo)', telefone: '(91) 90000-0001', bairro: 'Algodoal', classificacao: 'lideranca', meta_votos: 150, nascimento: `1968-${emDias(3).slice(5)}`, tags: ['líder comunitária'] });
    const raim = pes({ nome: 'Seu Raimundo (exemplo)', telefone: '(91) 90000-0002', bairro: 'Aviação', classificacao: 'lideranca', meta_votos: 90, cadastrado_por: bruno.id });
    pes({ nome: 'Maria da Conceição (exemplo)', telefone: '(91) 90000-0003', bairro: 'Algodoal', lideranca_id: lour.id, local_voto_id: alg[0] ? alg[0].id : '', local_voto_nome: alg[0] ? alg[0].nome : '', nascimento: `1985-${emDias(0).slice(5)}` });
    pes({ nome: 'Pedro Alves (exemplo)', telefone: '(91) 90000-0004', bairro: 'Algodoal', lideranca_id: lour.id, tags: ['motorista'] });
    pes({ nome: 'Joana Castro (exemplo)', telefone: '(91) 90000-0005', bairro: 'Aviação', lideranca_id: raim.id, classificacao: 'voluntario', cadastrado_por: bruno.id });
    pes({ nome: 'Carlos Indeciso (exemplo)', telefone: '(91) 90000-0006', bairro: 'Centro', classificacao: 'indeciso', cadastrado_por: carla.id });
    const oc = (t, cat, pri, st, local, autor, resp) => d.ocorrencias.push({ id: uid(), titulo: t, descricao: 'Registro de exemplo para você testar o fluxo de ocorrências.', categoria: cat, prioridade: pri, status: st, local_texto: local, area_id: null,
      autor_id: autor.id, autor_nome: autor.nome, responsavel_id: resp ? resp.id : null, responsavel_nome: resp ? resp.nome : null, fotos: [], eventos: [], criado_em: agora(), resolvido_em: st === 'resolvida' ? agora() : null });
    oc('Poste apagado na Trav. Padre Pimentel', 'iluminacao', 'alta', 'aberta', 'Algodoal', ana, null);
    oc('Eleitor pede cadeira de rodas', 'demanda', 'urgente', 'em_andamento', 'Aviação', bruno, master);
    oc('Faixa danificada no comitê', 'interno', 'baixa', 'resolvida', 'Centro', carla, null);
    d.avisos.push({ id: uid(), titulo: 'Bem-vindo à demonstração', corpo: 'Tudo aqui é de exemplo e fica só neste navegador. Os locais de votação, votos e eleitorado são dados oficiais do TSE.', autor_nome: master.nome, fixado: true, criado_em: agora() });
    const base = (o) => Object.assign({ id: uid(), criado_por: master.id, criado_em: agora(), atualizado_em: agora() }, o);
    d.atendimentos.push(base({ solicitante: 'Dona Zefa (exemplo)', telefone: '(91) 90000-0010', tema: 'infraestrutura', descricao: 'Rua sem iluminação há duas semanas.', municipio: 'Abaetetuba', bairro: 'Algodoal', responsavel_id: sofia.id, prazo: emDias(4), status: 'andamento', prioridade: 'alta', retorno: '', historico: [{ em: agora(), por: master.id, texto: 'Atendimento aberto' }] }));
    d.atendimentos.push(base({ solicitante: 'Sr. Antônio (exemplo)', telefone: '', tema: 'saude', descricao: 'Precisa de transporte para consulta.', municipio: 'Abaetetuba', bairro: 'Aviação', responsavel_id: ana.id, criado_por: ana.id, prazo: emDias(-2), status: 'aberto', prioridade: 'media', retorno: '', historico: [] }));
    d.atividades.push(base({ tipo: 'reuniao', titulo: 'Reunião com moradores do Algodoal', data: emDias(2), hora: '19:00', municipio: 'Abaetetuba', bairro: 'Algodoal', local: 'Centro comunitário', participantes: 0, descricao: '', responsavel_id: sofia.id, status: 'planejada' }));
    d.atividades.push(base({ tipo: 'caminhada', titulo: 'Caminhada na Aviação', data: emDias(-5), hora: '08:00', municipio: 'Abaetetuba', bairro: 'Aviação', local: '', participantes: 60, descricao: '', responsavel_id: master.id, status: 'realizada' }));
    d.enquetes.push(base({ pergunta: 'Qual bairro recebe a próxima caminhada?', opcoes: ['Algodoal', 'Aviação', 'Francilândia'], encerrada: false, votos: { [ana.id]: 0, [bruno.id]: 1 } }));
    d.metas.push(base({ nivel: 'municipio', municipio: 'Abaetetuba', cd_mun: 4014, meta_votos: 3000, ref_votos: 0, ref_rotulo: '', observacao: 'Meta de exemplo' }));
    d.metas.push(base({ nivel: 'bairro', municipio: 'Abaetetuba', cd_mun: 4014, bairro: 'Algodoal', bairro_chave: 'ALGODOAL', meta_votos: 300, ref_votos: 0 }));
    d.links_cadastro.push(base({ titulo: 'Amigos do Algodoal', lideranca_id: lour.id, lideranca_nome: lour.nome, municipio: 'Abaetetuba', ativo: true, codigo: 'ALGODOAL1', usos: 0 }));
    d.auditoria.push({ id: uid(), usuario_nome: 'sistema', acao: 'demo_iniciada', detalhes: '', criado_em: agora() });
    return d;
  }
  function aud(nome, acao, det) { DB.auditoria.push({ id: uid(), usuario_nome: nome || 'sistema', acao, detalhes: det || '', criado_em: agora() }); if (DB.auditoria.length > 400) DB.auditoria = DB.auditoria.slice(-400); }
  const pub = (u) => (u ? { id: u.id, nome: u.nome, email: u.email, telefone: u.telefone, papel: u.papel, area_id: u.area_id, status: u.status, ver_mapa: u.ver_mapa, em_campo: u.em_campo, duas_etapas: !!u.twofa_ativo, criado_em: u.criado_em } : null);

  // ---------- locais (oficiais + manuais + ajustes) ----------
  function todosLocais() {
    const aj = DB.locais_ajustes || {};
    return LOCAIS.map((l) => (aj[l.id] ? Object.assign({}, l, { lat: aj[l.id].lat, lng: aj[l.id].lng, sem_posicao: false, ajustado: true }) : l))
      .concat((DB.locais_voto || []).map((l) => Object.assign({}, l, { bairro_chave: Comum.chaveBairro(l.bairro), sem_posicao: !(isFinite(l.lat) && isFinite(l.lng)) })));
  }
  const localPorId = (id) => { const l = IND.get(id); if (l) { const a = (DB.locais_ajustes || {})[id]; return a ? Object.assign({}, l, { lat: a.lat, lng: a.lng, sem_posicao: false, ajustado: true }) : l; } return (DB.locais_voto || []).find((x) => x.id === id) || null; };
  function filtrarLocais(q) {
    const uf = (q.get('uf') || '').toUpperCase(), mun = Comum.chaveTexto(q.get('municipio') || '');
    let ls = todosLocais();
    if (uf) ls = ls.filter((l) => (l.uf || '').toUpperCase() === uf);
    if (mun) ls = ls.filter((l) => Comum.chaveTexto(l.municipio) === mun);
    return ls;
  }
  const enxuto = (l) => ({ id: l.id, nome: l.nome, uf: l.uf, municipio: l.municipio, bairro: l.bairro, zona: l.zona, secao: l.secao, n_secoes: l.n_secoes || 0, endereco: l.endereco, lat: l.lat, lng: l.lng,
    raio_m: l.raio_m || 200, eleitores: l.eleitores || 0, ajustado: !!l.ajustado, oficial: !!l.origem_tse });

  // ---------- coleções genéricas ----------
  function itemPub(nome, it, eu) {
    const o = Object.assign({}, it);
    const a = DB.usuarios.find((u) => u.id === it.criado_por); o.autor_nome = a ? a.nome : '';
    if (it.responsavel_id) { const r = DB.usuarios.find((u) => u.id === it.responsavel_id); o.responsavel_nome = r ? r.nome : ''; }
    if (nome === 'enquetes') { const v = it.votos || {}; o.contagem = (it.opcoes || []).map((_, i) => Object.values(v).filter((x) => x === i).length); o.meu_voto = eu && v[eu.id] !== undefined ? v[eu.id] : null; o.total_votos = Object.keys(v).length; delete o.votos; }
    return o;
  }
  const pessoaPub = (p) => { const cad = DB.usuarios.find((u) => u.id === p.cadastrado_por); const l = p.lideranca_id ? DB.pessoas.find((x) => x.id === p.lideranca_id) : null;
    return Object.assign({}, p, { cadastrado_nome: cad ? cad.nome : '?', lideranca_nome: l ? l.nome : '', classificacao: p.classificacao || 'contato' }); };
  const CLASSES = Comum.CLASSIFICACOES.map((x) => x[0]);
  function extrasPessoa(b) {
    const o = {};
    if (b.email !== undefined) o.email = String(b.email || '').slice(0, 160);
    if (b.nascimento !== undefined) o.nascimento = /^\d{4}-\d{2}-\d{2}$/.test(String(b.nascimento || '')) ? b.nascimento : '';
    if (b.municipio !== undefined) o.municipio = String(b.municipio || '').slice(0, 120);
    if (b.local_voto_id !== undefined) { const l = b.local_voto_id ? localPorId(String(b.local_voto_id)) : null; o.local_voto_id = l ? l.id : ''; o.local_voto_nome = l ? l.nome : ''; if (l && !o.municipio) o.municipio = l.municipio; }
    if (b.classificacao !== undefined) o.classificacao = CLASSES.includes(b.classificacao) ? b.classificacao : 'contato';
    if (b.lideranca_id !== undefined) o.lideranca_id = b.lideranca_id && DB.pessoas.some((x) => x.id === b.lideranca_id) ? b.lideranca_id : '';
    if (b.meta_votos !== undefined) o.meta_votos = Math.max(0, Math.round(Number(b.meta_votos) || 0));
    if (b.observacoes !== undefined) o.observacoes = String(b.observacoes || '').slice(0, 2000);
    return o;
  }
  // Fotos enviadas no formulário (FormData): reduz e guarda como imagem embutida.
  async function fotosDoForm(fd) {
    const ids = [], mapa = fotos();
    for (const f of fd.getAll('fotos').slice(0, 4)) {
      try {
        const bmp = await createImageBitmap(f); const k = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
        const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
        cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
        const id = uid(); mapa[id] = cv.toDataURL('image/jpeg', 0.6); ids.push(id);
      } catch (e) {}
    }
    try { localStorage.setItem(CHAVE_FOTOS, JSON.stringify(mapa)); } catch (e) { return []; }
    return ids;
  }

  // ============================================================ roteador
  async function API(path, opts) {
    opts = opts || {}; const m = (opts.method || 'GET').toUpperCase();
    await carregarBase();
    DB = ler(); if (!DB || DB.v !== 4) { DB = semear(); salvar(); }
    let b = opts.body || {}; let fd = null;
    if (typeof FormData !== 'undefined' && b instanceof FormData) { fd = b; b = {}; for (const [k, v] of fd.entries()) if (typeof v === 'string') b[k] = v; }
    const [caminho, consulta] = path.split('?'); const q = new URLSearchParams(consulta || '');
    const p = caminho.split('/').filter(Boolean).slice(1); // sem "api"
    const eu = DB.usuarios.find((u) => u.id === localStorage.getItem(CHAVE_SESSAO) && u.status === 'ativo');
    const seg = (min) => eu && NIVEL[eu.papel] >= NIVEL[min];
    await new Promise((r) => setTimeout(r, 40)); // latência simulada

    // ---- público ----
    if (p[0] === 'estado') return { cofre_ativo: DB.config.cofre_ativo, logado: !!eu, usuario: pub(eu) };
    if (p[0] === 'publico' && p[1] === 'cadastro') {
      const l = DB.links_cadastro.find((x) => x.codigo === String(p[2] || '').toUpperCase() && x.ativo !== false);
      if (!l || DB.config.cofre_ativo) return erro(404, 'link_invalido');
      if (m === 'GET') return { titulo: l.titulo, municipio: l.municipio || '' };
      if (b.site) return { ok: true };
      const tel = String(b.telefone || '').replace(/\D/g, '');
      if (String(b.nome || '').trim().length < 3 || tel.length < 10 || tel.length > 13) return erro(400, 'campos');
      if (b.consentimento !== true) return erro(400, 'consentimento');
      if (!DB.pessoas.some((x) => String(x.telefone || '').replace(/\D/g, '') === tel)) {
        DB.pessoas.push({ id: uid(), nome: String(b.nome).trim().slice(0, 160), telefone: String(b.telefone).slice(0, 40), bairro: String(b.bairro || '').slice(0, 120), municipio: String(b.municipio || l.municipio || '').slice(0, 120),
          nascimento: /^\d{4}-\d{2}-\d{2}$/.test(b.nascimento || '') ? b.nascimento : '', tags: [], origem: 'Link: ' + l.titulo, classificacao: 'apoiador', lideranca_id: l.lideranca_id || '', via: 'link', cadastrado_por: l.criado_por,
          consentimento: { ok: true, em: agora(), finalidade: 'Contato e comunicação da campanha', via: 'página externa de cadastro' }, criado_em: agora() });
        l.usos = (l.usos || 0) + 1; aud(null, 'cadastro_externo', l.titulo); salvar();
      }
      return { ok: true };
    }
    if (p[0] === 'login') {
      const u = DB.usuarios.find((x) => x.email === String(b.email || '').toLowerCase());
      if (!u || b.senha !== (u.senha || 'demo')) return erro(401, 'credenciais');
      if (u.status === 'pendente') return erro(403, 'pendente'); if (u.status !== 'ativo') return erro(403, 'inativo');
      if (DB.config.cofre_ativo && u.papel !== 'master') return erro(423, 'cofre_ativo');
      if (u.twofa_ativo) { if (!b.codigo) return erro(401, '2fa_necessario'); if (!(await totpVerify(u.twofa_secret, b.codigo))) return erro(401, '2fa_invalido'); }
      localStorage.setItem(CHAVE_SESSAO, u.id); aud(u.nome, 'login'); salvar(); return { ok: true, usuario: pub(u) };
    }
    if (p[0] === 'logout') { localStorage.removeItem(CHAVE_SESSAO); return { ok: true }; }
    if (p[0] === 'registro') {
      const cv = DB.convites.find((c) => c.codigo === b.convite && c.ativo);
      if (!cv) return erro(400, 'convite_invalido'); if (String(b.senha || '').length < 8) return erro(400, 'senha_curta');
      if (DB.usuarios.some((u) => u.email === String(b.email).toLowerCase())) return erro(400, 'email_ja_existe');
      DB.usuarios.push({ id: uid(), nome: b.nome, email: String(b.email).toLowerCase(), telefone: b.telefone || '', papel: 'colaborador', area_id: null, status: 'pendente', ver_mapa: false, em_campo: false, senha: b.senha, criado_em: agora() });
      cv.usos++; aud(null, 'registro_pendente', b.nome); salvar();
      return { ok: true, mensagem: 'Cadastro enviado! Aguarde a aprovação do mediador. (Na demonstração, aprove em Equipe com a conta Master.)' };
    }
    if (!eu) return erro(401, 'nao_autenticado');
    if (DB.config.cofre_ativo && m !== 'GET' && p[0] !== 'cofre') return erro(423, 'cofre_ativo');

    // ---- conta ----
    if (p[0] === 'senha') { if (b.atual !== (eu.senha || 'demo')) return erro(401, 'senha_atual'); if (String(b.nova || '').length < 8) return erro(400, 'senha_curta'); eu.senha = b.nova; aud(eu.nome, 'trocar_senha'); salvar(); return { ok: true }; }
    if (p[0] === '2fa' && p[1] === 'iniciar') { const s = randB32(); eu.twofa_pend = s; salvar(); return { segredo: s, otpauth: otpauth(s, eu.email) }; }
    if (p[0] === '2fa' && p[1] === 'ativar') { if (!eu.twofa_pend) return erro(400, 'sem_pendente'); if (!(await totpVerify(eu.twofa_pend, b.codigo))) return erro(401, '2fa_invalido'); eu.twofa_secret = eu.twofa_pend; eu.twofa_ativo = true; delete eu.twofa_pend; aud(eu.nome, '2fa_ativada'); salvar(); return { ok: true }; }
    if (p[0] === '2fa' && p[1] === 'desativar') { if (!eu.twofa_ativo) return { ok: true }; if (!(await totpVerify(eu.twofa_secret, b.codigo))) return erro(401, '2fa_invalido'); eu.twofa_ativo = false; eu.twofa_secret = null; aud(eu.nome, '2fa_desativada'); salvar(); return { ok: true }; }

    // ---- locais / mapa ----
    if (p[0] === 'municipios') return MAN.municipios;
    if (p[0] === 'equipe-nomes') return DB.usuarios.filter((u) => u.status === 'ativo').map((u) => ({ id: u.id, nome: u.nome })).sort((a, c) => a.nome.localeCompare(c.nome, 'pt-BR'));
    if (p[0] === 'config' && p[1] === 'mapa') {
      if (m === 'GET') { if (eu.papel !== 'master' && !eu.ver_mapa) return erro(403, 'sem_permissao'); return { tomtom_key: DB.config.tomtom_key || '' }; }
      if (!seg('master')) return erro(403, 'sem_permissao');
      const ch = String(b.tomtom_key || '').trim(); if (ch && !/^[A-Za-z0-9_\-]{16,80}$/.test(ch)) return erro(400, 'chave_invalida');
      DB.config.tomtom_key = ch; aud(eu.nome, 'config_transito', ch ? 'chave definida' : 'chave removida'); salvar(); return { ok: true };
    }
    if (p[0] === 'mapa') {
      if (eu.papel !== 'master' && !eu.ver_mapa) return erro(403, 'sem_permissao');
      const pontos = DB.posicoes.map((po) => { const u = DB.usuarios.find((x) => x.id === po.usuario_id); return { usuario_id: po.usuario_id, nome: u ? u.nome : '?', papel: u ? u.papel : '', lat: po.lat, lng: po.lng, precisao: po.precisao, atualizado_em: po.criado_em }; });
      const comPos = todosLocais().filter((l) => !l.sem_posicao);
      for (const pt of pontos) { let mel = null;
        for (const l of comPos) { if (Math.abs(l.lat - pt.lat) > 0.6 || Math.abs(l.lng - pt.lng) > 0.6) continue; const dd = distanciaM(pt.lat, pt.lng, l.lat, l.lng); if (!mel || dd < mel.dist) mel = { dist: dd, raio: l.raio_m || 200, nome: l.nome }; }
        pt.dist = mel ? Math.round(mel.dist) : null; pt.longe = mel ? mel.dist > mel.raio : comPos.length > 0; pt.local_proximo = mel ? mel.nome : ''; }
      if (q.get('so_pontos')) return { pontos };
      let ls = filtrarLocais(q); const total = ls.length; const porChave = new Map();
      for (const l of ls) { if (!l.bairro_chave) continue; const x = porChave.get(l.bairro_chave) || { nome: l.bairro, chave: l.bairro_chave, locais: 0 }; x.locais++; porChave.set(l.bairro_chave, x); }
      const bairros = q.get('municipio') ? [...porChave.values()].sort((a, c) => a.nome.localeCompare(c.nome, 'pt-BR')) : [];
      const fb = Comum.chaveBairro(q.get('bairro') || ''); if (fb) ls = ls.filter((l) => l.bairro_chave === fb);
      const sem = ls.filter((l) => l.sem_posicao);
      return { pontos, locais: ls.filter((l) => !l.sem_posicao).map(enxuto), bairros, sem_posicao: sem.length, lista_sem_posicao: sem.slice(0, 60).map(enxuto), total_locais: total, base_oficial: true, areas: [] };
    }
    if (p[0] === 'locais-busca') { const t = Comum.chaveTexto(q.get('q') || ''); let ls = filtrarLocais(q); if (t) ls = ls.filter((l) => Comum.chaveTexto(l.nome + ' ' + l.bairro + ' ' + l.endereco).includes(t));
      return ls.slice(0, 40).map((l) => ({ id: l.id, nome: l.nome, municipio: l.municipio, bairro: l.bairro, zona: l.zona, secao: l.secao, eleitores: l.eleitores || 0 })); }
    if (p[0] === 'locais-voto' && p[2] === 'posicao') {
      if (!seg('master')) return erro(403, 'sem_permissao');
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number' || b.lat < -34 || b.lat > 6 || b.lng < -74 || b.lng > -28) return erro(400, 'coordenadas');
      const l = localPorId(decodeURIComponent(p[1])); if (!l) return erro(404, 'local');
      DB.locais_ajustes[l.id] = { lat: +b.lat.toFixed(6), lng: +b.lng.toFixed(6), por: eu.id, em: agora() }; aud(eu.nome, 'ajustar_posicao_local', l.nome); salvar();
      return enxuto(localPorId(l.id));
    }
    if (p[0] === 'locais-voto' && m === 'GET') {
      if (!seg('mediador')) return erro(403, 'sem_permissao');
      let ls = filtrarLocais(q); const fb = Comum.chaveBairro(q.get('bairro') || ''); if (fb) ls = ls.filter((l) => l.bairro_chave === fb);
      if (q.get('sem_posicao')) ls = ls.filter((l) => l.sem_posicao);
      return ls.slice(0, 1500).map(enxuto);
    }
    if (p[0] === 'cobertura') {
      if (!seg('coordenador')) return erro(403, 'sem_permissao');
      const ls = filtrarLocais(q).filter((l) => !l.sem_posicao);
      const pts = DB.posicoes.map((po) => { const u = DB.usuarios.find((x) => x.id === po.usuario_id); return { usuario_id: po.usuario_id, nome: u ? u.nome : '?', lat: po.lat, lng: po.lng }; });
      const escPor = {}; for (const e of DB.escala) { const u = DB.usuarios.find((x) => x.id === e.usuario_id); if (!u) continue; (escPor[e.local_voto_id] || (escPor[e.local_voto_id] = [])).push({ usuario_id: u.id, nome: u.nome }); }
      const cob = [], aus = [], sem = [];
      for (const l of ls) {
        const raio = l.raio_m || 200; let dentro = [], mp = null;
        for (const pt of pts) { const dd = distanciaM(l.lat, l.lng, pt.lat, pt.lng); if (dd <= raio) dentro.push({ usuario_id: pt.usuario_id, nome: pt.nome, dist: Math.round(dd) }); if (!mp || dd < mp.dist) mp = { usuario_id: pt.usuario_id, nome: pt.nome, dist: Math.round(dd) }; }
        const escalados = escPor[l.id] || []; const idsP = new Set(dentro.map((x) => x.usuario_id));
        const reg = { id: l.id, nome: l.nome, municipio: l.municipio, zona: l.zona, secao: l.secao, lat: l.lat, lng: l.lng, raio_m: raio, presentes: dentro, mais_proximo: mp, escalados, escalados_ausentes: escalados.filter((e) => !idsP.has(e.usuario_id)) };
        if (dentro.length) cob.push(reg); else if (escalados.length) aus.push(reg); else sem.push(reg);
      }
      aus.sort((a, c) => a.nome.localeCompare(c.nome)); sem.sort((a, c) => (a.mais_proximo ? a.mais_proximo.dist : 1e12) - (c.mais_proximo ? c.mais_proximo.dist : 1e12));
      return { total: ls.length, cobertos: cob.length, escalados_ausentes: aus.length, sem_escala: sem.length, descobertos: aus.length + sem.length, em_campo: pts.length,
        lista_escalados_ausentes: aus.slice(0, 200), lista_sem_escala: sem.slice(0, 200), lista_cobertos: cob.slice(0, 200) };
    }
    if (p[0] === 'escala' && m === 'GET') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); return DB.escala.map((e) => { const u = DB.usuarios.find((x) => x.id === e.usuario_id); const l = localPorId(e.local_voto_id);
      return { id: e.id, local_voto_id: e.local_voto_id, usuario_id: e.usuario_id, usuario_nome: u ? u.nome : '?', local_nome: l ? l.nome : '?', municipio: l ? l.municipio : '', zona: l ? l.zona : '', secao: l ? l.secao : '', criado_em: e.criado_em }; }); }
    if (p[0] === 'escala' && m === 'POST') { if (!seg('mediador')) return erro(403, 'sem_permissao'); if (!localPorId(b.local_voto_id)) return erro(404, 'local');
      if (!DB.usuarios.some((u) => u.id === b.usuario_id && u.status === 'ativo')) return erro(404, 'usuario'); if (DB.escala.some((e) => e.local_voto_id === b.local_voto_id && e.usuario_id === b.usuario_id)) return erro(400, 'ja_escalado');
      const e = { id: uid(), local_voto_id: b.local_voto_id, usuario_id: b.usuario_id, criado_em: agora() }; DB.escala.push(e); aud(eu.nome, 'escalar'); salvar(); return e; }
    if (p[0] === 'escala' && m === 'DELETE') { if (!seg('mediador')) return erro(403, 'sem_permissao'); DB.escala = DB.escala.filter((e) => e.id !== p[1]); aud(eu.nome, 'remover_escala'); salvar(); return { ok: true }; }
    if (p[0] === 'campo') { eu.em_campo = !!b.ligado; if (!eu.em_campo) DB.posicoes = DB.posicoes.filter((x) => x.usuario_id !== eu.id); aud(eu.nome, 'modo_campo', eu.em_campo ? 'ligado' : 'desligado'); salvar(); return { ok: true, em_campo: eu.em_campo }; }
    if (p[0] === 'posicao') { const pr = Number(b.precisao); if (!eu.em_campo) return erro(400, 'nao_esta_em_campo'); if (isFinite(pr) && pr > 100) return { ok: true, descartada: true, motivo: 'precisao_baixa' };
      DB.posicoes = DB.posicoes.filter((x) => x.usuario_id !== eu.id); DB.posicoes.push({ id: uid(), usuario_id: eu.id, lat: b.lat, lng: b.lng, precisao: isFinite(pr) ? Math.round(pr) : null, criado_em: agora() }); salvar(); return { ok: true }; }

    // ---- recados ----
    if (p[0] === 'recados' && m === 'POST' && p.length === 1) { if (!seg('mediador')) return erro(403, 'sem_permissao'); if (!DB.usuarios.some((x) => x.id === b.para_id && x.status === 'ativo')) return erro(404, 'usuario');
      DB.recados.push({ id: uid(), de_id: eu.id, para_id: b.para_id, texto: String(b.texto || '').slice(0, 1000), criado_em: agora(), lido_em: null }); aud(eu.nome, 'enviar_recado'); salvar(); return { ok: true }; }
    if (p[0] === 'recados' && m === 'GET') { const meus = DB.recados.filter((r) => r.para_id === eu.id).map((r) => { const de = DB.usuarios.find((x) => x.id === r.de_id); return { id: r.id, de_nome: de ? de.nome : '?', texto: r.texto, criado_em: r.criado_em, lido_em: r.lido_em }; })
      .sort((a, c) => (a.lido_em ? 1 : 0) - (c.lido_em ? 1 : 0) || c.criado_em.localeCompare(a.criado_em)); return { recados: meus, nao_lidos: meus.filter((r) => !r.lido_em).length }; }
    if (p[0] === 'recados' && p[2] === 'lido') { const r = DB.recados.find((x) => x.id === p[1] && x.para_id === eu.id); if (r && !r.lido_em) { r.lido_em = agora(); salvar(); } return { ok: true }; }

    // ---- ocorrências ----
    if (p[0] === 'ocorrencias' && m === 'GET') { let l = DB.ocorrencias; if (eu.papel === 'colaborador') l = l.filter((o) => o.autor_id === eu.id || o.responsavel_id === eu.id); return l.map((o) => Object.assign({}, o)).sort((a, c) => c.criado_em.localeCompare(a.criado_em)); }
    if (p[0] === 'ocorrencias' && p.length === 1 && m === 'POST') {
      if (b.cliente_id && DB.ocorrencias.some((o) => o.cliente_id === b.cliente_id)) return DB.ocorrencias.find((o) => o.cliente_id === b.cliente_id);
      const resp = DB.usuarios.find((u) => u.id === b.responsavel_id);
      const o = { id: uid(), cliente_id: b.cliente_id || null, titulo: b.titulo, descricao: b.descricao || '', categoria: b.categoria || 'geral', prioridade: b.prioridade || 'media', status: 'aberta', local_texto: b.local_texto || '', area_id: null,
        autor_id: eu.id, autor_nome: eu.nome, responsavel_id: resp ? resp.id : null, responsavel_nome: resp ? resp.nome : null, fotos: fd ? await fotosDoForm(fd) : [], eventos: [], criado_em: agora(), resolvido_em: null };
      DB.ocorrencias.push(o); aud(eu.nome, 'criar_ocorrencia', o.titulo); salvar(); return o;
    }
    if (p[0] === 'ocorrencias' && p[2] === 'evento') { const o = DB.ocorrencias.find((x) => x.id === p[1]); if (!o) return erro(404, 'nao_encontrado');
      let tipo = 'comentario'; if (b.status && b.status !== o.status) { o.status = b.status; tipo = 'status'; if (b.status === 'resolvida') { o.resolvido_em = agora(); o.resolvido_por = eu.id; } }
      if (b.responsavel_id !== undefined && (b.responsavel_id || null) !== o.responsavel_id) { o.responsavel_id = b.responsavel_id || null; const r = DB.usuarios.find((u) => u.id === b.responsavel_id); o.responsavel_nome = r ? r.nome : null; }
      const novas = fd ? await fotosDoForm(fd) : []; o.fotos = (o.fotos || []).concat(novas);
      o.eventos.push({ id: uid(), tipo, autor_nome: eu.nome, texto: b.texto || '', criado_em: agora() }); aud(eu.nome, 'evento_ocorrencia', tipo); salvar(); return Object.assign({}, o); }

    // ---- pessoas ----
    if (p[0] === 'pessoas' && p[1] === 'importar') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); if (b.consentimento !== true) return erro(400, 'consentimento');
      const tels = new Set(DB.pessoas.map((x) => String(x.telefone || '').replace(/\D/g, '')).filter(Boolean)); let criados = 0, duplicados = 0, invalidos = 0;
      for (const l of (b.linhas || []).slice(0, 5000)) { const nome = String((l && l.nome) || '').trim(); if (nome.length < 2) { invalidos++; continue; } const t = String(l.telefone || '').replace(/\D/g, ''); if (t && tels.has(t)) { duplicados++; continue; } if (t) tels.add(t);
        DB.pessoas.push(Object.assign({ id: uid(), nome: nome.slice(0, 160), telefone: String(l.telefone || '').slice(0, 40), bairro: String(l.bairro || '').slice(0, 120), tags: Array.isArray(l.tags) ? l.tags.slice(0, 10) : [], origem: String(l.origem || 'Importação').slice(0, 120),
          cadastrado_por: eu.id, criado_em: agora(), via: 'importacao', consentimento: { ok: true, em: agora(), finalidade: 'Contato e comunicação da campanha', via: 'declarado na importação por ' + eu.nome } },
          extrasPessoa({ email: l.email, nascimento: l.nascimento, municipio: l.municipio, classificacao: l.classificacao, observacoes: l.observacoes }))); criados++; }
      aud(eu.nome, 'importar_pessoas', `${criados} criados`); salvar(); return { ok: true, criados, duplicados, invalidos }; }
    if (p[0] === 'pessoas' && m === 'GET') { let l = DB.pessoas; if (eu.papel === 'colaborador') l = l.filter((x) => x.cadastrado_por === eu.id); const t = (q.get('q') || '').toLowerCase();
      let out = l.map(pessoaPub); if (t) out = out.filter((x) => x.nome.toLowerCase().includes(t) || (x.telefone || '').includes(t)); return out.sort((a, c) => a.nome.localeCompare(c.nome)); }
    if (p[0] === 'pessoas' && m === 'POST') { if (!b.nome) return erro(400, 'nome_obrigatorio'); if (b.consentimento !== true) return erro(400, 'consentimento');
      const t = String(b.telefone || '').replace(/\D/g, ''); if (t && DB.pessoas.some((x) => String(x.telefone || '').replace(/\D/g, '') === t)) return erro(400, 'telefone_duplicado');
      const pe = Object.assign({ id: uid(), nome: String(b.nome).slice(0, 160), telefone: b.telefone || '', bairro: b.bairro || '', tags: b.tags || [], origem: b.origem || '', cadastrado_por: eu.id, criado_em: agora(), via: 'app',
        consentimento: { ok: true, em: agora(), finalidade: 'Contato e comunicação da campanha', via: 'registrado pela equipe' } }, extrasPessoa(b));
      DB.pessoas.push(pe); aud(eu.nome, 'cadastrar_pessoa'); salvar(); return pessoaPub(pe); }
    if (p[0] === 'pessoas' && m === 'PUT') { const pe = DB.pessoas.find((x) => x.id === p[1]); if (!pe) return erro(404, 'nao_encontrado'); if (eu.papel === 'colaborador' && pe.cadastrado_por !== eu.id) return erro(403, 'sem_permissao');
      if (b.nome !== undefined) { if (!String(b.nome).trim()) return erro(400, 'nome_obrigatorio'); pe.nome = String(b.nome).slice(0, 160); }
      if (b.telefone !== undefined) { const t = String(b.telefone || '').replace(/\D/g, ''); if (t && DB.pessoas.some((x) => x.id !== pe.id && String(x.telefone || '').replace(/\D/g, '') === t)) return erro(400, 'telefone_duplicado'); pe.telefone = b.telefone || ''; }
      if (b.bairro !== undefined) pe.bairro = b.bairro || ''; if (b.origem !== undefined) pe.origem = b.origem || ''; if (Array.isArray(b.tags)) pe.tags = b.tags.slice(0, 10);
      Object.assign(pe, extrasPessoa(b)); aud(eu.nome, 'editar_pessoa'); salvar(); return pessoaPub(pe); }
    if (p[0] === 'pessoas' && m === 'DELETE') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); DB.pessoas = DB.pessoas.filter((x) => x.id !== p[1]); aud(eu.nome, 'apagar_pessoa', 'direito ao esquecimento'); salvar(); return { ok: true }; }

    // ---- coleções da plataforma ----
    if (p[0] === 'c') {
      const nome = p[1], col = Object.prototype.hasOwnProperty.call(Comum.COLECOES, nome) ? Comum.COLECOES[nome] : null; if (!col) return erro(404, 'colecao');
      DB[nome] = DB[nome] || [];
      if (nome === 'enquetes' && p[3] === 'votar') { const e = DB.enquetes.find((x) => x.id === p[2]); if (!e) return erro(404, 'nao_encontrado'); if (e.encerrada) return erro(400, 'encerrada');
        const op = Number(b.opcao); if (!Number.isInteger(op) || op < 0 || op >= e.opcoes.length) return erro(400, 'opcao'); (e.votos = e.votos || {})[eu.id] = op; salvar(); return itemPub(nome, e, eu); }
      if (m === 'GET') { if (!seg(col.ler)) return erro(403, 'sem_permissao'); let l = DB[nome]; if (col.proprios && eu.papel === 'colaborador') l = l.filter((x) => x.criado_por === eu.id || x.responsavel_id === eu.id);
        return l.map((x) => itemPub(nome, x, eu)).sort((a, c) => String(c.criado_em).localeCompare(String(a.criado_em))); }
      if (m === 'POST') { if (!seg(col.criar)) return erro(403, 'sem_permissao'); const v = Comum.validar(nome, b, false); if (v.erro) return erro(400, v.erro, v);
        const it = Object.assign({ id: uid() }, v.dados, { criado_por: eu.id, criado_em: agora(), atualizado_em: agora() });
        if (nome === 'atendimentos') it.historico = [{ em: agora(), por: eu.id, texto: 'Atendimento aberto' }]; if (nome === 'enquetes') it.votos = {};
        if (nome === 'links_cadastro') { it.codigo = Math.random().toString(36).slice(2, 10).toUpperCase(); it.usos = 0; }
        DB[nome].push(it); aud(eu.nome, 'criar_' + nome); salvar(); return itemPub(nome, it, eu); }
      const it = DB[nome].find((x) => x.id === p[2]);
      if (m === 'PUT') { if (!it) return erro(404, 'nao_encontrado'); if (!seg(col.editar) && it.criado_por !== eu.id && it.responsavel_id !== eu.id) return erro(403, 'sem_permissao');
        const v = Comum.validar(nome, b, true); if (v.erro) return erro(400, v.erro, v);
        if (nome === 'atendimentos' && v.dados.status && v.dados.status !== it.status) { (it.historico = it.historico || []).push({ em: agora(), por: eu.id, texto: 'Status: ' + v.dados.status }); }
        Object.assign(it, v.dados, { atualizado_em: agora() }); aud(eu.nome, 'editar_' + nome); salvar(); return itemPub(nome, it, eu); }
      if (m === 'DELETE') { if (!seg(col.apagar)) return erro(403, 'sem_permissao'); DB[nome] = DB[nome].filter((x) => x.id !== p[2]); aud(eu.nome, 'apagar_' + nome); salvar(); return { ok: true }; }
    }

    // ---- apuração paralela ----
    if (p[0] === 'apuracao') {
      const guardar = (reg) => { const i = DB.apuracao.findIndex((x) => x.chave === reg.chave); const sub = i >= 0; if (sub) { reg.id = DB.apuracao[i].id; DB.apuracao[i] = reg; } else DB.apuracao.push(reg); aud(eu.nome, sub ? 'apuracao_releitura' : 'apuracao_leitura', reg.chave); salvar(); return sub; };
      if (p[1] === 'bu' && m === 'POST') { const r = Comum.lerBU((b.partes || []).slice(0, 20)); if (r.erro) return erro(400, r.erro); if (r.incompleto) return r; const bu = r.bu;
        const l = (bu.local ? localPorId(`tse-${bu.muni}-${bu.zona}-${bu.local}`) : null) || todosLocais().find((x) => x.cd_mun === bu.muni && Number(x.zona) === bu.zona && (x.secoes || []).includes(bu.secao)) || null;
        const reg = { id: uid(), chave: bu.chave, uf: bu.uf, muni: bu.muni || 0, zona: bu.zona, secao: bu.secao, turno: bu.turno, local_id: l ? l.id : '', local_nome: l ? l.nome : '', municipio: l ? l.municipio : '', aptos: bu.aptos || 0, comparecimento: bu.comparecimento || 0,
          cargos: bu.cargos.map((c) => ({ cd: c.cd, votos: c.votos, legenda: c.legenda, brancos: c.brancos, nulos: c.nulos, nominais: c.nominais, total: c.total })), origem: 'qr', lido_por: eu.id, lido_em: agora() };
        const substituiu = guardar(reg); return { ok: true, substituiu, leitura: { chave: reg.chave, zona: reg.zona, secao: reg.secao, local_nome: reg.local_nome, municipio: reg.municipio, cargos: reg.cargos.map((c) => c.cd) } }; }
      if (p[1] === 'manual' && m === 'POST') { const l = localPorId(String(b.local_id || '')); const secao = Number(b.secao), cargo = Number(b.cargo); if (!l || !Number.isInteger(secao) || secao <= 0 || !Comum.CARGOS[cargo]) return erro(400, 'campos');
        const votos = {}; for (const [nr, qt] of Object.entries(b.votos || {})) if (/^\d{2,5}$/.test(nr) && Number(qt) >= 0) votos[nr] = Number(qt); if (!Object.keys(votos).length) return erro(400, 'votos');
        const turno = Number(b.turno) === 2 ? 2 : 1; const chave = `${l.uf}-${l.cd_mun || 0}-${Number(l.zona)}-${secao}-T${turno}`; const ant = DB.apuracao.find((x) => x.chave === chave);
        const cargos = ant ? ant.cargos.filter((c) => c.cd !== cargo) : []; cargos.push({ cd: cargo, votos, legenda: {}, brancos: Number(b.brancos) || 0, nulos: Number(b.nulos) || 0, nominais: Object.values(votos).reduce((s, x) => s + x, 0), total: 0 });
        return { ok: true, substituiu: guardar({ id: uid(), chave, uf: l.uf, muni: l.cd_mun || 0, zona: Number(l.zona), secao, turno, local_id: l.id, local_nome: l.nome, municipio: l.municipio, aptos: 0, comparecimento: 0, cargos, origem: 'manual', lido_por: eu.id, lido_em: agora() }) }; }
      if (p[1] === 'apelidos' && m === 'PUT') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); const cargo = Number(b.cargo), nr = String(b.nr || ''); if (!Comum.CARGOS[cargo] || !/^\d{2,5}$/.test(nr)) return erro(400, 'campos');
        const mp = (DB.config.apelidos[cargo] = DB.config.apelidos[cargo] || {}); const nm = String(b.nome || '').trim().slice(0, 80); if (nm) mp[nr] = nm; else delete mp[nr]; salvar(); return { ok: true }; }
      if (m === 'DELETE') { if (!seg('mediador')) return erro(403, 'sem_permissao'); DB.apuracao = DB.apuracao.filter((a) => a.id !== p[1]); salvar(); return { ok: true }; }
      const nomeDe = (id) => { const u = DB.usuarios.find((x) => x.id === id); return u ? u.nome : '?'; };
      const res = (a) => ({ id: a.id, zona: a.zona, secao: a.secao, local_nome: a.local_nome, municipio: a.municipio, origem: a.origem, cargos: a.cargos.map((c) => c.cd), lido_por: nomeDe(a.lido_por), lido_em: a.lido_em });
      const minhas = DB.apuracao.filter((a) => a.lido_por === eu.id).sort((a, c) => c.lido_em.localeCompare(a.lido_em)).slice(0, 50).map(res);
      if (!seg('coordenador')) return { minhas, painel: null };
      const fm = Comum.chaveTexto(q.get('municipio') || ''), turno = Number(q.get('turno')) === 2 ? 2 : 1;
      const lei = DB.apuracao.filter((a) => a.turno === turno && (!fm || Comum.chaveTexto(a.municipio) === fm)); const cargos = {};
      for (const a of lei) for (const c of a.cargos) { const g = (cargos[c.cd] = cargos[c.cd] || { cd: c.cd, nome: Comum.CARGOS[c.cd] || 'Cargo ' + c.cd, votos: {}, legenda: {}, brancos: 0, nulos: 0, secoes: 0 }); g.secoes++; g.brancos += c.brancos || 0; g.nulos += c.nulos || 0;
        for (const [nr, qt] of Object.entries(c.votos || {})) g.votos[nr] = (g.votos[nr] || 0) + qt; for (const [pt, qt] of Object.entries(c.legenda || {})) g.legenda[pt] = (g.legenda[pt] || 0) + qt; }
      const rec = filtrarLocais(new URLSearchParams(q.get('municipio') ? { municipio: q.get('municipio') } : {})); const lidas = {}; for (const a of lei) if (a.local_id) lidas[a.local_id] = (lidas[a.local_id] || 0) + 1;
      const esc = new Set(DB.escala.map((e) => e.local_voto_id));
      const locais = rec.map((l) => ({ id: l.id, nome: l.nome, municipio: l.municipio, bairro: l.bairro, zona: l.zona, total: l.n_secoes || 0, lidas: lidas[l.id] || 0, com_fiscal: esc.has(l.id), lat: l.lat, lng: l.lng }));
      return { minhas, painel: { turno, secoes_lidas: lei.length, secoes_total: rec.reduce((s, l) => s + (l.n_secoes || 0), 0), locais_total: locais.length, locais_com_leitura: locais.filter((l) => l.lidas).length, locais_sem_fiscal: locais.filter((l) => !l.com_fiscal).length,
        cargos: Object.values(cargos).sort((a, c) => a.cd - c.cd).map((g) => Object.assign({}, g, { votaveis: Object.entries(g.votos).map(([nr, votos]) => ({ nr: Number(nr), votos, nome: ((DB.config.apelidos || {})[g.cd] || {})[nr] || '' })).sort((a, c) => c.votos - a.votos).slice(0, 300), votos: undefined })),
        locais: locais.filter((l) => l.lidas || fm).sort((a, c) => (c.lidas / (c.total || 1)) - (a.lidas / (a.total || 1)) || a.nome.localeCompare(c.nome)).slice(0, 600),
        ultimas: lei.slice().sort((a, c) => c.lido_em.localeCompare(a.lido_em)).slice(0, 40).map(res) } };
    }

    // ---- equipe / avisos / cofre / painéis ----
    if (p[0] === 'avisos' && m === 'GET') return DB.avisos.map((a) => Object.assign({}, a)).sort((a, c) => (c.fixado - a.fixado) || c.criado_em.localeCompare(a.criado_em));
    if (p[0] === 'avisos' && m === 'POST') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); if (!b.titulo) return erro(400, 'titulo_obrigatorio'); const a = { id: uid(), titulo: b.titulo, corpo: b.corpo || '', autor_nome: eu.nome, fixado: !!b.fixado, criado_em: agora() }; DB.avisos.push(a); aud(eu.nome, 'publicar_aviso', a.titulo); salvar(); return a; }
    if (p[0] === 'usuarios' && m === 'GET') { if (!seg('mediador')) return erro(403, 'sem_permissao'); return DB.usuarios.map(pub); }
    if (p[0] === 'usuarios' && p[2]) { if (!seg('mediador')) return erro(403, 'sem_permissao'); const u = DB.usuarios.find((x) => x.id === p[1]); if (!u) return erro(404, 'nao_encontrado');
      if (p[2] === 'aprovar') { u.status = 'ativo'; if (b.papel && NIVEL[b.papel] && eu.papel === 'master') u.papel = b.papel; aud(eu.nome, 'aprovar_usuario', u.nome); }
      else if (p[2] === 'recusar') { u.status = 'recusado'; aud(eu.nome, 'recusar_usuario', u.nome); }
      else if (p[2] === 'desativar') { if (u.papel === 'master' && eu.papel !== 'master') return erro(403, 'sem_permissao'); u.status = 'desativado'; DB.posicoes = DB.posicoes.filter((x) => x.usuario_id !== u.id); aud(eu.nome, 'desativar_usuario', u.nome); }
      salvar(); return { ok: true }; }
    if (p[0] === 'convites' && m === 'GET') { if (!seg('mediador')) return erro(403, 'sem_permissao'); return DB.convites.map((c) => Object.assign({}, c)); }
    if (p[0] === 'convites' && p.length === 1 && m === 'POST') { if (!seg('mediador')) return erro(403, 'sem_permissao'); const cv = { id: uid(), codigo: 'CONV' + Math.random().toString(36).slice(2, 6).toUpperCase(), usos: 0, usos_max: Number(b.usos_max) || 10, ativo: true, criado_em: agora() }; DB.convites.push(cv); aud(eu.nome, 'criar_convite', cv.codigo); salvar(); return cv; }
    if (p[0] === 'convites' && p[2] === 'revogar') { if (!seg('mediador')) return erro(403, 'sem_permissao'); const cv = DB.convites.find((x) => x.id === p[1]); if (cv) { cv.ativo = false; aud(eu.nome, 'revogar_convite', cv.codigo); salvar(); } return { ok: true }; }
    if (p[0] === 'cofre') { if (eu.papel !== 'master') return erro(403, 'sem_permissao'); if (b.senha !== (eu.senha || 'demo')) return erro(401, 'senha'); DB.config.cofre_ativo = p[1] === 'ativar'; aud(eu.nome, p[1] === 'ativar' ? 'COFRE_ATIVADO' : 'COFRE_REABERTO'); salvar(); return { ok: true }; }
    if (p[0] === 'auditoria') { if (!seg('mediador')) return erro(403, 'sem_permissao'); return DB.auditoria.slice(-500).reverse(); }
    if (p[0] === 'painel') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); const o = DB.ocorrencias;
      return { pendentes_usuarios: DB.usuarios.filter((u) => u.status === 'pendente').length, ocorrencias_abertas: o.filter((x) => x.status === 'aberta').length, ocorrencias_andamento: o.filter((x) => x.status === 'em_andamento').length,
        urgentes_sem_dono: o.filter((x) => x.prioridade === 'urgente' && !x.responsavel_id && x.status !== 'resolvida').length, total_pessoas: DB.pessoas.length, em_campo: DB.usuarios.filter((u) => u.em_campo).length,
        por_categoria: o.reduce((mm, x) => (mm[x.categoria] = (mm[x.categoria] || 0) + 1, mm), {}), atendimentos_abertos: DB.atendimentos.filter((a) => a.status !== 'concluido').length,
        atividades_proximas: DB.atividades.filter((a) => a.status === 'planejada' && a.data >= hojeLocal()).length, liderancas: DB.pessoas.filter((x) => x.classificacao === 'lideranca').length,
        meta_votos: DB.metas.filter((x) => x.nivel === 'municipio').reduce((s, x) => s + (x.meta_votos || 0), 0), secoes_apuradas: DB.apuracao.length, base_oficial: true }; }
    if (p[0] === 'desempenho') { if (!seg('coordenador')) return erro(403, 'sem_permissao'); const dia = (x) => new Date(x).toLocaleDateString('en-CA', { timeZone: 'America/Belem' }); const hoje = hojeLocal(); const doDia = (iso) => iso && dia(iso) === hoje; const oc = DB.ocorrencias;
      const pu = {}; const reg = (id, c) => { if (!id) return; (pu[id] || (pu[id] = { criadas: 0, resolvidas: 0, pessoas: 0 }))[c]++; };
      oc.forEach((o) => { reg(o.autor_id, 'criadas'); if (o.status === 'resolvida') reg(o.resolvido_por || o.responsavel_id, 'resolvidas'); }); DB.pessoas.forEach((pe) => reg(pe.cadastrado_por, 'pessoas'));
      const ranking = DB.usuarios.filter((u) => u.status === 'ativo').map((u) => { const x = pu[u.id] || { criadas: 0, resolvidas: 0, pessoas: 0 }; return { id: u.id, nome: u.nome, papel: u.papel, em_campo: !!u.em_campo, criadas: x.criadas, resolvidas: x.resolvidas, pessoas: x.pessoas, pontos: x.criadas + x.resolvidas * 2 + x.pessoas }; }).sort((a, c) => c.pontos - a.pontos);
      const rv = oc.filter((o) => o.status === 'resolvida' && o.resolvido_em); const tm = rv.length ? rv.reduce((s, o) => s + (new Date(o.resolvido_em) - new Date(o.criado_em)), 0) / rv.length / 3600000 : null;
      return { hoje: { ocorrencias_criadas: oc.filter((o) => doDia(o.criado_em)).length, ocorrencias_resolvidas: oc.filter((o) => o.status === 'resolvida' && doDia(o.resolvido_em)).length, pessoas_cadastradas: DB.pessoas.filter((x) => doDia(x.criado_em)).length, em_campo: DB.usuarios.filter((u) => u.em_campo).length },
        tempo_medio_h: tm != null ? Math.round(tm * 10) / 10 : null, total_ativos: ranking.length, ranking: ranking.slice(0, 20) }; }
    return erro(404, 'rota');
  }
  window.API_DEMO = API;

  // ---------- atalhos da tela de entrada + reinício ----------
  window.CC_DEMO_ENTRADA = () => `<p class="mut" style="margin:.9rem 0 .3rem">Demonstração — entrar como (senha <b>demo</b>):</p>
    <div class="demo-atalhos">${MODO === 'master'
      ? '<button data-acao="demo-entrar" data-e="master@demo">👑 Master</button><button data-acao="demo-entrar" data-e="sofia@demo">🛡️ Mediadora</button><button data-acao="demo-entrar" data-e="ana@demo">🚶 Colaboradora</button>'
      : '<button data-acao="demo-entrar" data-e="ana@demo">🚶 Ana (campo)</button><button data-acao="demo-entrar" data-e="bruno@demo">🚶 Bruno (campo)</button><button data-acao="demo-entrar" data-e="carla@demo">🚶 Carla (campo)</button>'}</div>
    <div class="link-troca"><button data-acao="demo-reiniciar">Reiniciar a demonstração</button></div>
    <p class="mut" style="font-size:.74rem;margin-top:.6rem">Locais de votação, votos e eleitorado: dados oficiais do TSE. Pessoas e ocorrências: exemplos que ficam só neste navegador.</p>`;
  window.CCExt.acoes['demo-entrar'] = (alvo) => { const e = document.getElementById('e-email'), s = document.getElementById('e-senha'); if (e && s) { e.value = alvo.dataset.e; s.value = 'demo'; document.querySelector('[data-acao="login"]').click(); } };
  window.CCExt.acoes['demo-reiniciar'] = () => { if (!confirm('Reiniciar a demonstração? Apaga os dados de teste deste navegador.')) return; [CHAVE, CHAVE_FOTOS, 'cc-demo-sessao-master', 'cc-demo-sessao-usuario'].forEach((k) => localStorage.removeItem(k)); location.reload(); };
})();
