'use strict';
/* Mapa da Central — motor Leaflet (mapa de ruas de verdade, como nos apps de
   mapa do celular): arrasta, dá zoom contínuo e recarrega as imagens no nível
   certo, então nunca borra.

   - Locais de votação OFICIAIS (TSE): pontos leves quando o mapa está longe;
     de perto viram a urna com o raio real de 200 m.
   - Equipe em campo: pino pequeno de tamanho FIXO na tela (não cresce com o
     zoom), verde perto da seção e vermelho com "!" fora da área; move suave a
     cada atualização, sem piscar.
   - Camadas: Mapa, Satélite, Relevo + Trânsito ao vivo (TomTom, com chave).

   Interface (a mesma que o app já usava):
     MapaBrasil.montarMapa(alvo, {camada, onColaborador, onSecao})
       -> { render(pontos, locais, uf, ctx), zoom(f), reset(), setCamada(k),
            setOverlay(k, ligado), getEstado(), setTransito(chave),
            setVotos(lista), irPara(lat, lng, zoom), aoClicar(fn), destruir() } */

const UFS = [
  ['AC','Acre'],['AL','Alagoas'],['AP','Amapá'],['AM','Amazonas'],['BA','Bahia'],
  ['CE','Ceará'],['DF','Distrito Federal'],['ES','Espírito Santo'],['GO','Goiás'],
  ['MA','Maranhão'],['MT','Mato Grosso'],['MS','Mato Grosso do Sul'],['MG','Minas Gerais'],
  ['PA','Pará'],['PB','Paraíba'],['PR','Paraná'],['PE','Pernambuco'],['PI','Piauí'],
  ['RJ','Rio de Janeiro'],['RN','Rio Grande do Norte'],['RS','Rio Grande do Sul'],
  ['RO','Rondônia'],['RR','Roraima'],['SC','Santa Catarina'],['SP','São Paulo'],
  ['SE','Sergipe'],['TO','Tocantins'],
];
const IBGE_MUN = (uf) => `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`;
// Malha do estado do Pará (código IBGE 15) — desenha a forma do estado.
const IBGE_MALHA_PA = 'https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&qualidade=intermediaria';

// Camadas-base: Mapa (ruas), Satélite, Relevo e Ruas (OSM). Nenhuma exige chave.
const CAMADAS = {
  padrao: { nome: 'Mapa', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', sub: '', maxNativo: 18, credito: 'Mapa © Esri e colaboradores' },
  satelite: { nome: 'Satélite', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', sub: '', maxNativo: 18, credito: 'Imagens © Esri', escuro: true },
  relevo: { nome: 'Relevo', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', sub: 'abc', maxNativo: 16, credito: '© OpenTopoMap (CC-BY-SA)' },
  // O OpenStreetMap só entrega as imagens a quem informa a origem (referer).
  osm: { nome: 'Ruas (OSM)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', sub: '', maxNativo: 19, credito: '© OpenStreetMap', referer: true },
};
// Fluxo de trânsito ao vivo (verde/amarelo/vermelho por via). Exige chave da conta TomTom.
const TRANSITO_URL = (chave) => `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?tileSize=256&key=${encodeURIComponent(chave)}`;
const PA_LIMITES = [[-9.9, -58.95], [2.65, -46.0]];
const ZOOM_URNA = 14;      // a partir daqui a urna aparece no lugar do ponto
const ZOOM_ROTULO = 17;    // a partir daqui aparece o nome do local

let malhaPA = null; // GeoJSON do contorno do Pará (carrega uma vez)
async function carregarMalhaPA() {
  if (malhaPA !== null) return malhaPA;
  try { const r = await fetch(IBGE_MALHA_PA); malhaPA = await r.json(); }
  catch (e) { malhaPA = false; }
  return malhaPA;
}

// Distância em metros entre dois pontos (haversine).
function distanciaM(la1, lo1, la2, lo2) {
  const R = 6371000, r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
async function listarMunicipios(uf) {
  try { const r = await fetch(IBGE_MUN(uf)); const j = await r.json(); return j.map((m) => m.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')); }
  catch (e) { return []; }
}
const escM = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const corTema = (nome, padrao) => (getComputedStyle(document.documentElement).getPropertyValue(nome) || '').trim() || padrao;
function haQuanto(iso) {
  if (!iso) return '';
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'agora'; if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60); return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`;
}
// Envoltória convexa (cadeia monótona) — área aproximada dos locais de um bairro.
function envoltoria(pts) {
  const p = pts.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  if (p.length < 3) return p;
  const cruz = (o, a, b) => (a[1] - o[1]) * (b[0] - o[0]) - (a[0] - o[0]) * (b[1] - o[1]);
  const inf = [], sup = [];
  for (const q of p) { while (inf.length >= 2 && cruz(inf[inf.length - 2], inf[inf.length - 1], q) <= 0) inf.pop(); inf.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (sup.length >= 2 && cruz(sup[sup.length - 2], sup[sup.length - 1], q) <= 0) sup.pop(); sup.push(q); }
  return inf.slice(0, -1).concat(sup.slice(0, -1));
}
// Enquadramento que ignora poucos pontos muito afastados (coordenada errada na
// fonte não pode jogar o mapa para longe do recorte escolhido).
function limitesRobustos(pts) {
  if (pts.length < 12) return pts;
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.round((arr.length - 1) * f)))];
  const las = pts.map((p) => p[0]).sort((a, b) => a - b), los = pts.map((p) => p[1]).sort((a, b) => a - b);
  const f = pts.length >= 60 ? 0.02 : 0.05;
  const a = [q(las, f), q(los, f)], b = [q(las, 1 - f), q(los, 1 - f)];
  const mLa = (b[0] - a[0]) * 0.12 + 0.002, mLo = (b[1] - a[1]) * 0.12 + 0.002;
  return pts.filter((p) => p[0] >= a[0] - mLa && p[0] <= b[0] + mLa && p[1] >= a[1] - mLo && p[1] <= b[1] + mLo);
}

function montarMapa(alvo, opts) {
  opts = opts || {};
  alvo.innerHTML = '<div class="mapa-leaflet"></div><div class="mapa-aviso oculto"></div>';
  const div = alvo.querySelector('.mapa-leaflet'), aviso = alvo.querySelector('.mapa-aviso');
  if (!window.L) { div.innerHTML = '<div class="vazio"><p>Mapa indisponível (biblioteca não carregou).</p></div>'; return null; }
  const L = window.L;
  const map = L.map(div, { zoomControl: false, preferCanvas: true, zoomSnap: 0.25, zoomDelta: 1, minZoom: 4, maxZoom: 20, worldCopyJump: false, maxBoundsViscosity: 0.6 });
  map.fitBounds(PA_LIMITES);
  map.attributionControl.setPrefix(false);
  const tela = L.canvas({ padding: 0.4 });
  const est = { camada: CAMADAS[opts.camada] ? opts.camada : 'padrao', overlays: { secoes: true, raios: true, equipe: true, pa: false, transito: false } };
  let base = null, transito = null, chaveTransito = '', camadaPA = null;
  const gDestaque = L.layerGroup().addTo(map), gVotos = L.layerGroup().addTo(map);
  const gRaios = L.layerGroup().addTo(map), gPontos = L.layerGroup().addTo(map), gUrnas = L.layerGroup().addTo(map);
  const gHalos = L.layerGroup().addTo(map), gEquipe = L.layerGroup().addTo(map);
  let locais = [], pontos = [], assinatura = '', urnasNaTela = new Map(), aoClicarFn = null;
  const pinos = new Map(); // usuario_id -> { marcador, halo, chave }

  // ---------- camada-base ----------
  let errosTile = 0, tilesOk = 0;
  function aplicarBase() {
    if (base) map.removeLayer(base);
    const c = CAMADAS[est.camada];
    base = L.tileLayer(c.url, { subdomains: c.sub || 'abc', maxZoom: 20, maxNativeZoom: c.maxNativo, attribution: c.credito, detectRetina: false, crossOrigin: false,
      referrerPolicy: c.referer ? 'strict-origin-when-cross-origin' : false });
    errosTile = 0; tilesOk = 0;
    base.on('tileerror', () => { errosTile++; if (errosTile >= 6 && !tilesOk) { aviso.textContent = 'Sem conexão com o servidor de mapas — os pontos continuam valendo.'; aviso.classList.remove('oculto'); } });
    base.on('tileload', () => { tilesOk++; aviso.classList.add('oculto'); });
    base.addTo(map); base.bringToBack();
    div.classList.toggle('fundo-escuro', !!c.escuro);
  }
  function aplicarTransito() {
    if (transito) { map.removeLayer(transito); transito = null; }
    if (est.overlays.transito && chaveTransito) {
      transito = L.tileLayer(TRANSITO_URL(chaveTransito), { maxZoom: 20, maxNativeZoom: 18, opacity: 0.85, attribution: 'Trânsito © TomTom', zIndex: 5 }).addTo(map);
    }
  }
  async function aplicarPA() {
    if (camadaPA) { map.removeLayer(camadaPA); camadaPA = null; }
    if (!est.overlays.pa) return;
    const g = await carregarMalhaPA();
    if (g && est.overlays.pa) camadaPA = L.geoJSON(g, { interactive: false, style: { color: corTema('--primaria', '#2b3ea8'), weight: 2, fillOpacity: 0.04, dashArray: '6 4' } }).addTo(map);
  }

  // ---------- locais de votação ----------
  const rotuloLocal = (l) => `Z${l.zona || '—'} · ${l.n_secoes ? l.n_secoes + (l.n_secoes > 1 ? ' seções' : ' seção') : 'S' + (l.secao || '—')}`;
  const subLocal = (l) => [l.bairro, l.municipio].filter(Boolean).join(' · ') + ` — ${rotuloLocal(l)}${l.eleitores ? ' · ' + l.eleitores.toLocaleString('pt-BR') + ' eleitores' : ''}`;
  const dica = (l) => `<b>${escM(l.nome)}</b><br>${escM([l.bairro, l.municipio].filter(Boolean).join(' · '))}<br>${escM(rotuloLocal(l))}${l.eleitores ? ' · ' + l.eleitores.toLocaleString('pt-BR') + ' eleitores' : ''}`;
  const clicarLocal = (l) => { if (aoClicarFn) return; if (opts.onSecao) opts.onSecao({ id: l.id, nome: l.nome, lat: l.lat, lng: l.lng, sub: subLocal(l), local: l }); };
  function desenharPontos() {
    gPontos.clearLayers();
    const cor = corTema('--primaria', '#2b3ea8');
    for (const l of locais) {
      const m = L.circleMarker([l.lat, l.lng], { renderer: tela, radius: 4, color: '#fff', weight: 1, fillColor: cor, fillOpacity: 0.9 });
      m.bindTooltip(() => dica(l), { direction: 'top', offset: [0, -4] });
      m.on('click', () => clicarLocal(l));
      gPontos.addLayer(m);
    }
  }
  function iconeUrna(l, comNome) {
    return L.divIcon({ className: 'urna-ic', iconSize: [24, 24], iconAnchor: [12, 12],
      html: `<span class="urna-b">🗳️</span>${comNome ? `<span class="urna-n">${escM(l.nome.length > 26 ? l.nome.slice(0, 25) + '…' : l.nome)}</span>` : ''}` });
  }
  // De perto: só o que está na tela vira urna (DOM); de longe: pontos leves.
  function atualizarDetalhe() {
    const z = map.getZoom(), perto = z >= ZOOM_URNA && est.overlays.secoes;
    if (est.overlays.secoes && !perto) { if (!map.hasLayer(gPontos)) map.addLayer(gPontos); } else if (map.hasLayer(gPontos)) map.removeLayer(gPontos);
    if (!perto) { gUrnas.clearLayers(); gRaios.clearLayers(); urnasNaTela.clear(); return; }
    const lim = map.getBounds().pad(0.25), comNome = z >= ZOOM_ROTULO, novos = new Map();
    let n = 0;
    for (const l of locais) {
      if (!lim.contains([l.lat, l.lng])) continue;
      if (++n > 500) break;
      const chave = l.id + (comNome ? ':n' : '');
      let u = urnasNaTela.get(chave);
      if (!u) {
        u = L.marker([l.lat, l.lng], { icon: iconeUrna(l, comNome), keyboard: false, zIndexOffset: 100 });
        u.bindTooltip(() => dica(l), { direction: 'top', offset: [0, -12] });
        u.on('click', () => clicarLocal(l));
        gUrnas.addLayer(u);
      }
      novos.set(chave, u);
    }
    for (const [k, u] of urnasNaTela) if (!novos.has(k)) gUrnas.removeLayer(u);
    urnasNaTela = novos;
    gRaios.clearLayers();
    if (est.overlays.raios) {
      const cor = corTema('--primaria', '#2b3ea8');
      for (const k of novos.keys()) {
        const l = locaisPorId.get(k.replace(/:n$/, '')); if (!l) continue;
        gRaios.addLayer(L.circle([l.lat, l.lng], { renderer: tela, radius: l.raio_m || 200, color: cor, weight: 1, opacity: 0.38, fillColor: cor, fillOpacity: 0.035, interactive: false }));
      }
    }
  }
  let locaisPorId = new Map();
  map.on('moveend zoomend', atualizarDetalhe);

  // ---------- equipe em campo ----------
  const primeiro = (n) => String(n || '').split(' ')[0];
  function iconePino(p, parado) {
    return L.divIcon({ className: `pino-eq ${parado ? 'parado' : p.longe ? 'longe' : 'ok'}`, iconSize: [26, 26], iconAnchor: [13, 13],
      html: `<span class="pino-b">${p.longe && !parado ? '!' : ''}</span><span class="pino-n">${escM(primeiro(p.nome))}</span>` });
  }
  function desenharEquipe() {
    const vivos = new Set();
    for (const p of pontos) {
      if (!isFinite(p.lat) || !isFinite(p.lng)) continue;
      vivos.add(p.usuario_id);
      const parado = p.atualizado_em && Date.now() - new Date(p.atualizado_em).getTime() > 10 * 60000;
      const chave = `${p.longe ? 1 : 0}${parado ? 1 : 0}${p.nome}`;
      let r = pinos.get(p.usuario_id);
      if (!r) {
        const m = L.marker([p.lat, p.lng], { icon: iconePino(p, parado), zIndexOffset: 1000, keyboard: false });
        r = { marcador: m, halo: null, chave, p };
        m.bindTooltip(() => {
          const q = r.p;
          const dist = q.dist == null ? '' : `<br>${q.longe ? '⚠️ fora da área' : '✅ na área'} · ${q.dist < 1000 ? Math.round(q.dist) + ' m' : (q.dist / 1000).toFixed(1) + ' km'} ${q.local_proximo ? 'de ' + escM(q.local_proximo) : 'do local mais próximo'}`;
          return `<b>${escM(q.nome)}</b><br>atualizado ${haQuanto(q.atualizado_em)}${q.precisao ? ' · GPS ±' + q.precisao + ' m' : ''}${dist}`;
        }, { direction: 'top', offset: [0, -12] });
        m.on('click', () => { if (!aoClicarFn && opts.onColaborador) opts.onColaborador(r.p.usuario_id, r.p.nome); });
        gEquipe.addLayer(m); pinos.set(p.usuario_id, r);
      } else {
        r.marcador.setLatLng([p.lat, p.lng]); // move no lugar: sem piscar e sem recriar
        if (r.chave !== chave) { r.marcador.setIcon(iconePino(p, parado)); r.chave = chave; }
      }
      r.p = p;
      // Halo de precisão só quando o GPS está impreciso (> 30 m).
      if (p.precisao && p.precisao > 30) {
        if (!r.halo) { r.halo = L.circle([p.lat, p.lng], { renderer: tela, radius: p.precisao, color: '#64748b', weight: 1, opacity: 0.5, fillOpacity: 0.08, interactive: false }); gHalos.addLayer(r.halo); }
        else { r.halo.setLatLng([p.lat, p.lng]); r.halo.setRadius(p.precisao); }
      } else if (r.halo) { gHalos.removeLayer(r.halo); r.halo = null; }
    }
    for (const [id, r] of pinos) if (!vivos.has(id)) { gEquipe.removeLayer(r.marcador); if (r.halo) gHalos.removeLayer(r.halo); pinos.delete(id); }
  }

  // ---------- enquadramento ----------
  function enquadrar(animar) {
    const pts = (locais.length ? locais : pontos).filter((x) => isFinite(x.lat) && isFinite(x.lng)).map((x) => [x.lat, x.lng]);
    if (!pts.length) { map.fitBounds(PA_LIMITES, { animate: !!animar }); return; }
    const uso = limitesRobustos(pts);
    if (uso.length === 1) { map.setView(uso[0], 16, { animate: !!animar }); return; }
    map.fitBounds(L.latLngBounds(uso), { padding: [28, 28], maxZoom: 16, animate: !!animar });
  }
  function desenharDestaque(ctx) {
    gDestaque.clearLayers();
    if (!ctx || !ctx.destaque || !locais.length) return;
    // Círculo que envolve os locais oficiais do bairro escolhido (com folga).
    const cor = corTema('--acento', '#0e9f6e');
    const pts = limitesRobustos(locais.map((l) => [l.lat, l.lng]));
    const cLa = pts.reduce((s, p) => s + p[0], 0) / pts.length, cLo = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const raio = Math.max(...pts.map((p) => distanciaM(cLa, cLo, p[0], p[1]))) + 280;
    if (raio > 9000) return; // bairro espalhado (zona rural, ilhas): o círculo não ajudaria
    gDestaque.addLayer(L.circle([cLa, cLo], { renderer: tela, radius: raio, color: cor, weight: 2, dashArray: '6 5', fillColor: cor, fillOpacity: 0.06, interactive: false }));
  }

  // ---------- API ----------
  function render(novosPontos, novosLocais, uf, ctx) {
    pontos = novosPontos || [];
    const ls = (novosLocais || []).filter((l) => isFinite(l.lat) && isFinite(l.lng) && l.lat !== null);
    // O mapa só se reposiciona quando o RECORTE muda (filtro), nunca na
    // atualização automática — o zoom e o arraste do operador são preservados.
    let sLa = 0, sLo = 0; for (const l of ls) { sLa += l.lat; sLo += l.lng; }
    const sig = `${(ctx && ctx.chave) || ''}|${ls.length}|${sLa.toFixed(3)}|${sLo.toFixed(3)}`;
    const mudou = sig !== assinatura;
    if (mudou) {
      assinatura = sig; locais = ls; locaisPorId = new Map(ls.map((l) => [l.id, l]));
      gUrnas.clearLayers(); urnasNaTela.clear();
      desenharPontos(); desenharDestaque(ctx); enquadrar(false);
    }
    if (est.overlays.equipe) desenharEquipe();
    atualizarDetalhe();
  }
  function setOverlay(k, ligado) {
    if (!(k in est.overlays)) return;
    est.overlays[k] = !!ligado;
    if (k === 'transito') aplicarTransito();
    else if (k === 'pa') aplicarPA();
    else if (k === 'equipe') { if (ligado) { map.addLayer(gEquipe); map.addLayer(gHalos); desenharEquipe(); } else { map.removeLayer(gEquipe); map.removeLayer(gHalos); } }
    else atualizarDetalhe();
  }
  // Círculos proporcionais (aba Análise): [{lat, lng, valor, cor, rotulo, id}]
  function setVotos(lista, aoClicarVoto) {
    gVotos.clearLayers();
    const itens = (lista || []).filter((v) => isFinite(v.lat) && isFinite(v.lng) && v.valor > 0);
    if (!itens.length) return;
    const max = Math.max(...itens.map((v) => v.valor));
    for (const v of itens.sort((a, b) => b.valor - a.valor)) {
      const c = L.circleMarker([v.lat, v.lng], { renderer: tela, radius: 4 + 18 * Math.sqrt(v.valor / max), color: '#fff', weight: 1, fillColor: v.cor || corTema('--acento', '#0e9f6e'), fillOpacity: 0.72 });
      c.bindTooltip(v.rotulo || '', { direction: 'top' });
      if (aoClicarVoto) c.on('click', () => aoClicarVoto(v));
      gVotos.addLayer(c);
    }
  }
  const api = {
    render,
    zoom: (f) => { if (f < 1) map.zoomIn(1); else map.zoomOut(1); },
    reset: () => enquadrar(true),
    setCamada: (k) => { if (CAMADAS[k]) { est.camada = k; aplicarBase(); if (transito) transito.bringToFront(); } },
    setOverlay,
    getEstado: () => ({ camada: est.camada, overlays: { ...est.overlays }, temTransito: !!chaveTransito, zoom: map.getZoom(), centro: map.getCenter() }),
    setTransito: (chave) => { chaveTransito = String(chave || ''); aplicarTransito(); },
    setVotos,
    irPara: (lat, lng, zoom) => map.setView([lat, lng], zoom || 16, { animate: true }),
    // Modo "clique no mapa" (master ajusta a posição de um local). Passe null para sair.
    aoClicar: (fn) => { aoClicarFn = fn || null; div.classList.toggle('mirando', !!fn); },
    // Vista 3D é só visual: com o mapa inclinado, arrastar/zoom ficam travados.
    travar: (sim) => { ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard'].forEach((h) => { if (map[h]) map[h][sim ? 'disable' : 'enable'](); }); },
    invalidar: () => map.invalidateSize({ animate: false }),
    destruir: () => { try { obs && obs.disconnect(); map.remove(); } catch (e) {} },
    _mapa: map,
  };
  map.on('click', (e) => { if (aoClicarFn) aoClicarFn(e.latlng.lat, e.latlng.lng); });
  // O quadro muda de tamanho (girar o celular, abrir o menu): o mapa acompanha.
  let obs = null;
  if (window.ResizeObserver) { obs = new ResizeObserver(() => map.invalidateSize({ animate: false })); obs.observe(div); }
  aplicarBase();
  return api;
}

window.MapaBrasil = { UFS, CAMADAS, montarMapa, listarMunicipios, distanciaM };
