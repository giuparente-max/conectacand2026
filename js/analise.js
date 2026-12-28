'use strict';
/* CAMPANHA CONECTA — Análise eleitoral (dados oficiais do TSE).
   Votos de qualquer candidato por município, zona, bairro, local de votação e
   seção; ranking; comparação de até 3 candidatos; pontos fortes e fracos;
   onde buscar votos; força do partido entre eleições; perfil do eleitorado;
   leitura automática; mapa; exportação CSV e relatório para impressão/PDF. */
(function () {
  const Comum = window.CCComum;
  const A = { el: '2022-1', cargo: 7, mun: '', cands: [], nivel: 'municipio', visao: 'votos', fBairro: null, fLocal: null, filtro: '', ordem: 'votos', mapa: null, calc: null, man: null };
  const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR'));
  const pct = (a, b) => (b ? (a / b * 100).toFixed(1).replace('.', ',') + '%' : '—');
  const pctN = (a, b) => (b ? a / b * 100 : 0);
  const corSerie = (i) => (getComputedStyle(document.documentElement).getPropertyValue('--serie-' + (i + 1)) || '').trim() || ['#257de0', '#f47230', '#00b894'][i];
  const NIVEIS = [['municipio', 'Município'], ['zona', 'Zona'], ['bairro', 'Bairro'], ['local', 'Local de votação'], ['secao', 'Seção']];
  const nomeNivel = (n, plural) => ({ municipio: ['município', 'municípios'], zona: ['zona', 'zonas'], bairro: ['bairro', 'bairros'], local: ['local de votação', 'locais de votação'], secao: ['seção', 'seções'] }[n][plural ? 1 : 0]);

  // ------------------------------------------------------------ dados
  async function manifesto() { if (!A.man) A.man = await tse('manifest.json'); return A.man; }
  const locaisAno = {};
  function locaisBrutos(ano) {
    if (!locaisAno[ano]) locaisAno[ano] = tse(`locais-${ano}.json`).then((j) => {
      const m = new Map();
      for (const l of Comum.montarLocaisTse(j)) m.set(`${l.cd_mun}-${Number(l.zona)}-${l.nr_local}`, l);
      return m;
    });
    return locaisAno[ano];
  }
  // Locais do ano da eleição; o que faltar nele vem do cadastro mais recente
  // (o TSE renumera/atualiza locais entre uma eleição e outra).
  const locaisMesclados = {};
  function locaisDoAno(ano) {
    if (!locaisMesclados[ano]) locaisMesclados[ano] = (async () => {
      const man = await manifesto();
      const doAno = await locaisBrutos(ano);
      if (man.ano_locais === ano) return doAno;
      const recente = await locaisBrutos(man.ano_locais).catch(() => new Map());
      const m = new Map(recente);
      for (const [k, v] of doAno) m.set(k, v);
      return m;
    })();
    return locaisMesclados[ano];
  }
  const eleicaoAtual = () => A.man.eleicoes.find((e) => e.id === A.el) || A.man.eleicoes[0];
  const cargoAtual = () => { const e = eleicaoAtual(); return e.cargos.find((c) => c.cd === A.cargo) || e.cargos[e.cargos.length - 1]; };
  const munPorCd = (cd) => A.man.municipios.find((m) => String(m.cd) === String(cd));
  const candDe = (v, cd) => ({ nr: v[0], urna: v[1], partido: v[2], sit: v[3], cd: cd || v[7] || 0 });

  // Soma os votos por grupo (nível escolhido) e calcula válidos, posição e líder.
  function fecharGrupo(g, tipos, idxs, votaveis) {
    let validos = 0, lider = -1, liderQt = -1, brancos = 0, nulos = 0;
    for (let i = 0; i < g.acc.length; i++) {
      const q = g.acc[i]; if (!q) continue;
      const t = tipos[i];
      if (t < 2) validos += q; else if (t === 2) brancos += q; else nulos += q;
      if (t === 0 && q > liderQt) { liderQt = q; lider = i; }
    }
    g.validos = validos; g.brancos = brancos; g.nulos = nulos;
    g.votos = idxs.map((ix) => (ix >= 0 ? g.acc[ix] : 0));
    g.pos = idxs.map((ix) => { if (ix < 0) return null; let p = 1; const meu = g.acc[ix]; for (let i = 0; i < g.acc.length; i++) if (tipos[i] === 0 && g.acc[i] > meu) p++; return p; });
    g.lider = lider >= 0 ? { urna: votaveis[lider][1], partido: votaveis[lider][2], votos: liderQt, nr: votaveis[lider][0] } : null;
    return g;
  }
  async function calcular() {
    const man = await manifesto();
    const el = eleicaoAtual(), cargo = cargoAtual();
    A.el = el.id; A.cargo = cargo.cd;
    const out = { el, cargo, linhas: [], ranking: [], tot: { validos: 0, brancos: 0, nulos: 0 }, candTot: [], candPos: [], precisaMun: false, votaveis: [] };
    if (!A.mun) {
      const R = await tse(`resumo/${el.id}/${cargo.cd}.json`);
      out.indice = R;
      if (!cargo.estadual) { out.precisaMun = true; return out; }
      const tipos = R.v.map((v) => v[4]);
      const idxs = A.cands.map((c) => R.v.findIndex((v) => v[0] === c.nr));
      out.votaveis = R.v;
      for (const [cd, pares] of Object.entries(R.m)) {
        const mi = munPorCd(cd) || { nome: 'Município ' + cd };
        const g = { chave: String(cd), nome: mi.nome, sub: '', acc: new Int32Array(R.v.length), lat: mi.lat, lng: mi.lng, eleitores: mi.eleitores, tipo: 'municipio' };
        for (let k = 0; k < pares.length; k += 2) g.acc[pares[k]] = pares[k + 1];
        out.linhas.push(fecharGrupo(g, tipos, idxs, R.v));
      }
      fecharEscopo(out, tipos, idxs, R.v);
      return out;
    }
    const arq = await tse(`votos/${el.id}/${A.mun}.json`).catch(() => null);
    const V = arq && arq.cargos[cargo.cd];
    if (!V) { out.semDados = true; return out; }
    const locs = await locaisDoAno(el.ano);
    const tipos = V.v.map((v) => v[4]), n = V.v.length;
    const idxs = A.cands.map((c) => V.v.findIndex((v) => v[0] === c.nr));
    out.votaveis = V.v;
    const grupos = new Map();
    const usaBairro = (A.nivel === 'local' || A.nivel === 'secao') && A.fBairro != null;
    const usaLocal = A.nivel === 'secao' && A.fLocal != null;
    for (const s of V.s) {
      const zona = s[0], secao = s[1], nrLocal = s[2];
      const L = locs.get(`${A.mun}-${zona}-${nrLocal}`);
      const bk = L ? L.bairro_chave : '';
      if (usaBairro && bk !== A.fBairro) continue;
      if (usaLocal && `${zona}-${nrLocal}` !== A.fLocal) continue;
      let chave, nome, sub = '';
      if (A.nivel === 'zona') { chave = 'z' + zona; nome = 'Zona ' + zona; }
      else if (A.nivel === 'bairro' || A.nivel === 'municipio') { chave = bk || '~'; nome = L && L.bairro ? L.bairro : 'Sem bairro informado'; }
      else if (A.nivel === 'local') { chave = `${zona}-${nrLocal}`; nome = L ? L.nome : 'Local ' + nrLocal; sub = [L && L.bairro, 'Zona ' + zona].filter(Boolean).join(' · '); }
      else { chave = `${zona}-${secao}`; nome = 'Seção ' + secao; sub = [L ? L.nome : 'Local ' + nrLocal, 'Zona ' + zona].join(' · '); }
      let g = grupos.get(chave);
      if (!g) { g = { chave, nome, sub, acc: new Int32Array(n), locais: new Set(), sLat: 0, sLng: 0, nPos: 0, eleitores: A.nivel === 'secao' ? null : 0, tipo: A.nivel === 'municipio' ? 'bairro' : A.nivel, localId: L ? L.id : '', bairroChave: bk, localChave: `${zona}-${nrLocal}` }; grupos.set(chave, g); }
      for (let k = 3; k < s.length; k += 2) g.acc[s[k]] += s[k + 1];
      const kl = `${zona}-${nrLocal}`;
      if (L && !g.locais.has(kl)) {
        g.locais.add(kl);
        if (g.eleitores != null) g.eleitores += L.eleitores || 0;
        if (L.lat != null) { g.sLat += L.lat; g.sLng += L.lng; g.nPos++; }
      }
    }
    for (const g of grupos.values()) {
      if (g.nPos) { g.lat = g.sLat / g.nPos; g.lng = g.sLng / g.nPos; }
      out.linhas.push(fecharGrupo(g, tipos, idxs, V.v));
    }
    fecharEscopo(out, tipos, idxs, V.v);
    return out;
  }
  // Totais e ranking do recorte inteiro (soma das linhas).
  function fecharEscopo(out, tipos, idxs, votaveis) {
    const soma = new Float64Array(votaveis.length);
    for (const g of out.linhas) for (let i = 0; i < g.acc.length; i++) soma[i] += g.acc[i];
    for (let i = 0; i < soma.length; i++) { const t = tipos[i]; if (t < 2) out.tot.validos += soma[i]; else if (t === 2) out.tot.brancos += soma[i]; else out.tot.nulos += soma[i]; }
    out.ranking = votaveis.map((v, i) => ({ i, nr: v[0], urna: v[1], partido: v[2], sit: v[3], tipo: v[4], votos: soma[i] })).filter((v) => v.tipo === 0 && v.votos > 0).sort((a, b) => b.votos - a.votos);
    out.candTot = idxs.map((ix) => (ix >= 0 ? soma[ix] : 0));
    out.candPos = idxs.map((ix) => (ix >= 0 ? out.ranking.findIndex((r) => r.i === ix) + 1 : null));
    out.soma = soma;
  }

  // ------------------------------------------------------------ tela
  async function tela(c) {
    let man;
    try { man = await manifesto(); } catch (e) {
      c.innerHTML = `<div class="cabecalho-pg"><div><h3>Análise eleitoral</h3></div></div>
        <div class="vazio"><div class="ic">📈</div><p>A base oficial do TSE ainda não foi carregada neste servidor.<br>Rode <b>npm run tse:importar</b> no computador servidor.</p></div>`;
      return;
    }
    const elOpts = man.eleicoes.map((e) => `<option value="${e.id}" ${e.id === A.el ? 'selected' : ''}>${esc(e.nome)}</option>`).join('');
    c.innerHTML = `
      <div class="cabecalho-pg"><div><h3>Análise eleitoral</h3><p>Votos por município, bairro, local e seção · dados oficiais do TSE</p></div>
        <div style="display:flex;gap:.4rem;flex-wrap:wrap">
          <button class="btn btn-fantasma btn-sm" data-acao="an-csv">⬇ Planilha (CSV)</button>
          <button class="btn btn-fantasma btn-sm" data-acao="an-imprimir">🖨 Relatório</button></div></div>
      <div class="seletores seletores-4">
        <div class="campo"><label>Eleição</label><select id="an-el" data-mudar="an-el">${elOpts}</select></div>
        <div class="campo"><label>Cargo</label><select id="an-cargo" data-mudar="an-cargo"></select></div>
        <div class="campo"><label>Município</label><select id="an-mun" data-mudar="an-mun"><option value="">Todo o Pará</option>${man.municipios.map((m) => `<option value="${m.cd}" ${String(m.cd) === String(A.mun) ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
        <div class="campo" style="position:relative"><label>Candidato (nome ou número)</label><input id="an-busca" autocomplete="off" placeholder="Buscar e adicionar…"><div id="an-sugestoes" class="sugestoes oculto"></div></div>
      </div>
      <div id="an-chips" class="chips"></div>
      <div class="sub-abas" id="an-visoes"></div>
      <div id="an-corpo"><div class="vazio"><div class="ic">⏳</div><p>Carregando dados do TSE…</p></div></div>`;
    el('an-busca').addEventListener('input', sugerir);
    el('an-busca').addEventListener('focus', sugerir);
    document.addEventListener('click', (e) => { const s = el('an-sugestoes'); if (s && !e.target.closest('#an-sugestoes') && e.target.id !== 'an-busca') s.classList.add('oculto'); });
    montarCargos();
    await atualizar();
  }
  function montarCargos() {
    const e = eleicaoAtual(); const sel = el('an-cargo'); if (!sel) return;
    if (!e.cargos.some((c) => c.cd === A.cargo)) A.cargo = e.cargos[e.cargos.length - 1].cd;
    sel.innerHTML = e.cargos.map((c) => `<option value="${c.cd}" ${c.cd === A.cargo ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
  }
  function chips() {
    const alvo = el('an-chips'); if (!alvo) return;
    alvo.innerHTML = A.cands.map((c, i) => `<span class="chip"><span class="chip-cor" style="background:var(--serie-${i + 1})"></span><b>${esc(c.urna)}</b> ${esc(c.partido)} · ${c.nr}
      <button data-acao="an-remover" data-i="${i}" title="Remover">✕</button></span>`).join('') +
      (A.cands.length ? (A.cands.length < 3 ? '<span class="mut" style="font-size:.78rem">Adicione até 3 candidatos para comparar.</span>' : '') : '<span class="mut" style="font-size:.8rem">Nenhum candidato escolhido: veja o ranking abaixo e toque em um nome para analisar.</span>');
  }
  function visoes() {
    const alvo = el('an-visoes'); if (!alvo) return;
    const v = [['votos', A.cands.length > 1 ? 'Comparação' : A.cands.length ? 'Votos' : 'Ranking'], ['buscar', 'Onde buscar votos'], ['partido', 'Força do partido'], ['eleitorado', 'Eleitorado']];
    alvo.innerHTML = v.map(([k, n]) => `<button class="${A.visao === k ? 'sel' : ''}" data-acao="an-visao" data-v="${k}">${n}</button>`).join('');
  }
  // Sugestões de candidato (do recorte atual; cargo municipal busca no estado todo).
  function sugerir() {
    const cx = el('an-sugestoes'), q = Comum.chaveTexto(el('an-busca').value);
    if (!cx || !A.calc) return;
    let fonte = [];
    if (A.calc.indice && !A.calc.cargo.estadual) fonte = A.calc.indice.v.filter((v) => v[4] === 0).map((v) => ({ c: candDe(v), votos: v[5], mun: (munPorCd(v[7]) || {}).nome }));
    else fonte = (A.calc.ranking || []).map((r) => ({ c: { nr: r.nr, urna: r.urna, partido: r.partido, sit: r.sit, cd: A.mun && !A.calc.cargo.estadual ? Number(A.mun) : 0 }, votos: r.votos }));
    const achados = (q ? fonte.filter((x) => Comum.chaveTexto(x.c.urna).includes(q) || String(x.c.nr).startsWith(q) || Comum.chaveTexto(x.c.partido) === q) : fonte).slice(0, 14);
    cx.innerHTML = achados.length ? achados.map((x) => `<button data-acao="an-add" data-nr="${x.c.nr}" data-cd="${x.c.cd || ''}" data-urna="${esc(x.c.urna)}" data-partido="${esc(x.c.partido)}" data-sit="${esc(x.c.sit)}">
      <b>${esc(x.c.urna)}</b> <span class="mut">${esc(x.c.partido)} · ${x.c.nr}${x.mun ? ' · ' + esc(x.mun) : ''} · ${fmt(x.votos)} votos</span></button>`).join('') : '<div class="mut" style="padding:.6rem">Nenhum candidato encontrado neste recorte.</div>';
    cx.classList.remove('oculto');
  }
  function addCand(c) {
    if (c.cd && String(c.cd) !== String(A.mun)) { A.mun = String(c.cd); A.cands = []; const s = el('an-mun'); if (s) s.value = A.mun; A.nivel = 'bairro'; A.fBairro = A.fLocal = null; }
    if (A.cands.some((x) => x.nr === c.nr)) return;
    if (A.cands.length >= 3) return toast('Compare no máximo 3 candidatos. Remova um para trocar.');
    A.cands.push(c);
    const b = el('an-busca'); if (b) b.value = '';
    const s = el('an-sugestoes'); if (s) s.classList.add('oculto');
    atualizar();
  }

  async function atualizar() {
    const corpo = el('an-corpo'); if (!corpo) return;
    if (A.mun && A.nivel === 'municipio') A.nivel = 'bairro';
    if (!A.mun) { A.nivel = 'municipio'; A.fBairro = A.fLocal = null; }
    chips(); visoes();
    try {
      if (A.visao === 'partido') return await visaoPartido(corpo);
      if (A.visao === 'eleitorado') return await visaoEleitorado(corpo);
      A.calc = await calcular();
      if (A.visao === 'buscar') return await visaoBuscar(corpo);
      visaoVotos(corpo);
    } catch (e) {
      corpo.innerHTML = `<div class="vazio"><div class="ic">⚠️</div><p>Não foi possível carregar estes dados do TSE.</p></div>`;
    }
  }

  // ------------------------------------------------------------ visão: votos / ranking / comparação
  function linhasVisiveis() {
    const C = A.calc; let ls = C.linhas.slice();
    const f = Comum.chaveTexto(A.filtro);
    if (f) ls = ls.filter((l) => Comum.chaveTexto(l.nome + ' ' + (l.sub || '')).includes(f));
    const temCand = A.cands.length > 0;
    const chave = { votos: (l) => (temCand ? l.votos[0] : l.validos), pct: (l) => (temCand ? pctN(l.votos[0], l.validos) : 0), eleitores: (l) => l.eleitores || 0 }[A.ordem];
    if (A.ordem === 'nome') ls.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
    else ls.sort((a, b) => chave(b) - chave(a) || a.nome.localeCompare(b.nome, 'pt-BR'));
    return ls;
  }
  function trilha() {
    const p = [`<button data-acao="an-ir" data-n="estado">Pará</button>`];
    if (A.mun) p.push(`<button data-acao="an-ir" data-n="mun">${esc((munPorCd(A.mun) || {}).nome || '')}</button>`);
    if (A.mun && A.fBairro != null && (A.nivel === 'local' || A.nivel === 'secao')) { const g = A._nomeBairro || 'Bairro'; p.push(`<button data-acao="an-ir" data-n="bairro">${esc(g)}</button>`); }
    if (A.mun && A.fLocal != null && A.nivel === 'secao') p.push(`<span>${esc(A._nomeLocal || 'Local')}</span>`);
    return `<div class="trilha">${p.join('<span class="sep">›</span>')}</div>`;
  }
  function leitura() {
    const C = A.calc; if (!A.cands.length || !C.linhas.length) return [];
    const c0 = A.cands[0], tot = C.candTot[0], frases = [];
    const escopo = A.mun ? (munPorCd(A.mun) || {}).nome : 'no Pará';
    const nv = nomeNivel(A.nivel === 'municipio' && A.mun ? 'bairro' : A.nivel, true);
    frases.push(`<b>${esc(c0.urna)}</b> (${esc(c0.partido)}) teve <b>${fmt(tot)} votos</b> ${A.mun ? 'em ' + esc(escopo) : escopo}: ${pct(tot, C.tot.validos)} dos votos válidos, ${C.candPos[0] ? C.candPos[0] + 'º lugar entre os candidatos' : 'sem votos neste recorte'}${c0.sit ? ' (' + esc(c0.sit) + ')' : ''}.`);
    const ord = C.linhas.slice().sort((a, b) => b.votos[0] - a.votos[0]);
    if (tot > 0 && ord.length >= 4) {
      const top = ord.slice(0, 3), s = top.reduce((x, l) => x + l.votos[0], 0);
      frases.push(`Os 3 maiores ${nv} somam <b>${pct(s, tot)}</b> dos votos dele: ${top.map((l) => `${esc(l.nome)} (${fmt(l.votos[0])})`).join(', ')}.`);
    }
    const minimo = Math.max(30, C.tot.validos / Math.max(1, C.linhas.length) * 0.25);
    const base = C.linhas.filter((l) => l.validos >= minimo);
    if (base.length >= 3 && tot > 0) {
      const porPct = base.slice().sort((a, b) => pctN(b.votos[0], b.validos) - pctN(a.votos[0], a.validos));
      const melhor = porPct[0];
      frases.push(`Melhor desempenho proporcional: <b>${esc(melhor.nome)}</b>, com ${pct(melhor.votos[0], melhor.validos)} dos válidos (${fmt(melhor.votos[0])} votos).`);
      const media = tot / C.tot.validos;
      const espaco = base.map((l) => ({ l, falta: Math.max(0, media - l.votos[0] / l.validos) * l.validos })).sort((a, b) => b.falta - a.falta)[0];
      if (espaco && espaco.falta >= 5) frases.push(`Maior espaço para crescer: <b>${esc(espaco.l.nome)}</b> — ${fmt(espaco.l.validos)} votos válidos e só ${pct(espaco.l.votos[0], espaco.l.validos)} para ele. Chegar à própria média renderia cerca de ${fmt(Math.round(espaco.falta))} votos.`);
    }
    const primeiros = C.linhas.filter((l) => l.pos[0] === 1 && l.votos[0] > 0).length;
    if (tot > 0) frases.push(`Foi o mais votado em <b>${primeiros}</b> de ${C.linhas.length} ${nv}.`);
    for (let j = 1; j < A.cands.length; j++) {
      const adv = A.cands[j]; let ganha = 0, perde = 0, maiorV = null, maiorD = null;
      for (const l of C.linhas) {
        const d = l.votos[0] - l.votos[j];
        if (d > 0) ganha++; else if (d < 0) perde++;
        if (!maiorV || d > maiorV.d) maiorV = { d, l }; if (!maiorD || d < maiorD.d) maiorD = { d, l };
      }
      const sinal = (d) => (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d));
      frases.push(`Contra <b>${esc(adv.urna)}</b>: vence em ${ganha} e perde em ${perde} ${nv}. ` +
        (maiorV.d > 0 ? `Maior vantagem em ${esc(maiorV.l.nome)} (${sinal(maiorV.d)} votos)` : `Não vence em nenhum; a menor diferença é em ${esc(maiorV.l.nome)} (${sinal(maiorV.d)} votos)`) +
        (maiorD.d < 0 ? `; maior desvantagem em ${esc(maiorD.l.nome)} (${sinal(maiorD.d)}).` : '.'));
    }
    return frases;
  }
  function visaoVotos(corpo) {
    const C = A.calc;
    if (C.precisaMun) {
      corpo.innerHTML = `<div class="vazio"><div class="ic">🏙️</div><p><b>${esc(C.cargo.nome)}</b> é eleição municipal.<br>Escolha o município acima ou busque o candidato pelo nome — o app abre a cidade dele.</p></div>`;
      return;
    }
    if (C.semDados) { corpo.innerHTML = `<div class="vazio"><div class="ic">🗳️</div><p>Não houve votação para este cargo/turno neste município.</p></div>`; return; }
    const temCand = A.cands.length > 0, multi = A.cands.length > 1;
    const niveis = A.mun ? NIVEIS.filter((n) => n[0] !== 'municipio') : NIVEIS.filter((n) => n[0] === 'municipio');
    const kpis = temCand ? A.cands.map((c, i) => `<div class="cartao kpi"><span class="kpi-cor" style="background:var(--serie-${i + 1})"></span><span class="n">${fmt(C.candTot[i])}</span>
        <span class="r">${esc(c.urna)} · ${pct(C.candTot[i], C.tot.validos)} dos válidos · ${C.candPos[i] ? C.candPos[i] + 'º lugar' : 'sem votos aqui'}</span></div>`).join('')
      : `<div class="cartao kpi destaque"><span class="n">${fmt(C.tot.validos)}</span><span class="r">Votos válidos</span></div>
         <div class="cartao kpi"><span class="n">${fmt(C.ranking.length)}</span><span class="r">Candidatos com voto</span></div>`;
    const extra = `<div class="cartao kpi"><span class="n">${fmt(C.tot.brancos + C.tot.nulos)}</span><span class="r">Brancos e nulos (${pct(C.tot.brancos + C.tot.nulos, C.tot.validos + C.tot.brancos + C.tot.nulos)})</span></div>`;
    const frases = leitura();
    corpo.innerHTML = `
      ${trilha()}
      <div class="grade g4">${kpis}${extra}</div>
      ${frases.length ? `<div class="cartao leitura"><div class="tit">💡 Leitura automática</div><ul>${frases.map((f) => `<li>${f}</li>`).join('')}</ul></div>` : ''}
      <div class="an-grade">
        <div class="an-mapa"><div class="mapa-caixa mapa-analise"><div id="an-mapa-alvo"></div></div>
          <p class="nota-fonte">${temCand ? (multi ? 'Cor = quem venceu entre os escolhidos; tamanho = votos do vencedor.' : 'Tamanho do círculo = votos do candidato.') : 'Tamanho do círculo = votos válidos.'}${A.nivel === 'secao' ? ' Seções do mesmo local ficam no mesmo ponto.' : ''}</p>
          ${multi ? `<div class="legenda-series">${A.cands.map((c, i) => `<span><i style="background:var(--serie-${i + 1})"></i>${esc(c.urna)}</span>`).join('')}</div>` : ''}</div>
        <div class="an-tabela">
          <div class="an-barra">
            <div class="segmentos">${niveis.map(([k, n]) => `<button class="${(A.nivel === k) ? 'sel' : ''}" data-acao="an-nivel" data-n="${k}">${n}</button>`).join('')}</div>
            <input id="an-filtro" placeholder="🔎 Filtrar ${nomeNivel(A.nivel, true)}" value="${esc(A.filtro)}">
            <select id="an-ordem" data-mudar="an-ordem"><option value="votos" ${A.ordem === 'votos' ? 'selected' : ''}>Mais votos</option>${temCand ? `<option value="pct" ${A.ordem === 'pct' ? 'selected' : ''}>Maior %</option>` : ''}<option value="eleitores" ${A.ordem === 'eleitores' ? 'selected' : ''}>Mais eleitores</option><option value="nome" ${A.ordem === 'nome' ? 'selected' : ''}>Nome</option></select>
          </div>
          <div id="an-tab"></div>
        </div>
      </div>
      ${temCand && C.linhas.length >= 6 ? forteFraco() : ''}
      ${!temCand ? rankingHtml(30) : `<details class="cartao" style="margin-top:1rem"><summary style="cursor:pointer;font-weight:700">🏆 Ranking do recorte (${fmt(C.ranking.length)} candidatos)</summary>${rankingHtml(40)}</details>`}
      <p class="nota-fonte">Fonte: TSE — Portal de Dados Abertos, ${esc(C.el.nome)}. Válidos = votos nominais + votos de legenda. Bairro conforme o cadastro do local de votação no TSE.</p>`;
    const f = el('an-filtro'); if (f) f.addEventListener('input', (e) => { A.filtro = e.target.value; clearTimeout(A._tf); A._tf = setTimeout(tabela, 200); });
    tabela(); mapa();
  }
  function rankingHtml(n) {
    const C = A.calc;
    return `<div class="tab-rolagem" style="margin-top:.8rem"><table class="tab"><thead><tr><th>#</th><th>Candidato</th><th>Partido</th><th class="num">Votos</th><th class="num">% válidos</th><th>Situação</th><th></th></tr></thead><tbody>
      ${C.ranking.slice(0, n).map((r, i) => `<tr><td>${i + 1}º</td><td><b>${esc(r.urna)}</b> <span class="mut">${r.nr}</span></td><td>${esc(r.partido)}</td><td class="num">${fmt(r.votos)}</td><td class="num">${pct(r.votos, C.tot.validos)}</td><td>${esc(r.sit || '')}</td>
        <td><button class="btn btn-fantasma btn-sm" data-acao="an-add" data-nr="${r.nr}" data-cd="${!C.cargo.estadual && A.mun ? A.mun : ''}" data-urna="${esc(r.urna)}" data-partido="${esc(r.partido)}" data-sit="${esc(r.sit || '')}">Analisar</button></td></tr>`).join('')}
      </tbody></table></div>${C.ranking.length > n ? `<p class="mut" style="font-size:.76rem">Mostrando os ${n} primeiros. Use a busca para achar qualquer candidato.</p>` : ''}`;
  }
  function forteFraco() {
    const C = A.calc; const minimo = Math.max(30, C.tot.validos / C.linhas.length * 0.25);
    const base = C.linhas.filter((l) => l.validos >= minimo).sort((a, b) => pctN(b.votos[0], b.validos) - pctN(a.votos[0], a.validos));
    if (base.length < 6) return '';
    const bloco = (tit, ls) => `<div class="cartao"><div class="tit">${tit}</div>${ls.map((l) => `<div class="barra-linha"><span class="rot" title="${esc(l.nome)}">${esc(l.nome)}</span>
      <span class="trilho"><span class="barra" style="width:${Math.max(2, Math.min(100, pctN(l.votos[0], l.validos) / Math.max(0.1, pctN(base[0].votos[0], base[0].validos)) * 100))}%"></span></span>
      <span class="val">${pct(l.votos[0], l.validos)} <span class="mut">· ${fmt(l.votos[0])}</span></span></div>`).join('')}</div>`;
    return `<div class="grade g2" style="margin-top:1rem">${bloco('💪 Onde ' + esc(A.cands[0].urna) + ' é mais forte (% dos válidos)', base.slice(0, 6))}${bloco('🌱 Onde é mais fraco (com eleitorado relevante)', base.slice(-6).reverse())}</div>`;
  }
  function tabela() {
    const alvo = el('an-tab'); if (!alvo) return;
    const C = A.calc, ls = linhasVisiveis(), temCand = A.cands.length > 0, multi = A.cands.length > 1;
    const LIM = 400;
    const cab = `<tr><th>${esc(NIVEIS.find((n) => n[0] === (A.nivel === 'municipio' && A.mun ? 'bairro' : A.nivel))[1])}</th>
      ${temCand ? A.cands.map((c, i) => `<th class="num"><span class="chip-cor" style="background:var(--serie-${i + 1})"></span>${esc(c.urna.split(' ')[0])}</th><th class="num">%</th>${multi ? '' : '<th class="num">Pos.</th>'}`).join('') : '<th>Mais votado</th>'}
      <th class="num">Válidos</th>${A.nivel === 'secao' ? '' : '<th class="num">Eleitores</th>'}</tr>`;
    const corpo = ls.slice(0, LIM).map((l) => {
      const vence = multi ? l.votos.indexOf(Math.max(...l.votos)) : -1;
      return `<tr class="click" data-acao="an-linha" data-k="${esc(l.chave)}"><td><b>${esc(l.nome)}</b>${l.sub ? `<div class="mut sub">${esc(l.sub)}</div>` : ''}</td>
        ${temCand ? A.cands.map((c, i) => `<td class="num ${multi && vence === i && l.votos[i] > 0 ? 'vence' : ''}">${fmt(l.votos[i])}</td><td class="num">${pct(l.votos[i], l.validos)}</td>${multi ? '' : `<td class="num">${l.pos[i] && l.votos[i] ? l.pos[i] + 'º' : '—'}</td>`}`).join('')
          : `<td>${l.lider ? esc(l.lider.urna) + ` <span class="mut">${esc(l.lider.partido)} · ${fmt(l.lider.votos)}</span>` : '—'}</td>`}
        <td class="num">${fmt(l.validos)}</td>${A.nivel === 'secao' ? '' : `<td class="num">${l.eleitores ? fmt(l.eleitores) : '—'}</td>`}</tr>`;
    }).join('');
    alvo.innerHTML = `<div class="tab-rolagem"><table class="tab"><thead>${cab}</thead><tbody>${corpo || '<tr><td colspan="9" class="mut">Nada encontrado.</td></tr>'}</tbody></table></div>
      <p class="mut" style="font-size:.76rem;margin:.4rem 0 0">${fmt(ls.length)} ${nomeNivel(A.nivel === 'municipio' && A.mun ? 'bairro' : A.nivel, ls.length !== 1)}${ls.length > LIM ? ` · mostrando ${LIM} (a planilha traz todos)` : ''} · toque numa linha para detalhar.</p>`;
  }
  function mapa() {
    const alvo = el('an-mapa-alvo'); if (!alvo || !window.MapaBrasil) return;
    if (A.mapa && A.mapa.destruir) A.mapa.destruir();
    let camada = 'padrao'; try { camada = localStorage.getItem('cc-camada') || 'padrao'; } catch (e) {}
    A.mapa = window.MapaBrasil.montarMapa(alvo, { camada });
    if (!A.mapa) return;
    A.mapa.setOverlay('secoes', false); A.mapa.setOverlay('equipe', false);
    const C = A.calc, temCand = A.cands.length > 0, multi = A.cands.length > 1;
    const itens = C.linhas.filter((l) => l.lat != null && isFinite(l.lat)).map((l) => {
      const vence = multi ? l.votos.indexOf(Math.max(...l.votos)) : 0;
      const valor = temCand ? l.votos[vence] : l.validos;
      const rot = `<b>${esc(l.nome)}</b>${l.sub ? '<br>' + esc(l.sub) : ''}<br>` + (temCand ? A.cands.map((c, i) => `${esc(c.urna)}: <b>${fmt(l.votos[i])}</b> (${pct(l.votos[i], l.validos)})`).join('<br>') : `Válidos: <b>${fmt(l.validos)}</b>${l.lider ? '<br>Mais votado: ' + esc(l.lider.urna) : ''}`);
      return { lat: l.lat, lng: l.lng, valor, cor: corSerie(temCand ? vence : 0), rotulo: rot, chave: l.chave };
    });
    A.mapa.setVotos(itens, (v) => abrirLinha(v.chave));
    const pts = itens.map((i) => [i.lat, i.lng]);
    if (pts.length > 1) A.mapa._mapa.fitBounds(pts, { padding: [26, 26], maxZoom: 15, animate: false });
    else if (pts.length === 1) A.mapa._mapa.setView(pts[0], 15, { animate: false });
  }
  // Clique numa linha/círculo: desce um nível (município › bairro › local › seção).
  function abrirLinha(chave) {
    const l = A.calc.linhas.find((x) => x.chave === chave); if (!l) return;
    A.filtro = '';
    if (l.tipo === 'municipio') { A.mun = l.chave; const s = el('an-mun'); if (s) s.value = A.mun; A.nivel = 'bairro'; if (!A.calc.cargo.estadual) A.cands = []; return atualizar(); }
    if (l.tipo === 'bairro') { A.fBairro = l.bairroChave; A._nomeBairro = l.nome; A.fLocal = null; A.nivel = 'local'; return atualizar(); }
    if (l.tipo === 'zona') { A.fBairro = null; A.fLocal = null; A.nivel = 'local'; A.filtro = 'Zona ' + l.chave.slice(1); return atualizar(); }
    if (l.tipo === 'local') return folhaLocal(l.localId, l);
    if (l.tipo === 'secao') return folhaSecaoVotos(l);
  }

  // ------------------------------------------------------------ detalhe de um local / seção
  function barras(titulo, rotulos, valores) {
    const tot = valores.reduce((s, v) => s + v, 0), max = Math.max(1, ...valores);
    return `<div class="tit" style="margin:.9rem 0 .4rem">${titulo}</div>${rotulos.map((r, i) => `<div class="barra-linha"><span class="rot">${esc(r)}</span>
      <span class="trilho"><span class="barra" style="width:${Math.max(1.5, valores[i] / max * 100)}%"></span></span><span class="val">${pct(valores[i], tot)} <span class="mut">· ${fmt(valores[i])}</span></span></div>`).join('')}`;
  }
  async function perfilDe(cd, filtro) {
    const man = await manifesto(); if (!man.perfil) return null;
    const p = await tse(`perfil/${man.perfil}/${cd}.json`).catch(() => null); if (!p) return null;
    const g = [0, 0, 0], f = p.faixas.map(() => 0), e = p.escolaridade.map(() => 0);
    for (const [k, v] of Object.entries(p.locais)) {
      if (filtro && !filtro(k)) continue;
      v.g.forEach((x, i) => g[i] += x); v.f.forEach((x, i) => f[i] += x); v.e.forEach((x, i) => e[i] += x);
    }
    return { p, g, f, e, total: g.reduce((s, x) => s + x, 0) };
  }
  function perfilHtml(pf) {
    if (!pf || !pf.total) return '<p class="mut">Perfil do eleitorado indisponível para este recorte.</p>';
    return `<p class="mut">${fmt(pf.total)} eleitores (cadastro do TSE de ${pf.p.ano}).</p>` +
      barras('Gênero', pf.p.generos.filter((_, i) => pf.g[i] > 0), pf.g.filter((x) => x > 0)) +
      barras('Faixa etária', pf.p.faixas, pf.f) + barras('Escolaridade', pf.p.escolaridade, pf.e);
  }
  // id no formato tse-<cd>-<zona>-<nr>
  async function folhaLocal(id, linha) {
    const m = /^tse-(\d+)-(\d+)-(\d+)$/.exec(String(id || '')); if (!m) return toast('Local sem código oficial.');
    const cd = m[1], zona = Number(m[2]), nr = Number(m[3]);
    abrirFolha(`<div class="folha-topo"><h4>🗳️ Local de votação</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div><div class="vazio"><p>Carregando…</p></div>`);
    try {
      const man = await manifesto();
      const el0 = eleicaoAtual(), cargo = cargoAtual();
      const L = (await locaisDoAno(man.ano_locais)).get(`${cd}-${zona}-${nr}`) || (await locaisDoAno(el0.ano)).get(`${cd}-${zona}-${nr}`);
      const arq = await tse(`votos/${el0.id}/${cd}.json`).catch(() => null);
      const V = arq && arq.cargos[cargo.cd];
      let votosHtml = '<p class="mut">Sem votação deste cargo neste local.</p>', secoes = [];
      if (V) {
        const acc = new Int32Array(V.v.length);
        for (const s of V.s) if (s[0] === zona && s[2] === nr) { secoes.push(s[1]); for (let k = 3; k < s.length; k += 2) acc[s[k]] += s[k + 1]; }
        let validos = 0; acc.forEach((q, i) => { if (V.v[i][4] < 2) validos += q; });
        const top = V.v.map((v, i) => ({ v, q: acc[i] })).filter((x) => x.v[4] === 0 && x.q > 0).sort((a, b) => b.q - a.q);
        const meus = A.cands.map((c) => top.find((x) => x.v[0] === c.nr)).filter(Boolean);
        const lista = top.slice(0, 8).concat(meus.filter((x) => top.indexOf(x) >= 8));
        if (lista.length) votosHtml = `<table class="tab"><thead><tr><th>#</th><th>Candidato</th><th class="num">Votos</th><th class="num">% válidos</th></tr></thead><tbody>
          ${lista.map((x) => `<tr class="${A.cands.some((c) => c.nr === x.v[0]) ? 'realce' : ''}"><td>${top.indexOf(x) + 1}º</td><td><b>${esc(x.v[1])}</b> <span class="mut">${esc(x.v[2])}</span></td><td class="num">${fmt(x.q)}</td><td class="num">${pct(x.q, validos)}</td></tr>`).join('')}</tbody></table>
          <p class="mut" style="font-size:.76rem">${fmt(validos)} votos válidos · ${secoes.length} seções (${esc(Comum.rotuloSecoes(secoes))})</p>`;
      }
      const pf = await perfilDe(cd, (k) => k === `${zona}-${nr}`);
      abrirFolha(`<div class="folha-topo"><h4>🗳️ ${esc(L ? L.nome : (linha && linha.nome) || 'Local de votação')}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
        <p class="mut">${esc(L ? [L.bairro, L.municipio, 'Zona ' + Number(L.zona)].filter(Boolean).join(' · ') : '')}${L && L.endereco ? '<br>📍 ' + esc(L.endereco) : ''}${L && L.eleitores ? '<br>' + fmt(L.eleitores) + ' eleitores aptos' : ''}</p>
        <div class="tit" style="margin:.8rem 0 .4rem">${esc(cargo.nome)} · ${esc(el0.nome)}</div>${votosHtml}
        ${V && A.mun === cd ? `<button class="btn btn-fantasma btn-bloco" style="margin:.6rem 0" data-acao="an-secoes-local" data-k="${zona}-${nr}" data-nome="${esc(L ? L.nome : '')}">Ver seção por seção</button>` : ''}
        <div class="tit" style="margin:1rem 0 0">👥 Perfil do eleitorado</div>${perfilHtml(pf)}
        ${L && L.lat != null ? `<a class="btn btn-fantasma btn-bloco" style="margin-top:.8rem" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${L.lat},${L.lng}">🧭 Traçar rota até aqui</a>` : ''}`);
    } catch (e) { abrirFolha(`<div class="folha-topo"><h4>Local de votação</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div><p class="mut">Não foi possível carregar os dados deste local.</p>`); }
  }
  function folhaSecaoVotos(l) {
    const C = A.calc; const tipos = C.votaveis.map((v) => v[4]);
    const top = C.votaveis.map((v, i) => ({ v, q: l.acc[i] })).filter((x) => tipos[C.votaveis.indexOf(x.v)] === 0 && x.q > 0).sort((a, b) => b.q - a.q);
    abrirFolha(`<div class="folha-topo"><h4>${esc(l.nome)}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <p class="mut">${esc(l.sub || '')} · ${fmt(l.validos)} válidos · ${fmt(l.brancos)} brancos · ${fmt(l.nulos)} nulos</p>
      <table class="tab"><thead><tr><th>#</th><th>Candidato</th><th class="num">Votos</th><th class="num">%</th></tr></thead><tbody>
      ${top.slice(0, 25).map((x, i) => `<tr class="${A.cands.some((c) => c.nr === x.v[0]) ? 'realce' : ''}"><td>${i + 1}º</td><td><b>${esc(x.v[1])}</b> <span class="mut">${esc(x.v[2])}</span></td><td class="num">${fmt(x.q)}</td><td class="num">${pct(x.q, l.validos)}</td></tr>`).join('')}</tbody></table>`);
  }

  // ------------------------------------------------------------ visão: onde buscar votos
  async function visaoBuscar(corpo) {
    const C = A.calc;
    if (!A.cands.length || !A.mun || C.precisaMun || C.semDados) {
      corpo.innerHTML = `<div class="vazio"><div class="ic">🎯</div><p>Escolha <b>um município</b> e <b>um candidato</b> de referência.<br>O app lista os locais com muito eleitor e pouco voto — onde vale concentrar a campanha.</p></div>`;
      return;
    }
    const nivelAnt = A.nivel, fb = A.fBairro, fl = A.fLocal;
    A.nivel = 'local'; A.fBairro = null; A.fLocal = null;
    const L = await calcular();
    A.nivel = nivelAnt; A.fBairro = fb; A.fLocal = fl;
    const media = L.tot.validos ? L.candTot[0] / L.tot.validos : 0;
    let escalados = null;
    try { const esc0 = await api('/api/escala'); escalados = new Set(esc0.map((e) => e.local_voto_id)); } catch (e) {}
    const ls = L.linhas.map((l) => ({ l, potencial: Math.round(Math.max(0, media - (l.validos ? l.votos[0] / l.validos : 0)) * l.validos) }))
      .filter((x) => x.potencial > 0).sort((a, b) => b.potencial - a.potencial).slice(0, 25);
    A._buscar = ls;
    const total = ls.reduce((s, x) => s + x.potencial, 0);
    corpo.innerHTML = `${trilha()}
      <div class="cartao leitura"><div class="tit">🎯 Onde buscar votos — ${esc(A.cands[0].urna)} em ${esc((munPorCd(A.mun) || {}).nome || '')}</div>
        <ul><li>Média do candidato no município: <b>${pct(L.candTot[0], L.tot.validos)}</b> dos válidos (${esc(L.el.nome)}).</li>
        <li>Os locais abaixo têm eleitorado grande e ficaram <b>abaixo dessa média</b>. Alcançar a própria média neles renderia cerca de <b>${fmt(total)} votos</b>.</li>
        <li>É uma estimativa feita com o resultado passado, não uma previsão.</li></ul></div>
      <div class="tab-rolagem"><table class="tab"><thead><tr><th>Local de votação</th><th class="num">Eleitores</th><th class="num">Votos</th><th class="num">% no local</th><th class="num">Potencial</th><th>Equipe</th><th></th></tr></thead><tbody>
      ${ls.map((x) => `<tr><td><b>${esc(x.l.nome)}</b><div class="mut sub">${esc(x.l.sub || '')}</div></td><td class="num">${fmt(x.l.eleitores)}</td><td class="num">${fmt(x.l.votos[0])}</td>
        <td class="num">${pct(x.l.votos[0], x.l.validos)}</td><td class="num"><b>+${fmt(x.potencial)}</b></td>
        <td>${escalados ? (escalados.has(x.l.localId) ? '✅ escalada' : '⚠️ sem equipe') : '—'}</td>
        <td><button class="btn btn-fantasma btn-sm" data-acao="an-local" data-id="${esc(x.l.localId)}">Detalhes</button></td></tr>`).join('') || '<tr><td colspan="7" class="mut">O candidato já está na média ou acima em todos os locais.</td></tr>'}
      </tbody></table></div>
      <p class="nota-fonte">Potencial = (média do candidato no município − % dele no local) × votos válidos do local.</p>`;
  }

  // ------------------------------------------------------------ visão: força do partido entre eleições
  async function votosPartidoPorTerritorio(e, cargoCd, partido) {
    const out = new Map(); // chave -> { nome, votos, validos }
    if (!A.mun) {
      const R = await tse(`resumo/${e.id}/${cargoCd}.json`);
      if (R.m) {
        for (const [cd, pares] of Object.entries(R.m)) {
          let v = 0, val = 0;
          for (let k = 0; k < pares.length; k += 2) { const x = R.v[pares[k]]; if (x[4] < 2) { val += pares[k + 1]; if (x[2] === partido) v += pares[k + 1]; } }
          out.set(String(cd), { nome: (munPorCd(cd) || {}).nome || cd, votos: v, validos: val });
        }
      } else {
        for (const x of R.v) { if (x[4] >= 2) continue; const cd = String(x[7]); const o = out.get(cd) || { nome: (munPorCd(cd) || {}).nome || cd, votos: 0, validos: 0 }; o.validos += x[5]; if (x[2] === partido) o.votos += x[5]; out.set(cd, o); }
      }
      return out;
    }
    const arq = await tse(`votos/${e.id}/${A.mun}.json`).catch(() => null);
    const V = arq && arq.cargos[cargoCd]; if (!V) return out;
    const locs = await locaisDoAno(e.ano);
    for (const s of V.s) {
      const L = locs.get(`${A.mun}-${s[0]}-${s[2]}`);
      const k = L ? (L.bairro_chave || '~') : '~';
      const o = out.get(k) || { nome: L && L.bairro ? L.bairro : 'Sem bairro informado', votos: 0, validos: 0 };
      for (let i = 3; i < s.length; i += 2) { const x = V.v[s[i]]; if (x[4] < 2) { o.validos += s[i + 1]; if (x[2] === partido) o.votos += s[i + 1]; } }
      out.set(k, o);
    }
    return out;
  }
  async function visaoPartido(corpo) {
    const man = await manifesto();
    // Partidos disponíveis: do cargo proporcional da eleição escolhida.
    const prop = (e) => e.cargos.filter((c) => [7, 13, 6].includes(c.cd)).sort((a, b) => [7, 13, 6].indexOf(a.cd) - [7, 13, 6].indexOf(b.cd))[0];
    const eleicoes = man.eleicoes.filter((e) => e.turno === 1 && prop(e)).sort((a, b) => a.ano - b.ano);
    if (eleicoes.length < 1) { corpo.innerHTML = '<div class="vazio"><p>Sem eleições proporcionais carregadas.</p></div>'; return; }
    const Rref = await tse(`resumo/${eleicoes[eleicoes.length - 1].id}/${prop(eleicoes[eleicoes.length - 1]).cd}.json`);
    const partidos = [...new Set(Rref.v.filter((v) => v[4] < 2 && v[2]).map((v) => v[2]))].sort();
    if (!A.partido || !partidos.includes(A.partido)) A.partido = (A.cands[0] && partidos.includes(A.cands[0].partido)) ? A.cands[0].partido : partidos[0];
    const series = [];
    for (const e of eleicoes) series.push({ e, cargo: prop(e), dados: await votosPartidoPorTerritorio(e, prop(e).cd, A.partido) });
    const chaves = new Map();
    for (const s of series) for (const [k, o] of s.dados) if (!chaves.has(k)) chaves.set(k, o.nome);
    const linhas = [...chaves.entries()].map(([k, nome]) => ({ k, nome, v: series.map((s) => s.dados.get(k) || { votos: 0, validos: 0 }) }))
      .sort((a, b) => b.v[b.v.length - 1].votos - a.v[a.v.length - 1].votos);
    const tot = series.map((s) => [...s.dados.values()].reduce((a, o) => ({ votos: a.votos + o.votos, validos: a.validos + o.validos }), { votos: 0, validos: 0 }));
    A._partidoLinhas = { series, linhas };
    const ult = series.length - 1;
    corpo.innerHTML = `${trilha()}
      <div class="an-barra" style="margin-bottom:.8rem"><div class="campo" style="margin:0;min-width:180px"><label>Partido</label><select data-mudar="an-partido">${partidos.map((p) => `<option ${p === A.partido ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div></div>
      <div class="grade g4">${series.map((s, i) => `<div class="cartao kpi"><span class="n">${fmt(tot[i].votos)}</span><span class="r">${esc(A.partido)} · ${esc(s.cargo.nome)} ${s.e.ano} · ${pct(tot[i].votos, tot[i].validos)} dos válidos</span></div>`).join('')}</div>
      <div class="cartao leitura"><div class="tit">💡 Como ler</div><ul><li>Soma dos votos nominais e de legenda do <b>${esc(A.partido)}</b> em ${A.mun ? 'cada bairro de ' + esc((munPorCd(A.mun) || {}).nome || '') : 'cada município'}.</li>
        <li>As eleições têm cargos diferentes (${series.map((s) => esc(s.cargo.nome) + ' ' + s.e.ano).join(' × ')}): compare a <b>participação (%)</b>, não o número bruto.</li></ul></div>
      <div class="tab-rolagem"><table class="tab"><thead><tr><th>${A.mun ? 'Bairro' : 'Município'}</th>${series.map((s) => `<th class="num">${s.e.ano} votos</th><th class="num">${s.e.ano} %</th>`).join('')}${series.length > 1 ? '<th class="num">Variação</th>' : ''}</tr></thead><tbody>
      ${linhas.slice(0, 300).map((l) => { const d = series.length > 1 ? pctN(l.v[ult].votos, l.v[ult].validos) - pctN(l.v[0].votos, l.v[0].validos) : 0;
        return `<tr><td><b>${esc(l.nome)}</b></td>${l.v.map((x) => `<td class="num">${fmt(x.votos)}</td><td class="num">${pct(x.votos, x.validos)}</td>`).join('')}
          ${series.length > 1 ? `<td class="num ${d > 0.05 ? 'sobe' : d < -0.05 ? 'desce' : ''}">${d > 0 ? '▲ +' : d < 0 ? '▼ −' : ''}${Math.abs(d).toFixed(1).replace('.', ',')} p.p.</td>` : ''}</tr>`; }).join('')}
      </tbody></table></div>
      <p class="nota-fonte">Fonte: TSE. p.p. = pontos percentuais entre a primeira e a última eleição da tabela.</p>`;
  }

  // ------------------------------------------------------------ visão: eleitorado
  async function visaoEleitorado(corpo) {
    if (!A.mun) { corpo.innerHTML = `<div class="vazio"><div class="ic">👥</div><p>Escolha um município para ver o perfil do eleitorado<br>(gênero, faixa etária e escolaridade por bairro e local).</p></div>`; return; }
    const man = await manifesto();
    const locs = await locaisDoAno(man.ano_locais);
    const bairros = new Map();
    for (const l of locs.values()) if (String(l.cd_mun) === String(A.mun)) { const b = bairros.get(l.bairro_chave || '~') || { nome: l.bairro || 'Sem bairro informado', eleitores: 0, locais: 0 }; b.eleitores += l.eleitores; b.locais++; bairros.set(l.bairro_chave || '~', b); }
    const lista = [...bairros.entries()].sort((a, b) => b[1].eleitores - a[1].eleitores);
    if (A.pfBairro && !bairros.has(A.pfBairro)) A.pfBairro = '';
    const pf = await perfilDe(A.mun, A.pfBairro ? (k) => { const l = locs.get(`${A.mun}-${k}`); return l && (l.bairro_chave || '~') === A.pfBairro; } : null);
    corpo.innerHTML = `${trilha()}
      <div class="an-grade">
        <div class="cartao"><div class="campo"><label>Recorte</label><select data-mudar="an-pf-bairro"><option value="">Município inteiro</option>${lista.map(([k, b]) => `<option value="${esc(k)}" ${k === A.pfBairro ? 'selected' : ''}>${esc(b.nome)} (${fmt(b.eleitores)})</option>`).join('')}</select></div>
          ${perfilHtml(pf)}</div>
        <div><div class="tit" style="margin-bottom:.5rem">Eleitores por bairro (${man.ano_locais})</div>
          <div class="tab-rolagem"><table class="tab"><thead><tr><th>Bairro</th><th class="num">Eleitores</th><th class="num">Locais</th><th class="num">% do município</th></tr></thead><tbody>
          ${lista.map(([, b]) => `<tr><td><b>${esc(b.nome)}</b></td><td class="num">${fmt(b.eleitores)}</td><td class="num">${b.locais}</td><td class="num">${pct(b.eleitores, lista.reduce((s, x) => s + x[1].eleitores, 0))}</td></tr>`).join('')}</tbody></table></div></div>
      </div>
      <p class="nota-fonte">Fonte: TSE — perfil do eleitorado por seção (${man.perfil}) e eleitorado por local de votação (${man.ano_locais}).</p>`;
  }

  // ------------------------------------------------------------ exportar / imprimir
  function linhasExport() {
    const C = A.calc; if (!C || !C.linhas.length) return null;
    const cab = [NIVEIS.find((n) => n[0] === (A.nivel === 'municipio' && A.mun ? 'bairro' : A.nivel))[1], 'Detalhe'];
    A.cands.forEach((c) => cab.push(`${c.urna} (votos)`, `${c.urna} (%)`, `${c.urna} (posição)`));
    cab.push('Mais votado', 'Votos do mais votado', 'Válidos', 'Brancos', 'Nulos', 'Eleitores');
    const linhas = linhasVisiveis().map((l) => {
      const r = [l.nome, l.sub || ''];
      A.cands.forEach((c, i) => r.push(l.votos[i], l.validos ? (l.votos[i] / l.validos * 100).toFixed(2).replace('.', ',') : '', l.pos[i] || ''));
      r.push(l.lider ? l.lider.urna : '', l.lider ? l.lider.votos : '', l.validos, l.brancos, l.nulos, l.eleitores == null ? '' : l.eleitores);
      return r;
    });
    return { cab, linhas };
  }
  function baixarCsv() {
    const d = linhasExport(); if (!d) return toast('Abra a visão de votos para exportar.');
    const cel = (v) => { const s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const txt = '\ufeff' + [d.cab, ...d.linhas].map((r) => r.map(cel).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `votos-${A.el}-${Comum.chaveTexto(cargoAtual().nome).replace(/\s+/g, '-')}${A.mun ? '-' + Comum.chaveTexto((munPorCd(A.mun) || {}).nome || '').replace(/\s+/g, '-') : '-para'}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Planilha gerada (abre no Excel).');
  }
  function imprimir() {
    const d = linhasExport(); if (!d) return toast('Abra a visão de votos para gerar o relatório.');
    const C = A.calc, escopo = A.mun ? (munPorCd(A.mun) || {}).nome : 'Pará';
    const frases = leitura();
    dispararImpressao(cabecalhoImpressao(`Relatório de votos · ${C.cargo.nome} · ${C.el.nome} · ${escopo}`) +
      (A.cands.length ? `<table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px"><tr>${A.cands.map((c, i) => `<td style="padding:6px;border:1px solid #ccc"><b>${esc(c.urna)}</b> (${esc(c.partido)} · ${c.nr})<br>${fmt(C.candTot[i])} votos · ${pct(C.candTot[i], C.tot.validos)} dos válidos · ${C.candPos[i] || '—'}º lugar</td>`).join('')}</tr></table>` : '') +
      (frases.length ? `<div style="font-size:11px;margin-bottom:10px"><b>Leitura automática</b><ul style="margin:4px 0 0 16px;padding:0">${frases.map((f) => `<li>${f}</li>`).join('')}</ul></div>` : '') +
      `<table style="width:100%;border-collapse:collapse;font-size:9.5px"><tr style="background:#eef">${d.cab.map((c) => `<th style="padding:3px 4px;border:1px solid #ccc;text-align:left">${esc(c)}</th>`).join('')}</tr>
        ${d.linhas.slice(0, 250).map((r) => `<tr>${r.map((v) => `<td style="padding:2px 4px;border:1px solid #ddd">${esc(typeof v === 'number' ? fmt(v) : v)}</td>`).join('')}</tr>`).join('')}</table>
       <p style="font-size:9px;color:#666">Fonte: TSE — Portal de Dados Abertos.${d.linhas.length > 250 ? ' Mostrando as 250 primeiras linhas; a planilha CSV traz todas.' : ''}</p>`);
    toast('Preparando relatório…');
  }

  // ------------------------------------------------------------ registro no app
  EXT.abas.push({ id: 'analise', ic: '📈', nome: 'Análise', min: 'coordenador', ordem: 35 });
  EXT.telas.analise = tela;
  Object.assign(EXT.mudancas, {
    'an-el': (a) => { A.el = a.value; A.cands = []; A.fBairro = A.fLocal = null; montarCargos(); atualizar(); },
    'an-cargo': (a) => { A.cargo = Number(a.value); A.cands = []; atualizar(); },
    'an-mun': (a) => { A.mun = a.value; A.fBairro = A.fLocal = null; A.filtro = ''; A.nivel = A.mun ? 'bairro' : 'municipio'; if (!cargoAtual().estadual) A.cands = []; atualizar(); },
    'an-ordem': (a) => { A.ordem = a.value; tabela(); },
    'an-partido': (a) => { A.partido = a.value; atualizar(); },
    'an-pf-bairro': (a) => { A.pfBairro = a.value; atualizar(); },
  });
  Object.assign(EXT.acoes, {
    'an-add': (a) => addCand({ nr: Number(a.dataset.nr), cd: a.dataset.cd ? Number(a.dataset.cd) : 0, urna: a.dataset.urna, partido: a.dataset.partido, sit: a.dataset.sit }),
    'an-remover': (a) => { A.cands.splice(Number(a.dataset.i), 1); atualizar(); },
    'an-visao': (a) => { A.visao = a.dataset.v; atualizar(); },
    'an-nivel': (a) => { A.nivel = a.dataset.n; A.filtro = ''; if (A.nivel === 'zona' || A.nivel === 'bairro') { A.fBairro = A.fLocal = null; } atualizar(); },
    'an-linha': (a) => abrirLinha(a.dataset.k),
    'an-ir': (a) => { const n = a.dataset.n; A.filtro = '';
      if (n === 'estado') { A.mun = ''; const s = el('an-mun'); if (s) s.value = ''; if (!cargoAtual().estadual) A.cands = []; }
      else if (n === 'mun') { A.fBairro = A.fLocal = null; A.nivel = 'bairro'; }
      else if (n === 'bairro') { A.fLocal = null; A.nivel = 'local'; }
      atualizar(); },
    'an-local': (a) => folhaLocal(a.dataset.id),
    'an-secoes-local': (a) => { fecharFolha(); A.fLocal = a.dataset.k; A._nomeLocal = a.dataset.nome; A.fBairro = null; A.nivel = 'secao'; A.visao = 'votos'; atualizar(); },
    'an-csv': baixarCsv, 'an-imprimir': imprimir,
    // Chamado pelo Mapa Central ("Votos e eleitorado deste local").
    'analise-local': async (a) => { try { await manifesto(); await folhaLocal(a.dataset.id); } catch (e) { toast('Base do TSE indisponível.'); } },
  });
  window.CCAnalise = { estado: A, manifesto, locaisDoAno, calcular };
})();
