'use strict';
/* CAMPANHA CONECTA — Apuração paralela.
   No fechamento da seção o fiscal lê, pelo celular, o QR code impresso no
   boletim de urna (BU). Os votos entram no painel da coordenação, local por
   local, em paralelo à divulgação oficial. NÃO substitui o resultado do TSE. */
(function () {
  const Comum = window.CCComum;
  const Q = { mun: '', turno: 1, cargo: null, partes: {}, total: 0, parar: null, timer: null, dados: null };
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
  const pct = (a, b) => (b ? (a / b * 100).toFixed(1).replace('.', ',') + '%' : '—');

  // ------------------------------------------------------------ tela
  async function tela(c) {
    const q = new URLSearchParams(); if (Q.mun) q.set('municipio', Q.mun); q.set('turno', Q.turno);
    const d = await api('/api/apuracao?' + q.toString()); Q.dados = d;
    const muns = podeVer('coordenador') ? await api('/api/municipios').catch(() => []) : [];
    const p = d.painel;
    let painel = '';
    if (p) {
      if (!p.cargos.some((x) => x.cd === Q.cargo)) Q.cargo = p.cargos.length ? (p.cargos.find((x) => x.cd === 7) || p.cargos[0]).cd : null;
      const cg = p.cargos.find((x) => x.cd === Q.cargo);
      const totalVotos = cg ? cg.votaveis.reduce((s, v) => s + v.votos, 0) + Object.values(cg.legenda || {}).reduce((s, v) => s + v, 0) : 0;
      const max = cg && cg.votaveis.length ? cg.votaveis[0].votos : 1;
      painel = `
        <div class="seletores seletores-4" style="margin-top:1rem">
          <div class="campo"><label>Município</label><select data-mudar="ap-mun"><option value="">Todo o Pará</option>${muns.map((m) => `<option ${m.nome === Q.mun ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
          <div class="campo"><label>Turno</label><select data-mudar="ap-turno"><option value="1" ${Q.turno === 1 ? 'selected' : ''}>1º turno</option><option value="2" ${Q.turno === 2 ? 'selected' : ''}>2º turno</option></select></div>
        </div>
        <div class="grade g4">
          <div class="cartao kpi destaque"><span class="n">${fmt(p.secoes_lidas)}</span><span class="r">Seções apuradas de ${fmt(p.secoes_total)} (${pct(p.secoes_lidas, p.secoes_total)})</span></div>
          <div class="cartao kpi"><span class="n">${fmt(p.locais_com_leitura)}</span><span class="r">Locais com leitura, de ${fmt(p.locais_total)}</span></div>
          <div class="cartao kpi ${p.locais_sem_fiscal ? 'alerta' : ''}"><span class="n">${fmt(p.locais_sem_fiscal)}</span><span class="r">Locais sem fiscal escalado</span></div>
          <div class="cartao kpi"><span class="n">${fmt(totalVotos)}</span><span class="r">Votos válidos lidos${cg ? ' · ' + esc(cg.nome) : ''}</span></div>
        </div>
        <div class="progresso" style="margin:.8rem 0"><span style="width:${p.secoes_total ? Math.min(100, p.secoes_lidas / p.secoes_total * 100) : 0}%"></span></div>
        ${p.cargos.length ? `<div class="sub-abas">${p.cargos.map((x) => `<button class="${x.cd === Q.cargo ? 'sel' : ''}" data-acao="ap-cargo" data-c="${x.cd}">${esc(x.nome)}</button>`).join('')}</div>
          <div class="an-grade">
            <div class="cartao"><div class="tit">${esc(cg.nome)} — parcial de ${fmt(cg.secoes)} seção(ões)</div>
              ${cg.votaveis.slice(0, 40).map((v, i) => `<div class="barra-linha" style="grid-template-columns:minmax(120px,42%) 1fr auto">
                <span class="rot"><b>${i + 1}º</b> ${v.nome ? esc(v.nome) + ' ' : ''}<span class="mut">${v.nr}</span>
                  <button class="btn btn-fantasma btn-sm" style="padding:.05rem .35rem" data-acao="ap-apelido" data-nr="${v.nr}" data-nome="${esc(v.nome)}" title="Dar nome a este número">✎</button></span>
                <span class="trilho"><span class="barra" style="width:${Math.max(1.5, v.votos / max * 100)}%"></span></span>
                <span class="val">${fmt(v.votos)} <span class="mut">· ${pct(v.votos, totalVotos)}</span></span></div>`).join('') || '<p class="mut">Sem votos lidos.</p>'}
              <p class="mut" style="font-size:.76rem;margin:.6rem 0 0">Brancos: ${fmt(cg.brancos)} · Nulos: ${fmt(cg.nulos)}${Object.keys(cg.legenda || {}).length ? ' · Legenda: ' + Object.entries(cg.legenda).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([pt, v]) => pt + '=' + fmt(v)).join(', ') : ''}</p></div>
            <div><div class="tit" style="margin-bottom:.5rem">Andamento por local${Q.mun ? '' : ' (com leitura)'}</div>
              <div class="tab-rolagem" style="max-height:52vh"><table class="tab"><thead><tr><th>Local de votação</th><th class="num">Seções</th><th style="min-width:90px">Lidas</th><th>Fiscal</th></tr></thead><tbody>
              ${p.locais.slice(0, 300).map((l) => `<tr><td><b>${esc(l.nome)}</b><div class="mut sub">${esc([l.bairro, l.municipio].filter(Boolean).join(' · '))}</div></td><td class="num">${l.lidas}/${l.total}</td>
                <td><div class="progresso"><span style="width:${l.total ? Math.min(100, l.lidas / l.total * 100) : 0}%"></span></div></td><td>${l.com_fiscal ? '✅' : '<span class="etiqueta alerta">sem fiscal</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">Nenhuma leitura ainda.</td></tr>'}
              </tbody></table></div></div>
          </div>` : `<div class="vazio"><div class="ic">📷</div><p>Nenhum boletim lido ainda neste recorte.<br>Antes da eleição, use a <b>Escala</b> do Mapa Central para definir o fiscal de cada local.</p></div>`}
        ${p.ultimas.length ? `<div class="cabecalho-pg" style="margin-top:1.4rem"><h3 style="font-size:1.05rem">Últimas leituras</h3></div>
          <div class="lista">${p.ultimas.slice(0, 15).map((a) => linhaLeitura(a, podeVer('mediador'))).join('')}</div>` : ''}`;
    }
    c.innerHTML = `
      <div class="cabecalho-pg"><div><h3>Apuração paralela</h3><p>Leitura do QR code do boletim de urna, seção por seção</p></div>
        ${p ? '<button class="btn btn-fantasma btn-sm" data-acao="ap-atualizar">↻ Atualizar</button>' : ''}</div>
      <div class="cartao" style="display:flex;gap:.6rem;flex-wrap:wrap;align-items:center">
        <button class="btn btn-primario" data-acao="ap-ler">📷 Ler boletim de urna</button>
        <button class="btn btn-fantasma" data-acao="ap-manual">⌨ Digitar votos</button>
        <span class="mut" style="font-size:.8rem;flex:1 1 220px">Aponte a câmera para o QR code do boletim afixado na seção. Se houver mais de um QR, leia todos em sequência.</span>
      </div>
      ${painel}
      <div class="cabecalho-pg" style="margin-top:1.4rem"><h3 style="font-size:1.05rem">Minhas leituras (${d.minhas.length})</h3></div>
      ${d.minhas.length ? `<div class="lista">${d.minhas.slice(0, 30).map((a) => linhaLeitura(a, false)).join('')}</div>` : '<p class="mut">Você ainda não leu nenhum boletim.</p>'}
      <p class="nota-fonte">A apuração paralela é um acompanhamento interno da campanha e não substitui o resultado oficial divulgado pela Justiça Eleitoral.</p>`;
    clearInterval(Q.timer);
    if (p) Q.timer = setInterval(() => { if (S.aba === 'apuracao' && !el('overlay').classList.contains('ativo')) renderConteudo(); else if (S.aba !== 'apuracao') clearInterval(Q.timer); }, 30000);
  }
  function linhaLeitura(a, podeApagar) {
    return `<div class="item"><div class="corpo"><div class="tit">Zona ${a.zona} · Seção ${a.secao} <span class="etiqueta ${a.origem === 'qr' ? 'ok' : 'info'}">${a.origem === 'qr' ? 'QR code' : 'digitado'}</span></div>
      <div class="meta"><span>${esc(a.local_nome || 'local não identificado')}</span>${a.municipio ? `<span>${esc(a.municipio)}</span>` : ''}<span>${a.cargos.map((c) => esc(Comum.CARGOS[c] || c)).join(', ')}</span>
      <span>${esc(primeiroNome(a.lido_por))} · ${quando(a.lido_em)}</span></div></div>
      ${podeApagar ? `<button class="btn btn-fantasma btn-sm" data-acao="ap-apagar" data-id="${a.id}">🗑</button>` : ''}</div>`;
  }

  // ------------------------------------------------------------ leitor de QR
  let jsqrCarregando = null;
  function carregarJsQR() {
    if (window.jsQR) return Promise.resolve();
    if (!jsqrCarregando) jsqrCarregando = new Promise((ok, erro) => {
      const s = document.createElement('script'); s.src = (window.CC_BASE != null ? window.CC_BASE : '/') + 'vendor/jsqr/jsQR.js'; s.onload = ok; s.onerror = erro; document.head.appendChild(s);
    });
    return jsqrCarregando;
  }
  function pararCamera() { if (Q.parar) { try { Q.parar(); } catch (e) {} Q.parar = null; } }
  function situacao(txt, tipo) { const s = el('bu-status'); if (s) { s.textContent = txt; s.className = 'aviso-caixa' + (tipo === 'erro' ? ' erro' : ''); } }
  function pintarPartes() {
    const alvo = el('bu-partes'); if (!alvo) return;
    alvo.innerHTML = Q.total ? Array.from({ length: Q.total }, (_, i) => `<span class="etiqueta ${Q.partes[i + 1] ? 'ok' : ''}">QR ${i + 1}${Q.partes[i + 1] ? ' ✓' : ''}</span>`).join(' ') : '';
  }
  async function receber(texto) {
    const m = /^QRBU:(\d+):(\d+)\b/.exec(String(texto || '').trim());
    if (!m) return situacao('Este QR code não é de boletim de urna.', 'erro');
    const i = Number(m[1]), t = Number(m[2]);
    if (Q.total && t !== Q.total) { Q.partes = {}; }
    Q.total = t;
    if (Q.partes[i]) return;
    Q.partes[i] = String(texto).trim(); pintarPartes();
    const faltam = t - Object.keys(Q.partes).length;
    if (faltam > 0) { if (navigator.vibrate) navigator.vibrate(60); return situacao(`QR ${i} de ${t} lido. Aponte para ${faltam === 1 ? 'o QR que falta' : 'os ' + faltam + ' que faltam'}.`); }
    if (Q.enviando) return; Q.enviando = true;
    situacao('Boletim completo. Enviando…');
    try {
      const r = await api('/api/apuracao/bu', { method: 'POST', body: { partes: Object.values(Q.partes) } });
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
      pararCamera(); fecharFolha();
      toast(r.substituiu ? `Seção ${r.leitura.secao} lida de novo (substituiu a anterior).` : `✅ Zona ${r.leitura.zona} · Seção ${r.leitura.secao} registrada.`);
      renderConteudo();
    } catch (e) {
      situacao(e.dados && e.dados.erro === 'bu_sem_identificacao' ? 'Não consegui identificar zona e seção neste boletim.' : 'Não foi possível enviar. Verifique a internet e leia de novo.', 'erro');
      Q.partes = {}; Q.total = 0; pintarPartes();
    } finally { Q.enviando = false; }
  }
  async function decodificarImagem(origem, largura, altura) {
    const cv = document.createElement('canvas');
    const esc0 = Math.min(1, 1400 / Math.max(largura, altura));
    cv.width = Math.round(largura * esc0); cv.height = Math.round(altura * esc0);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(origem, 0, 0, cv.width, cv.height);
    if ('BarcodeDetector' in window) {
      try { const det = new window.BarcodeDetector({ formats: ['qr_code'] }); const r = await det.detect(cv); if (r.length) return r.map((x) => x.rawValue); } catch (e) {}
    }
    await carregarJsQR();
    const img = ctx.getImageData(0, 0, cv.width, cv.height);
    const r = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
    return r && r.data ? [r.data] : [];
  }
  async function abrirLeitor() {
    Q.partes = {}; Q.total = 0; Q.enviando = false;
    abrirFolha(`<div class="folha-topo"><h4>📷 Ler boletim de urna</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="leitor-qr"><video id="bu-video" playsinline muted></video><div class="mira-qr"></div></div>
      <div id="bu-partes" style="margin:.5rem 0"></div>
      <div id="bu-status" class="aviso-caixa">Abrindo a câmera…</div>
      <label class="btn btn-fantasma btn-bloco" style="margin-top:.6rem;cursor:pointer">🖼 Ler de uma foto do boletim<input type="file" id="bu-foto" accept="image/*" multiple hidden></label>
      <details style="margin-top:.6rem"><summary class="mut" style="cursor:pointer">Colar o texto do QR code</summary>
        <div class="campo"><textarea id="bu-texto" placeholder="QRBU:1:1 VRQR:… (um QR por linha)" style="min-height:90px"></textarea></div>
        <button class="btn btn-fantasma btn-bloco" data-acao="ap-colar">Usar este texto</button></details>`);
    el('bu-foto').addEventListener('change', async (e) => {
      for (const f of e.target.files) {
        try { const bmp = await createImageBitmap(f); const txts = await decodificarImagem(bmp, bmp.width, bmp.height);
          if (!txts.length) situacao('Não achei um QR code nesta foto. Aproxime e tire outra, bem nítida.', 'erro');
          for (const t of txts) await receber(t);
        } catch (err) { situacao('Não foi possível ler a foto.', 'erro'); }
      }
      e.target.value = '';
    });
    const video = el('bu-video');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return situacao('Este navegador não libera a câmera. Use “Ler de uma foto”.', 'erro');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { return situacao('Permita o acesso à câmera — ou use “Ler de uma foto do boletim”.', 'erro'); }
    if (!el('bu-video')) { stream.getTracks().forEach((t) => t.stop()); return; }
    video.srcObject = stream; try { await video.play(); } catch (e) {}
    situacao('Aponte para o QR code do boletim de urna.');
    let vivo = true, ocupado = false;
    const laco = setInterval(async () => {
      if (!vivo || ocupado || !el('bu-video') || video.readyState < 2 || !video.videoWidth) return;
      ocupado = true;
      try { const txts = await decodificarImagem(video, video.videoWidth, video.videoHeight); for (const t of txts) await receber(t); } catch (e) {}
      ocupado = false;
    }, 320);
    Q.parar = () => { vivo = false; clearInterval(laco); stream.getTracks().forEach((t) => t.stop()); };
  }
  async function usarTextoColado() {
    const linhas = (el('bu-texto') ? el('bu-texto').value : '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) return toast('Cole o texto do QR code.');
    for (const l of linhas) await receber(l);
  }

  // ------------------------------------------------------------ digitação manual
  function folhaManual() {
    abrirFolha(`<div class="folha-topo"><h4>⌨ Digitar votos da seção</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <p class="mut">Use quando o QR code não puder ser lido. Uma seção e um cargo por vez.</p>
      <div class="campo" style="position:relative"><label>Local de votação *</label><input id="mn-busca" autocomplete="off" placeholder="Digite o nome da escola…"><input type="hidden" id="mn-local">
        <div id="mn-sug" class="sugestoes oculto"></div></div>
      <div class="linha-form"><div class="campo"><label>Seção *</label><input id="mn-secao" inputmode="numeric"></div>
        <div class="campo"><label>Cargo *</label><select id="mn-cargo">${Object.entries(Comum.CARGOS).map(([k, n]) => `<option value="${k}" ${k === '7' ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div></div>
      <div class="campo"><label>Votos (um por linha: número = votos) *</label><textarea id="mn-votos" style="min-height:130px" placeholder="15123 = 42&#10;13456 = 17"></textarea></div>
      <div class="linha-form"><div class="campo"><label>Brancos</label><input id="mn-brancos" inputmode="numeric"></div><div class="campo"><label>Nulos</label><input id="mn-nulos" inputmode="numeric"></div></div>
      <button class="btn btn-primario btn-bloco" data-acao="ap-manual-salvar">Registrar</button>`);
    const busca = el('mn-busca'), sug = el('mn-sug');
    busca.addEventListener('input', () => { el('mn-local').value = ''; clearTimeout(Q._t); Q._t = setTimeout(async () => {
      const q = busca.value.trim(); if (q.length < 3) { sug.classList.add('oculto'); return; }
      const r = await api('/api/locais-busca?' + new URLSearchParams({ q }).toString()).catch(() => []);
      sug.innerHTML = r.map((l) => `<button data-acao="ap-escolher-local" data-id="${esc(l.id)}" data-nome="${esc(l.nome)}"><b>${esc(l.nome)}</b> <span class="mut">${esc([l.bairro, l.municipio, 'Z' + l.zona, 'seções ' + l.secao].filter(Boolean).join(' · '))}</span></button>`).join('') || '<div class="mut" style="padding:.6rem">Nenhum local.</div>';
      sug.classList.remove('oculto'); }, 250); });
  }
  async function salvarManual() {
    const votos = {};
    for (const l of (el('mn-votos').value || '').split('\n')) { const m = /^\s*(\d{2,5})\s*[=:;,\s]\s*(\d{1,5})\s*$/.exec(l); if (m) votos[m[1]] = Number(m[2]); }
    const body = { local_id: el('mn-local').value, secao: Number(el('mn-secao').value), cargo: Number(el('mn-cargo').value), votos,
      brancos: Number(el('mn-brancos').value) || 0, nulos: Number(el('mn-nulos').value) || 0, turno: Q.turno };
    if (!body.local_id) return toast('Escolha o local de votação na lista.');
    if (!body.secao || !Object.keys(votos).length) return toast('Informe a seção e pelo menos uma linha “número = votos”.');
    try { const r = await api('/api/apuracao/manual', { method: 'POST', body }); fecharFolha(); toast(r.substituiu ? 'Seção atualizada.' : 'Seção registrada.'); renderConteudo(); }
    catch (e) { toast('Não foi possível registrar. Confira os campos.'); }
  }

  // ------------------------------------------------------------ registro no app
  EXT.abas.push({ id: 'apuracao', ic: '🧾', nome: 'Apuração', min: 'colaborador', ordem: 80 });
  EXT.telas.apuracao = tela;
  (EXT.aoFecharFolha = EXT.aoFecharFolha || []).push(pararCamera);
  Object.assign(EXT.mudancas, { 'ap-mun': (a) => { Q.mun = a.value; renderConteudo(); }, 'ap-turno': (a) => { Q.turno = Number(a.value) === 2 ? 2 : 1; renderConteudo(); } });
  Object.assign(EXT.acoes, {
    'ap-ler': abrirLeitor, 'ap-colar': usarTextoColado, 'ap-manual': folhaManual, 'ap-manual-salvar': salvarManual, 'ap-atualizar': () => renderConteudo(),
    'ap-cargo': (a) => { Q.cargo = Number(a.dataset.c); renderConteudo(); },
    'ap-escolher-local': (a) => { el('mn-local').value = a.dataset.id; el('mn-busca').value = a.dataset.nome; el('mn-sug').classList.add('oculto'); },
    'ap-apelido': async (a) => {
      const nome = prompt(`Nome para o número ${a.dataset.nr} (deixe vazio para remover):`, a.dataset.nome || ''); if (nome === null) return;
      try { await api('/api/apuracao/apelidos', { method: 'PUT', body: { cargo: Q.cargo, nr: a.dataset.nr, nome } }); renderConteudo(); } catch (e) { toast('Não foi possível salvar o nome.'); }
    },
    'ap-apagar': async (a) => { if (!confirm('Excluir esta leitura?')) return; try { await api('/api/apuracao/' + a.dataset.id, { method: 'DELETE' }); renderConteudo(); } catch (e) { toast('Não foi possível excluir.'); } },
  });
  window.CCApuracao = { receber, decodificarImagem };
})();
