'use strict';
/* CAMPANHA CONECTA — Plataforma de campanha e mandato:
   Contatos (classificação, liderança, local de votação, aniversário, LGPD,
   importação/exportação CSV, página externa de cadastro), Lideranças e metas,
   Planejamento de votos por território (planejado x executado),
   Atendimentos (demandas com responsável, prazo e status) e Agenda
   (reuniões, visitas, eventos e enquetes da equipe). */
(function () {
  const Comum = window.CCComum;
  const P = { sub: 'contatos', q: '', classe: '', pessoas: [], atFiltro: 'abertos', agSub: 'proximas', equipe: null, municipios: null };
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
  const rotulo = (lista, k) => (lista.find((x) => x[0] === k) || [k, k])[1];
  const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Belem' });
  const dataBR = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
  const val = (id) => { const e = el(id); return e ? e.value.trim() : ''; };
  const opcoes = (lista, sel) => lista.map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
  async function equipe() { if (!P.equipe) P.equipe = await api('/api/equipe-nomes').catch(() => []); return P.equipe; }
  async function municipios() { if (!P.municipios) P.municipios = await api('/api/municipios').catch(() => []); return P.municipios; }
  const apoiador = (p) => ['apoiador', 'lideranca', 'voluntario'].includes(p.classificacao);

  // ============================================================ CONTATOS
  async function telaContatos(c) {
    P.pessoas = await api('/api/pessoas');
    const lids = P.pessoas.filter((p) => p.classificacao === 'lideranca');
    const coord = podeVer('coordenador');
    const abas = [['contatos', `Contatos (${fmt(P.pessoas.length)})`], ['liderancas', `Lideranças (${lids.length})`], ['aniversarios', 'Aniversariantes']];
    if (coord) abas.push(['links', 'Página de cadastro']);
    c.innerHTML = `
      <div class="cabecalho-pg"><div><h3>Contatos</h3><p>Apoiadores, lideranças e base de relacionamento</p></div>
        ${coord ? `<div style="display:flex;gap:.4rem;flex-wrap:wrap"><button class="btn btn-fantasma btn-sm" data-acao="pl-importar">⬆ Importar planilha</button>
          <button class="btn btn-fantasma btn-sm" data-acao="pl-exportar">⬇ Exportar</button></div>` : ''}</div>
      <div class="sub-abas">${abas.map(([k, n]) => `<button class="${P.sub === k ? 'sel' : ''}" data-acao="pl-sub" data-s="${k}">${n}</button>`).join('')}</div>
      <div id="pl-corpo"></div>
      <button class="fab" data-acao="${P.sub === 'links' ? 'pl-novo-link' : 'pl-nova-pessoa'}">+</button>`;
    if (P.sub === 'liderancas') return corpoLiderancas();
    if (P.sub === 'aniversarios') return corpoAniversarios();
    if (P.sub === 'links' && coord) return corpoLinks();
    P.sub = 'contatos'; corpoContatos();
  }
  function corpoContatos() {
    const alvo = el('pl-corpo'); if (!alvo) return;
    alvo.innerHTML = `<div class="an-barra"><input id="pl-busca" placeholder="🔎 Nome, telefone, bairro ou município" value="${esc(P.q)}">
      <select data-mudar="pl-classe"><option value="">Todas as classificações</option>${opcoes(Comum.CLASSIFICACOES, P.classe)}</select></div><div id="pl-lista"></div>`;
    el('pl-busca').addEventListener('input', (e) => { P.q = e.target.value; clearTimeout(P._t); P._t = setTimeout(listaContatos, 200); });
    listaContatos();
  }
  function listaContatos() {
    const alvo = el('pl-lista'); if (!alvo) return;
    const q = Comum.chaveTexto(P.q), qd = P.q.replace(/\D/g, '');
    let ls = P.pessoas;
    if (P.classe) ls = ls.filter((p) => p.classificacao === P.classe);
    if (q) ls = ls.filter((p) => Comum.chaveTexto(p.nome + ' ' + (p.bairro || '') + ' ' + (p.municipio || '') + ' ' + (p.tags || []).join(' ')).includes(q) || (qd.length >= 3 && (p.telefone || '').replace(/\D/g, '').includes(qd)));
    const LIM = 200;
    alvo.innerHTML = ls.length ? `<div class="lista">${ls.slice(0, LIM).map((p) => `<div class="item">
      <div class="corpo"><div class="tit">${esc(p.nome)} <span class="etiqueta ${p.classificacao === 'lideranca' ? 'info' : apoiador(p) ? 'ok' : ''}">${esc(rotulo(Comum.CLASSIFICACOES, p.classificacao))}</span></div>
        <div class="meta">${p.telefone ? `<span>📞 ${esc(p.telefone)}</span>` : ''}${p.bairro || p.municipio ? `<span>🏘️ ${esc([p.bairro, p.municipio].filter(Boolean).join(' · '))}</span>` : ''}
        ${p.local_voto_nome ? `<span>🗳️ ${esc(p.local_voto_nome)}</span>` : ''}${p.lideranca_nome ? `<span>⭐ ${esc(p.lideranca_nome)}</span>` : ''}
        ${(p.tags || []).map((t) => `<span class="pilula">${esc(t)}</span>`).join('')}<span>por ${esc(primeiroNome(p.cadastrado_nome))}</span></div></div>
      <div style="display:flex;gap:.3rem"><button class="btn btn-fantasma btn-sm" data-acao="pl-editar-pessoa" data-id="${p.id}">✎</button>
      ${podeVer('coordenador') ? `<button class="btn btn-fantasma btn-sm" data-acao="apagar-pessoa" data-id="${p.id}">🗑</button>` : ''}</div></div>`).join('')}</div>
      ${ls.length > LIM ? `<p class="mut" style="font-size:.78rem">Mostrando ${LIM} de ${fmt(ls.length)}. Refine a busca.</p>` : ''}`
      : `<div class="vazio"><div class="ic">👥</div><p>${P.pessoas.length ? 'Nenhum contato neste filtro.' : 'Ninguém cadastrado ainda.'}</p></div>`;
  }
  function corpoLiderancas() {
    const alvo = el('pl-corpo'); if (!alvo) return;
    const lids = P.pessoas.filter((p) => p.classificacao === 'lideranca').map((l) => {
      const meus = P.pessoas.filter((p) => p.lideranca_id === l.id);
      return { l, contatos: meus.length, apoiadores: meus.filter(apoiador).length };
    }).sort((a, b) => b.contatos - a.contatos);
    const meta = lids.reduce((s, x) => s + (x.l.meta_votos || 0), 0), tot = lids.reduce((s, x) => s + x.contatos, 0);
    alvo.innerHTML = lids.length ? `
      <div class="grade g4"><div class="cartao kpi destaque"><span class="n">${lids.length}</span><span class="r">Lideranças</span></div>
        <div class="cartao kpi"><span class="n">${fmt(tot)}</span><span class="r">Contatos vinculados</span></div>
        <div class="cartao kpi"><span class="n">${fmt(meta)}</span><span class="r">Meta de votos somada</span></div>
        <div class="cartao kpi"><span class="n">${meta ? Math.round(tot / meta * 100) + '%' : '—'}</span><span class="r">Contatos ÷ meta</span></div></div>
      <div class="tab-rolagem" style="margin-top:1rem"><table class="tab"><thead><tr><th>Liderança</th><th>Território</th><th class="num">Contatos</th><th class="num">Meta de votos</th><th style="min-width:130px">Andamento</th><th></th></tr></thead><tbody>
      ${lids.map((x) => { const pr = x.l.meta_votos ? Math.min(100, Math.round(x.contatos / x.l.meta_votos * 100)) : 0;
        return `<tr><td><b>${esc(x.l.nome)}</b><div class="mut sub">${esc(x.l.telefone || '')}</div></td><td>${esc([x.l.bairro, x.l.municipio].filter(Boolean).join(' · ') || '—')}</td>
          <td class="num">${fmt(x.contatos)}</td><td class="num">${x.l.meta_votos ? fmt(x.l.meta_votos) : '—'}</td>
          <td>${x.l.meta_votos ? `<div class="progresso"><span style="width:${pr}%"></span></div><span class="mut sub">${pr}%</span>` : '<span class="mut">sem meta</span>'}</td>
          <td><button class="btn btn-fantasma btn-sm" data-acao="pl-editar-pessoa" data-id="${x.l.id}">✎</button></td></tr>`; }).join('')}</tbody></table></div>
      <p class="nota-fonte">Para vincular um contato a uma liderança, edite o contato e escolha a liderança responsável.</p>`
      : `<div class="vazio"><div class="ic">⭐</div><p>Nenhuma liderança ainda.<br>Cadastre um contato com a classificação <b>Liderança</b> e defina a meta de votos dele.</p></div>`;
  }
  function corpoAniversarios() {
    const alvo = el('pl-corpo'); if (!alvo) return;
    const hoje = hojeISO(), ano = Number(hoje.slice(0, 4));
    const base = new Date(hoje + 'T12:00:00');
    const ls = P.pessoas.filter((p) => p.nascimento).map((p) => {
      let prox = new Date(`${ano}-${p.nascimento.slice(5)}T12:00:00`);
      if (isNaN(prox)) return null;
      if (prox < base) prox = new Date(`${ano + 1}-${p.nascimento.slice(5)}T12:00:00`);
      return { p, dias: Math.round((prox - base) / 86400000), idade: prox.getFullYear() - Number(p.nascimento.slice(0, 4)) };
    }).filter((x) => x && x.dias <= 30).sort((a, b) => a.dias - b.dias);
    alvo.innerHTML = ls.length ? `<div class="lista">${ls.map((x) => { const tel = (x.p.telefone || '').replace(/\D/g, '');
      return `<div class="item"><div class="corpo"><div class="tit">🎂 ${esc(x.p.nome)} <span class="etiqueta ${x.dias === 0 ? 'ok' : ''}">${x.dias === 0 ? 'hoje' : x.dias === 1 ? 'amanhã' : 'em ' + x.dias + ' dias'}</span></div>
        <div class="meta"><span>${dataBR(x.p.nascimento).slice(0, 5)} · faz ${x.idade} anos</span>${x.p.telefone ? `<span>📞 ${esc(x.p.telefone)}</span>` : ''}${x.p.lideranca_nome ? `<span>⭐ ${esc(x.p.lideranca_nome)}</span>` : ''}</div></div>
        ${tel.length >= 10 ? `<a class="btn btn-fantasma btn-sm" target="_blank" rel="noopener" href="https://wa.me/55${tel.replace(/^55/, '')}">WhatsApp</a>` : ''}</div>`; }).join('')}</div>
      <p class="nota-fonte">Aniversariantes dos próximos 30 dias. O botão abre uma conversa individual — o app não faz disparo em massa.</p>`
      : `<div class="vazio"><div class="ic">🎂</div><p>Nenhum aniversário nos próximos 30 dias.<br>Preencha a data de nascimento no cadastro do contato.</p></div>`;
  }

  // ---- formulário de contato (novo / edição) ----
  async function folhaPessoa(id) {
    const p = id ? P.pessoas.find((x) => x.id === id) : null;
    if (id && !p) return;
    const muns = await municipios();
    const lids = P.pessoas.filter((x) => x.classificacao === 'lideranca' && (!p || x.id !== p.id));
    const v = (k) => esc(p ? p[k] || '' : '');
    abrirFolha(`
      <div class="folha-topo"><h4>${p ? 'Editar contato' : 'Cadastrar contato'}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="campo"><label>Nome *</label><input id="np-nome" value="${v('nome')}"></div>
      <div class="linha-form"><div class="campo"><label>Telefone / WhatsApp</label><input id="np-tel" inputmode="tel" value="${v('telefone')}"></div>
        <div class="campo"><label>Classificação</label><select id="np-classe">${opcoes(Comum.CLASSIFICACOES, p ? p.classificacao : 'apoiador')}</select></div></div>
      <div class="linha-form"><div class="campo"><label>Município</label><select id="np-mun"><option value="">—</option>${muns.map((m) => `<option ${p && p.municipio === m.nome ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label>Bairro</label><input id="np-bairro" value="${v('bairro')}"></div></div>
      <div class="campo" style="position:relative"><label>Local de votação (oficial do TSE)</label>
        <input id="np-local-busca" autocomplete="off" placeholder="Digite o nome da escola…" value="${v('local_voto_nome')}"><input type="hidden" id="np-local" value="${v('local_voto_id')}">
        <div id="np-local-sug" class="sugestoes oculto"></div></div>
      <div class="linha-form"><div class="campo"><label>Liderança responsável</label><select id="np-lid"><option value="">—</option>${lids.map((l) => `<option value="${l.id}" ${p && p.lideranca_id === l.id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label>Data de nascimento</label><input id="np-nasc" type="date" value="${v('nascimento')}"></div></div>
      <div class="linha-form"><div class="campo"><label>E-mail</label><input id="np-email" type="email" value="${v('email')}"></div>
        <div class="campo"><label>Meta de votos (se for liderança)</label><input id="np-meta" inputmode="numeric" value="${p && p.meta_votos ? p.meta_votos : ''}"></div></div>
      <div class="campo"><label>Como conheceu / origem</label><input id="np-origem" value="${v('origem')}"></div>
      <div class="campo"><label>Tags (separadas por vírgula)</label><input id="np-tags" placeholder="líder comunitário, motorista" value="${esc(p ? (p.tags || []).join(', ') : '')}"></div>
      <div class="campo"><label>Observações</label><textarea id="np-obs">${v('observacoes')}</textarea></div>
      ${p ? (p.consentimento ? `<p class="mut" style="font-size:.78rem">🔏 Consentimento registrado em ${dataBR(p.consentimento.em)} (${esc(p.consentimento.via || '')}).</p>` : '')
        : `<label class="consent"><input type="checkbox" id="np-consent"><span>A pessoa <b>autorizou</b> o uso destes dados para contato e comunicação da campanha (LGPD). Ela pode pedir a exclusão a qualquer momento.</span></label>`}
      <button class="btn btn-primario btn-bloco" data-acao="pl-salvar-pessoa" data-id="${p ? p.id : ''}">${p ? 'Salvar alterações' : 'Salvar cadastro'}</button>`);
    const busca = el('np-local-busca'), sug = el('np-local-sug');
    busca.addEventListener('input', () => {
      el('np-local').value = '';
      clearTimeout(P._lb);
      P._lb = setTimeout(async () => {
        const q = busca.value.trim(); if (q.length < 3) { sug.classList.add('oculto'); return; }
        const pr = new URLSearchParams({ q }); const mun = val('np-mun'); if (mun) pr.set('municipio', mun);
        const r = await api('/api/locais-busca?' + pr.toString()).catch(() => []);
        sug.innerHTML = r.length ? r.map((l) => `<button data-acao="pl-escolher-local" data-id="${esc(l.id)}" data-nome="${esc(l.nome)}" data-bairro="${esc(l.bairro || '')}" data-mun="${esc(l.municipio || '')}">
          <b>${esc(l.nome)}</b> <span class="mut">${esc([l.bairro, l.municipio, 'Z' + l.zona].filter(Boolean).join(' · '))}</span></button>`).join('') : '<div class="mut" style="padding:.6rem">Nenhum local encontrado.</div>';
        sug.classList.remove('oculto');
      }, 250);
    });
  }
  async function salvarPessoa(id) {
    const nome = val('np-nome'); if (!nome) return toast('Informe o nome.');
    const body = { nome, telefone: val('np-tel'), bairro: val('np-bairro'), origem: val('np-origem'), tags: val('np-tags').split(',').map((t) => t.trim()).filter(Boolean),
      classificacao: val('np-classe'), municipio: val('np-mun'), local_voto_id: val('np-local'), lideranca_id: val('np-lid'), nascimento: val('np-nasc'), email: val('np-email'),
      meta_votos: Number(val('np-meta').replace(/\D/g, '')) || 0, observacoes: val('np-obs') };
    if (!id) {
      if (!el('np-consent').checked) return toast('Marque o consentimento da pessoa (LGPD).');
      body.consentimento = true;
    }
    try {
      await api(id ? '/api/pessoas/' + id : '/api/pessoas', { method: id ? 'PUT' : 'POST', body });
      fecharFolha(); toast(id ? 'Contato atualizado.' : 'Contato cadastrado.'); renderConteudo();
    } catch (e) {
      const m = { telefone_duplicado: 'Já existe cadastro com esse telefone.', consentimento: 'Marque o consentimento (LGPD).' };
      toast(m[e.dados && e.dados.erro] || 'Não foi possível salvar.');
    }
  }

  // ---- importar / exportar CSV ----
  function lerCsv(texto) {
    texto = texto.replace(/^\ufeff/, '');
    const primeira = texto.split(/\r?\n/)[0] || '';
    const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ',';
    const linhas = []; let campo = '', linha = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (aspas) { if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += ch; }
      else if (ch === '"') aspas = true;
      else if (ch === sep) { linha.push(campo); campo = ''; }
      else if (ch === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
      else if (ch !== '\r') campo += ch;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas.filter((l) => l.some((c) => c.trim()));
  }
  const COLUNAS = { nome: ['nome', 'nome completo', 'contato'], telefone: ['telefone', 'celular', 'whatsapp', 'fone', 'tel'], bairro: ['bairro'], municipio: ['municipio', 'cidade'],
    nascimento: ['nascimento', 'data de nascimento', 'aniversario', 'data nascimento'], email: ['email', 'e-mail'], classificacao: ['classificacao', 'tipo', 'perfil'],
    tags: ['tags', 'etiquetas'], observacoes: ['observacoes', 'observacao', 'obs'], origem: ['origem'] };
  function normalizarData(s) {
    s = String(s || '').trim(); let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  }
  function folhaImportar() {
    abrirFolha(`<div class="folha-topo"><h4>⬆ Importar contatos (planilha CSV)</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <p class="mut">No Excel ou Google Planilhas, salve como <b>CSV</b>. A primeira linha deve ter os títulos das colunas. Colunas reconhecidas:
        <b>nome</b> (obrigatória), telefone, bairro, município, nascimento, e-mail, classificação, tags, observações. Telefones já cadastrados são ignorados.</p>
      <div class="campo"><label>Arquivo CSV</label><input type="file" id="imp-arq" accept=".csv,text/csv,text/plain"></div>
      <div id="imp-previa" class="mut"></div>
      <label class="consent"><input type="checkbox" id="imp-consent"><span>Declaro que estas pessoas <b>autorizaram</b> o uso dos seus dados para contato e comunicação da campanha (LGPD). A declaração fica registrada na auditoria.</span></label>
      <button class="btn btn-primario btn-bloco" data-acao="pl-importar-enviar">Importar</button>`);
    el('imp-arq').addEventListener('change', async (e) => {
      const f = e.target.files[0]; P._imp = null; if (!f) return;
      if (f.size > 4 * 1024 * 1024) { el('imp-previa').textContent = 'Arquivo muito grande (máx. 4 MB). Divida a planilha.'; return; }
      const linhas = lerCsv(await f.text());
      if (linhas.length < 2) { el('imp-previa').textContent = 'Planilha vazia ou sem linha de títulos.'; return; }
      const cab = linhas[0].map((h) => Comum.chaveTexto(h));
      const idx = {}; for (const [k, nomes] of Object.entries(COLUNAS)) idx[k] = cab.findIndex((h) => nomes.includes(h));
      if (idx.nome < 0) { el('imp-previa').innerHTML = 'Não encontrei a coluna <b>nome</b>. Títulos lidos: ' + esc(linhas[0].join(' | ')); return; }
      const classes = Comum.CLASSIFICACOES.map((x) => x[0]);
      const itens = linhas.slice(1).map((l) => {
        const g = (k) => (idx[k] >= 0 ? String(l[idx[k]] || '').trim() : '');
        const cl = Comum.chaveTexto(g('classificacao')).replace('lideranca', 'lideranca');
        return { nome: g('nome'), telefone: g('telefone'), bairro: g('bairro'), municipio: g('municipio'), nascimento: normalizarData(g('nascimento')), email: g('email'),
          classificacao: classes.includes(cl) ? cl : 'contato', tags: g('tags').split(/[,|]/).map((t) => t.trim()).filter(Boolean), observacoes: g('observacoes'), origem: g('origem') || 'Importação' };
      }).filter((x) => x.nome);
      P._imp = itens;
      el('imp-previa').innerHTML = `<b>${fmt(itens.length)}</b> linha(s) com nome. Colunas usadas: ${Object.keys(idx).filter((k) => idx[k] >= 0).join(', ')}.` +
        (itens.length > 5000 ? ' <b>Serão importadas as 5.000 primeiras por vez.</b>' : '') + `<br>Exemplo: ${esc(itens[0].nome)}${itens[0].telefone ? ' · ' + esc(itens[0].telefone) : ''}${itens[0].bairro ? ' · ' + esc(itens[0].bairro) : ''}`;
    });
  }
  async function enviarImportacao() {
    if (!P._imp || !P._imp.length) return toast('Escolha o arquivo CSV.');
    if (!el('imp-consent').checked) return toast('Marque a declaração de consentimento (LGPD).');
    let criados = 0, dup = 0, inv = 0;
    try {
      for (let i = 0; i < Math.min(P._imp.length, 5000); i += 500) {
        const r = await api('/api/pessoas/importar', { method: 'POST', body: { consentimento: true, linhas: P._imp.slice(i, i + 500) } });
        criados += r.criados; dup += r.duplicados; inv += r.invalidos;
      }
      fecharFolha(); toast(`${fmt(criados)} importados · ${fmt(dup)} repetidos · ${fmt(inv)} inválidos`); renderConteudo();
    } catch (e) { toast('A importação falhou. ' + (criados ? fmt(criados) + ' já entraram.' : '')); }
  }
  function baixar(nome, linhas) {
    const cel = (v) => { const s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + linhas.map((r) => r.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportarContatos() {
    if (!P.pessoas.length) return toast('Nada para exportar.');
    baixar('contatos-campanha.csv', [['nome', 'telefone', 'classificacao', 'municipio', 'bairro', 'local de votacao', 'lideranca', 'nascimento', 'email', 'tags', 'origem', 'meta de votos', 'cadastrado em']]
      .concat(P.pessoas.map((p) => [p.nome, p.telefone, rotulo(Comum.CLASSIFICACOES, p.classificacao), p.municipio, p.bairro, p.local_voto_nome, p.lideranca_nome, dataBR(p.nascimento), p.email, (p.tags || []).join(', '), p.origem, p.meta_votos || '', dataBR(p.criado_em)])));
    toast('Planilha gerada. Guarde-a em local seguro (dados pessoais).');
  }

  // ---- página externa de cadastro ----
  async function corpoLinks() {
    const alvo = el('pl-corpo'); if (!alvo) return;
    const links = await api('/api/c/links_cadastro');
    P.links = links;
    const base = (window.CC_URL_CADASTRO || (location.origin + '/cadastro.html')) + '?c=';
    alvo.innerHTML = `<div class="cartao leitura" style="margin-top:0"><div class="tit">🔗 Página externa de cadastro</div>
        <ul><li>Cada link abre um formulário público onde o apoiador se cadastra sozinho e dá o consentimento (LGPD).</li>
        <li>Crie um link por liderança ou evento: os cadastros já entram vinculados a ela.</li><li>Desative o link quando não for mais usar.</li></ul></div>
      ${links.length ? `<div class="lista">${links.map((l) => `<div class="item" style="flex-wrap:wrap"><div class="corpo"><div class="tit">${esc(l.titulo)} <span class="etiqueta ${l.ativo !== false ? 'ok' : ''}">${l.ativo !== false ? 'ativo' : 'desativado'}</span></div>
        <div class="meta"><span>${fmt(l.usos || 0)} cadastro(s)</span>${l.lideranca_nome ? `<span>⭐ ${esc(l.lideranca_nome)}</span>` : ''}${l.municipio ? `<span>${esc(l.municipio)}</span>` : ''}</div>
        <input readonly value="${esc(base + l.codigo)}" style="width:100%;margin-top:.4rem;font-size:.78rem" data-copiar="1"></div>
        <div style="display:flex;gap:.3rem"><button class="btn btn-fantasma btn-sm" data-acao="pl-copiar-link" data-url="${esc(base + l.codigo)}">Copiar</button>
        <button class="btn btn-fantasma btn-sm" data-acao="pl-alternar-link" data-id="${l.id}" data-ativo="${l.ativo !== false ? 1 : 0}">${l.ativo !== false ? 'Desativar' : 'Reativar'}</button></div></div>`).join('')}</div>`
        : '<div class="vazio"><div class="ic">🔗</div><p>Nenhum link criado. Toque em + para criar o primeiro.</p></div>'}`;
  }
  function folhaNovoLink() {
    const lids = P.pessoas.filter((x) => x.classificacao === 'lideranca');
    abrirFolha(`<div class="folha-topo"><h4>Novo link de cadastro</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="campo"><label>Título (aparece para o apoiador) *</label><input id="lk-titulo" placeholder="Ex.: Amigos do bairro Algodoal"></div>
      <div class="campo"><label>Liderança vinculada</label><select id="lk-lid"><option value="">—</option>${lids.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></div>
      <div class="campo"><label>Município (opcional)</label><input id="lk-mun"></div>
      <button class="btn btn-primario btn-bloco" data-acao="pl-salvar-link">Criar link</button>`);
  }
  async function salvarLink() {
    const titulo = val('lk-titulo'); if (!titulo) return toast('Dê um título ao link.');
    const lid = val('lk-lid'), l = P.pessoas.find((x) => x.id === lid);
    try { await api('/api/c/links_cadastro', { method: 'POST', body: { titulo, lideranca_id: lid, lideranca_nome: l ? l.nome : '', municipio: val('lk-mun'), ativo: true } });
      fecharFolha(); toast('Link criado.'); renderConteudo(); } catch (e) { toast('Não foi possível criar.'); }
  }

  // ============================================================ ATENDIMENTOS
  const ST_AT = [['aberto', 'Aberto'], ['andamento', 'Em andamento'], ['concluido', 'Concluído']];
  const PRIO = [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']];
  async function telaAtendimentos(c) {
    const lista = await api('/api/c/atendimentos'); P.atend = lista;
    const hoje = hojeISO();
    const n = { abertos: lista.filter((a) => a.status === 'aberto').length, andamento: lista.filter((a) => a.status === 'andamento').length,
      concluidos: lista.filter((a) => a.status === 'concluido').length, atrasados: lista.filter((a) => a.status !== 'concluido' && a.prazo && a.prazo < hoje).length };
    const filtros = [['abertos', `Em aberto (${n.abertos + n.andamento})`], ['atrasados', `Atrasados (${n.atrasados})`], ['concluidos', `Concluídos (${n.concluidos})`], ['todos', 'Todos']];
    let ls = lista;
    if (P.atFiltro === 'abertos') ls = lista.filter((a) => a.status !== 'concluido');
    else if (P.atFiltro === 'atrasados') ls = lista.filter((a) => a.status !== 'concluido' && a.prazo && a.prazo < hoje);
    else if (P.atFiltro === 'concluidos') ls = lista.filter((a) => a.status === 'concluido');
    ls = ls.slice().sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999'));
    c.innerHTML = `
      <div class="cabecalho-pg"><div><h3>Atendimentos</h3><p>Demandas de eleitores com responsável, prazo e retorno</p></div></div>
      <div class="grade g4"><div class="cartao kpi destaque"><span class="n">${n.abertos}</span><span class="r">Abertos</span></div>
        <div class="cartao kpi"><span class="n">${n.andamento}</span><span class="r">Em andamento</span></div>
        <div class="cartao kpi ${n.atrasados ? 'alerta' : ''}"><span class="n">${n.atrasados}</span><span class="r">Com prazo vencido</span></div>
        <div class="cartao kpi"><span class="n">${n.concluidos}</span><span class="r">Concluídos</span></div></div>
      <div class="sub-abas" style="margin-top:1rem">${filtros.map(([k, t]) => `<button class="${P.atFiltro === k ? 'sel' : ''}" data-acao="at-filtro" data-f="${k}">${t}</button>`).join('')}</div>
      ${ls.length ? `<div class="lista">${ls.map((a) => `<div class="item click" data-acao="at-abrir" data-id="${a.id}" style="cursor:pointer"><div class="corpo">
        <div class="tit">${esc(a.solicitante)} <span class="etiqueta info">${esc(rotulo(Comum.TEMAS, a.tema))}</span>
          <span class="etiqueta ${a.status === 'concluido' ? 'ok' : a.prazo && a.prazo < hoje ? 'alerta' : ''}">${esc(rotulo(ST_AT, a.status))}${a.status !== 'concluido' && a.prazo && a.prazo < hoje ? ' · atrasado' : ''}</span></div>
        <div class="meta">${a.descricao ? `<span>${esc(a.descricao.slice(0, 90))}${a.descricao.length > 90 ? '…' : ''}</span>` : ''}</div>
        <div class="meta">${a.prazo ? `<span>📅 ${dataBR(a.prazo)}</span>` : ''}${a.bairro || a.municipio ? `<span>🏘️ ${esc([a.bairro, a.municipio].filter(Boolean).join(' · '))}</span>` : ''}
          <span>👤 ${esc(a.responsavel_nome ? primeiroNome(a.responsavel_nome) : 'sem responsável')}</span><span>aberto por ${esc(primeiroNome(a.autor_nome))} · ${quando(a.criado_em)}</span></div></div></div>`).join('')}</div>`
        : `<div class="vazio"><div class="ic">🤝</div><p>Nenhum atendimento neste filtro.</p></div>`}
      <button class="fab" data-acao="at-novo">+</button>`;
  }
  async function folhaAtendimento(id) {
    const a = id ? (P.atend || []).find((x) => x.id === id) : null;
    const eq = await equipe(); const muns = await municipios();
    const v = (k) => esc(a ? a[k] || '' : '');
    abrirFolha(`<div class="folha-topo"><h4>${a ? 'Atendimento' : 'Novo atendimento'}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="linha-form"><div class="campo"><label>Solicitante *</label><input id="at-sol" value="${v('solicitante')}"></div>
        <div class="campo"><label>Telefone</label><input id="at-tel" inputmode="tel" value="${v('telefone')}"></div></div>
      <div class="linha-form"><div class="campo"><label>Tema</label><select id="at-tema">${opcoes(Comum.TEMAS, a ? a.tema : 'outros')}</select></div>
        <div class="campo"><label>Prioridade</label><select id="at-prio">${opcoes(PRIO, a ? a.prioridade : 'media')}</select></div></div>
      <div class="campo"><label>Descrição da demanda</label><textarea id="at-desc">${v('descricao')}</textarea></div>
      <div class="linha-form"><div class="campo"><label>Município</label><select id="at-mun"><option value="">—</option>${muns.map((m) => `<option ${a && a.municipio === m.nome ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label>Bairro</label><input id="at-bairro" value="${v('bairro')}"></div></div>
      <div class="linha-form"><div class="campo"><label>Responsável</label><select id="at-resp"><option value="">—</option>${eq.map((u) => `<option value="${u.id}" ${a && a.responsavel_id === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label>Prazo</label><input id="at-prazo" type="date" value="${v('prazo')}"></div></div>
      ${a ? `<div class="campo"><label>Status</label><select id="at-status">${opcoes(ST_AT, a.status)}</select></div>
        <div class="campo"><label>Retorno dado ao solicitante</label><textarea id="at-retorno">${v('retorno')}</textarea></div>
        ${(a.historico || []).length ? `<p class="mut" style="font-size:.76rem">Histórico: ${a.historico.map((h) => esc(h.texto) + ' (' + quando(h.em) + ')').join(' · ')}</p>` : ''}` : ''}
      <button class="btn btn-primario btn-bloco" data-acao="at-salvar" data-id="${a ? a.id : ''}">${a ? 'Salvar' : 'Abrir atendimento'}</button>
      ${a && podeVer('coordenador') ? `<button class="btn btn-fantasma btn-bloco" style="margin-top:.5rem" data-acao="at-apagar" data-id="${a.id}">Excluir</button>` : ''}`);
  }
  async function salvarAtendimento(id) {
    const body = { solicitante: val('at-sol'), telefone: val('at-tel'), tema: val('at-tema'), prioridade: val('at-prio'), descricao: val('at-desc'), municipio: val('at-mun'),
      bairro: val('at-bairro'), responsavel_id: val('at-resp'), prazo: val('at-prazo') };
    if (!body.solicitante) return toast('Informe o solicitante.');
    if (id) { body.status = val('at-status'); body.retorno = val('at-retorno'); }
    try { await api('/api/c/atendimentos' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body }); fecharFolha(); toast('Atendimento salvo.'); renderConteudo(); }
    catch (e) { toast(e.status === 403 ? 'Sem permissão para alterar este atendimento.' : 'Não foi possível salvar.'); }
  }

  // ============================================================ AGENDA (atividades + enquetes)
  const ST_ATV = [['planejada', 'Planejada'], ['realizada', 'Realizada'], ['cancelada', 'Cancelada']];
  async function telaAgenda(c) {
    const [ativ, enq] = await Promise.all([api('/api/c/atividades'), api('/api/c/enquetes').catch(() => [])]);
    P.ativ = ativ; P.enq = enq;
    const hoje = hojeISO();
    const prox = ativ.filter((a) => a.status === 'planejada' && a.data >= hoje).sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
    const pass = ativ.filter((a) => !(a.status === 'planejada' && a.data >= hoje)).sort((a, b) => b.data.localeCompare(a.data));
    const abas = [['proximas', `Próximas (${prox.length})`], ['historico', `Histórico (${pass.length})`], ['enquetes', `Enquetes (${enq.length})`]];
    const item = (a) => `<div class="item click" data-acao="ag-abrir" data-id="${a.id}" style="cursor:pointer"><div class="corpo">
      <div class="tit">${esc(a.titulo)} <span class="etiqueta info">${esc(rotulo(Comum.TIPOS_ATIVIDADE, a.tipo))}</span>
        <span class="etiqueta ${a.status === 'realizada' ? 'ok' : a.status === 'cancelada' ? 'alerta' : ''}">${esc(rotulo(ST_ATV, a.status))}${a.status === 'planejada' && a.data < hoje ? ' · falta registrar' : ''}</span></div>
      <div class="meta"><span>📅 ${dataBR(a.data)}${a.hora ? ' às ' + esc(a.hora) : ''}</span>${a.local || a.bairro || a.municipio ? `<span>📍 ${esc([a.local, a.bairro, a.municipio].filter(Boolean).join(' · '))}</span>` : ''}
        ${a.participantes ? `<span>👥 ${fmt(a.participantes)} participantes</span>` : ''}<span>${esc(primeiroNome(a.responsavel_nome || a.autor_nome))}</span></div></div></div>`;
    let corpo;
    if (P.agSub === 'enquetes') {
      corpo = enq.length ? `<div class="lista">${enq.map((e) => { const tot = Math.max(1, e.total_votos);
        return `<div class="cartao"><div class="tit">${esc(e.pergunta)} ${e.encerrada ? '<span class="etiqueta">encerrada</span>' : ''}</div>
          ${e.opcoes.map((o, i) => `<div class="barra-linha" style="grid-template-columns:minmax(110px,45%) 1fr auto"><span class="rot">${!e.encerrada ? `<button class="btn btn-fantasma btn-sm" data-acao="ag-votar" data-id="${e.id}" data-o="${i}">${e.meu_voto === i ? '✓' : '○'}</button> ` : ''}${esc(o)}</span>
            <span class="trilho"><span class="barra" style="width:${e.contagem[i] / tot * 100}%"></span></span><span class="val">${e.contagem[i]}</span></div>`).join('')}
          <p class="mut" style="font-size:.76rem;margin:.4rem 0 0">${e.total_votos} voto(s) da equipe · ${esc(primeiroNome(e.autor_nome))}
            ${podeVer('coordenador') && !e.encerrada ? ` · <button class="btn btn-fantasma btn-sm" data-acao="ag-encerrar" data-id="${e.id}">Encerrar</button>` : ''}</p></div>`; }).join('')}</div>`
        : '<div class="vazio"><div class="ic">🗳</div><p>Nenhuma enquete. A coordenação pode criar uma para ouvir a equipe.</p></div>';
    } else {
      const ls = P.agSub === 'historico' ? pass : prox;
      corpo = ls.length ? `<div class="lista">${ls.slice(0, 200).map(item).join('')}</div>` : `<div class="vazio"><div class="ic">📅</div><p>${P.agSub === 'historico' ? 'Nada no histórico ainda.' : 'Nenhuma atividade marcada.'}</p></div>`;
    }
    const totPart = ativ.filter((a) => a.status === 'realizada').reduce((s, a) => s + (a.participantes || 0), 0);
    c.innerHTML = `
      <div class="cabecalho-pg"><div><h3>Agenda</h3><p>Reuniões, visitas, eventos e enquetes da equipe</p></div></div>
      <div class="grade g4"><div class="cartao kpi destaque"><span class="n">${prox.length}</span><span class="r">Atividades marcadas</span></div>
        <div class="cartao kpi"><span class="n">${ativ.filter((a) => a.status === 'realizada').length}</span><span class="r">Realizadas</span></div>
        <div class="cartao kpi"><span class="n">${fmt(totPart)}</span><span class="r">Pessoas alcançadas</span></div>
        <div class="cartao kpi ${ativ.some((a) => a.status === 'planejada' && a.data < hoje) ? 'alerta' : ''}"><span class="n">${ativ.filter((a) => a.status === 'planejada' && a.data < hoje).length}</span><span class="r">Passaram sem registro</span></div></div>
      <div class="sub-abas" style="margin-top:1rem">${abas.map(([k, t]) => `<button class="${P.agSub === k ? 'sel' : ''}" data-acao="ag-sub" data-s="${k}">${t}</button>`).join('')}</div>
      ${corpo}
      ${P.agSub === 'enquetes' ? (podeVer('coordenador') ? '<button class="fab" data-acao="ag-nova-enquete">+</button>' : '') : '<button class="fab" data-acao="ag-nova">+</button>'}`;
  }
  async function folhaAtividade(id) {
    const a = id ? (P.ativ || []).find((x) => x.id === id) : null;
    const eq = await equipe(); const muns = await municipios();
    const v = (k) => esc(a ? a[k] || '' : '');
    abrirFolha(`<div class="folha-topo"><h4>${a ? 'Atividade' : 'Nova atividade'}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="campo"><label>Título *</label><input id="ag-titulo" value="${v('titulo')}" placeholder="Ex.: Reunião com moradores do Algodoal"></div>
      <div class="linha-form"><div class="campo"><label>Tipo</label><select id="ag-tipo">${opcoes(Comum.TIPOS_ATIVIDADE, a ? a.tipo : 'reuniao')}</select></div>
        <div class="campo"><label>Responsável</label><select id="ag-resp"><option value="">—</option>${eq.map((u) => `<option value="${u.id}" ${a && a.responsavel_id === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></div></div>
      <div class="linha-form"><div class="campo"><label>Data *</label><input id="ag-data" type="date" value="${a ? v('data') : hojeISO()}"></div>
        <div class="campo"><label>Hora</label><input id="ag-hora" type="time" value="${v('hora')}"></div></div>
      <div class="linha-form"><div class="campo"><label>Município</label><select id="ag-mun"><option value="">—</option>${muns.map((m) => `<option ${a && a.municipio === m.nome ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label>Bairro</label><input id="ag-bairro" value="${v('bairro')}"></div></div>
      <div class="campo"><label>Local (endereço ou referência)</label><input id="ag-local" value="${v('local')}"></div>
      <div class="campo"><label>Anotações</label><textarea id="ag-desc">${v('descricao')}</textarea></div>
      ${a ? `<div class="linha-form"><div class="campo"><label>Situação</label><select id="ag-status">${opcoes(ST_ATV, a.status)}</select></div>
        <div class="campo"><label>Nº de participantes</label><input id="ag-part" inputmode="numeric" value="${a.participantes || ''}"></div></div>` : ''}
      <button class="btn btn-primario btn-bloco" data-acao="ag-salvar" data-id="${a ? a.id : ''}">${a ? 'Salvar' : 'Marcar atividade'}</button>
      ${a && podeVer('coordenador') ? `<button class="btn btn-fantasma btn-bloco" style="margin-top:.5rem" data-acao="ag-apagar" data-id="${a.id}">Excluir</button>` : ''}`);
  }
  async function salvarAtividade(id) {
    const body = { titulo: val('ag-titulo'), tipo: val('ag-tipo'), responsavel_id: val('ag-resp'), data: val('ag-data'), hora: val('ag-hora'), municipio: val('ag-mun'), bairro: val('ag-bairro'),
      local: val('ag-local'), descricao: val('ag-desc') };
    if (!body.titulo || !body.data) return toast('Informe o título e a data.');
    if (id) { body.status = val('ag-status'); body.participantes = Number(val('ag-part').replace(/\D/g, '')) || 0; }
    try { await api('/api/c/atividades' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body }); fecharFolha(); toast('Atividade salva.'); renderConteudo(); }
    catch (e) { toast(e.status === 403 ? 'Sem permissão para alterar esta atividade.' : 'Não foi possível salvar.'); }
  }
  function folhaEnquete() {
    abrirFolha(`<div class="folha-topo"><h4>Nova enquete</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <div class="campo"><label>Pergunta *</label><input id="eq-perg" placeholder="Ex.: Qual bairro deve receber a próxima caminhada?"></div>
      <div class="campo"><label>Opções (uma por linha, de 2 a 8) *</label><textarea id="eq-ops" style="min-height:120px" placeholder="Algodoal&#10;Aviação&#10;Francilândia"></textarea></div>
      <button class="btn btn-primario btn-bloco" data-acao="ag-salvar-enquete">Publicar enquete</button>`);
  }
  async function salvarEnquete() {
    const ops = val('eq-ops').split('\n').map((x) => x.trim()).filter(Boolean);
    if (!val('eq-perg') || ops.length < 2) return toast('Escreva a pergunta e pelo menos 2 opções.');
    try { await api('/api/c/enquetes', { method: 'POST', body: { pergunta: val('eq-perg'), opcoes: ops } }); fecharFolha(); toast('Enquete publicada.'); renderConteudo(); }
    catch (e) { toast('Não foi possível publicar.'); }
  }

  // ============================================================ PLANEJAMENTO DE VOTOS
  const NV = [['municipio', 'Município'], ['bairro', 'Bairro'], ['local', 'Local de votação'], ['lideranca', 'Liderança']];
  function executado(m, pessoas) {
    const ap = pessoas.filter(apoiador);
    if (m.nivel === 'lideranca') return pessoas.filter((p) => p.lideranca_id === m.lideranca_id).length;
    if (m.nivel === 'local') return ap.filter((p) => p.local_voto_id === m.local_id).length;
    const mun = Comum.chaveTexto(m.municipio);
    const doMun = ap.filter((p) => Comum.chaveTexto(p.municipio) === mun);
    if (m.nivel === 'municipio') return doMun.length;
    return doMun.filter((p) => Comum.chaveBairro(p.bairro) === (m.bairro_chave || Comum.chaveBairro(m.bairro))).length;
  }
  async function telaPlanejamento(c) {
    const [metas, pessoas] = await Promise.all([api('/api/c/metas'), api('/api/pessoas')]);
    P.metas = metas; P.pessoas = pessoas;
    const linhas = metas.map((m) => ({ m, ex: executado(m, pessoas) }));
    const porNivel = (n) => linhas.filter((x) => x.m.nivel === n);
    // Total sem contar duas vezes: usa o nível mais alto que tiver metas.
    const base = porNivel('municipio').length ? porNivel('municipio') : porNivel('bairro').length ? porNivel('bairro') : porNivel('local').length ? porNivel('local') : porNivel('lideranca');
    const metaTot = base.reduce((s, x) => s + (x.m.meta_votos || 0), 0), exTot = base.reduce((s, x) => s + x.ex, 0), refTot = base.reduce((s, x) => s + (x.m.ref_votos || 0), 0);
    const filtro = P.plNivel || '';
    const ls = (filtro ? porNivel(filtro) : linhas).sort((a, b) => (b.m.meta_votos || 0) - (a.m.meta_votos || 0));
    const nome = (m) => m.nivel === 'municipio' ? m.municipio : m.nivel === 'bairro' ? m.bairro : m.nivel === 'local' ? m.local_nome : m.lideranca_nome;
    c.innerHTML = `
      <div class="cabecalho-pg"><div><h3>Planejamento de votos</h3><p>Metas por município, bairro, local e liderança — planejado × executado</p></div>
        <div style="display:flex;gap:.4rem;flex-wrap:wrap"><button class="btn btn-fantasma btn-sm" data-acao="pj-sugerir">✨ Sugerir pela eleição anterior</button>
          <button class="btn btn-fantasma btn-sm" data-acao="pj-exportar">⬇ Exportar</button></div></div>
      <div class="grade g4"><div class="cartao kpi destaque"><span class="n">${fmt(metaTot)}</span><span class="r">Meta de votos (${base.length ? rotulo(NV, base[0].m.nivel).toLowerCase() + 's' : 'defina as metas'})</span></div>
        <div class="cartao kpi"><span class="n">${fmt(exTot)}</span><span class="r">Apoiadores cadastrados nesses territórios</span></div>
        <div class="cartao kpi"><span class="n">${metaTot ? Math.round(exTot / metaTot * 100) + '%' : '—'}</span><span class="r">Executado ÷ planejado</span></div>
        <div class="cartao kpi"><span class="n">${refTot ? fmt(refTot) : '—'}</span><span class="r">Votos de referência (eleição anterior)</span></div></div>
      <div class="sub-abas" style="margin-top:1rem"><button class="${!filtro ? 'sel' : ''}" data-acao="pj-nivel" data-n="">Todas (${linhas.length})</button>
        ${NV.map(([k, n]) => `<button class="${filtro === k ? 'sel' : ''}" data-acao="pj-nivel" data-n="${k}">${n} (${porNivel(k).length})</button>`).join('')}</div>
      ${ls.length ? `<div class="tab-rolagem"><table class="tab"><thead><tr><th>Território</th><th>Nível</th><th class="num">Referência</th><th class="num">Meta</th><th class="num">Cadastrados</th><th style="min-width:130px">Andamento</th><th></th></tr></thead><tbody>
        ${ls.map((x) => { const pr = x.m.meta_votos ? Math.min(100, Math.round(x.ex / x.m.meta_votos * 100)) : 0;
          return `<tr><td><b>${esc(nome(x.m) || '—')}</b>${x.m.nivel !== 'municipio' && x.m.municipio ? `<div class="mut sub">${esc(x.m.municipio)}</div>` : ''}</td><td>${esc(rotulo(NV, x.m.nivel))}</td>
            <td class="num" title="${esc(x.m.ref_rotulo || '')}">${x.m.ref_votos ? fmt(x.m.ref_votos) : '—'}</td><td class="num"><b>${fmt(x.m.meta_votos)}</b></td><td class="num">${fmt(x.ex)}</td>
            <td><div class="progresso"><span style="width:${pr}%"></span></div><span class="mut sub">${pr}%</span></td>
            <td><button class="btn btn-fantasma btn-sm" data-acao="pj-editar" data-id="${x.m.id}">✎</button></td></tr>`; }).join('')}</tbody></table></div>`
        : `<div class="vazio"><div class="ic">🎯</div><p>Nenhuma meta ainda.<br>Toque em + para criar ou use <b>Sugerir pela eleição anterior</b>.</p></div>`}
      <p class="nota-fonte">Cadastrados = contatos classificados como apoiador, liderança ou voluntário no território (pelo município/bairro do cadastro ou pelo local de votação vinculado). Não é pesquisa de intenção de voto.</p>
      <button class="fab" data-acao="pj-nova">+</button>`;
  }
  async function bairrosDoMunicipio(nome) {
    if (!nome) return [];
    try { const r = await api('/api/mapa?uf=PA&municipio=' + encodeURIComponent(nome)); return r.bairros || []; } catch (e) { return []; }
  }
  async function folhaMeta(id) {
    const m = id ? (P.metas || []).find((x) => x.id === id) : null;
    const muns = await municipios();
    const lids = (P.pessoas || []).filter((x) => x.classificacao === 'lideranca');
    abrirFolha(`<div class="folha-topo"><h4>${m ? 'Editar meta' : 'Nova meta de votos'}</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      ${m ? `<p class="mut">${esc(rotulo(NV, m.nivel))}: <b>${esc(m.nivel === 'municipio' ? m.municipio : m.nivel === 'bairro' ? m.bairro + ' · ' + m.municipio : m.nivel === 'local' ? m.local_nome : m.lideranca_nome)}</b></p>` : `
      <div class="campo"><label>Nível</label><select id="mt-nivel">${opcoes(NV, 'bairro')}</select></div>
      <div class="campo" id="mt-c-mun"><label>Município</label><select id="mt-mun"><option value="">—</option>${muns.map((x) => `<option value="${esc(x.nome)}" data-cd="${x.cd || ''}">${esc(x.nome)}</option>`).join('')}</select></div>
      <div class="campo" id="mt-c-bairro"><label>Bairro (oficial do TSE)</label><select id="mt-bairro"><option value="">Escolha o município</option></select></div>
      <div class="campo oculto" id="mt-c-local" style="position:relative"><label>Local de votação</label><input id="mt-local-busca" autocomplete="off" placeholder="Digite o nome da escola…"><input type="hidden" id="mt-local"><div id="mt-local-sug" class="sugestoes oculto"></div></div>
      <div class="campo oculto" id="mt-c-lid"><label>Liderança</label><select id="mt-lid"><option value="">—</option>${lids.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></div>`}
      <div class="linha-form"><div class="campo"><label>Meta de votos *</label><input id="mt-meta" inputmode="numeric" value="${m ? m.meta_votos : ''}"></div>
        <div class="campo"><label>Votos de referência</label><input id="mt-ref" inputmode="numeric" value="${m && m.ref_votos ? m.ref_votos : ''}"></div></div>
      <div class="campo"><label>Observação</label><input id="mt-obs" value="${esc(m ? m.observacao || '' : '')}"></div>
      <button class="btn btn-primario btn-bloco" data-acao="pj-salvar" data-id="${m ? m.id : ''}">${m ? 'Salvar' : 'Criar meta'}</button>
      ${m ? `<button class="btn btn-fantasma btn-bloco" style="margin-top:.5rem" data-acao="pj-apagar" data-id="${m.id}">Excluir meta</button>` : ''}`);
    if (m) return;
    const ajustar = () => { const n = val('mt-nivel');
      el('mt-c-mun').classList.toggle('oculto', n === 'lideranca'); el('mt-c-bairro').classList.toggle('oculto', n !== 'bairro');
      el('mt-c-local').classList.toggle('oculto', n !== 'local'); el('mt-c-lid').classList.toggle('oculto', n !== 'lideranca'); };
    el('mt-nivel').addEventListener('change', ajustar); ajustar();
    el('mt-mun').addEventListener('change', async () => {
      const bs = await bairrosDoMunicipio(val('mt-mun'));
      el('mt-bairro').innerHTML = '<option value="">—</option>' + bs.map((b) => `<option value="${esc(b.chave)}" data-nome="${esc(b.nome)}">${esc(b.nome)} (${b.locais} locais)</option>`).join('');
    });
    const busca = el('mt-local-busca'), sug = el('mt-local-sug');
    busca.addEventListener('input', () => { el('mt-local').value = ''; clearTimeout(P._mb); P._mb = setTimeout(async () => {
      const q = busca.value.trim(); if (q.length < 3) { sug.classList.add('oculto'); return; }
      const pr = new URLSearchParams({ q }); if (val('mt-mun')) pr.set('municipio', val('mt-mun'));
      const r = await api('/api/locais-busca?' + pr.toString()).catch(() => []);
      sug.innerHTML = r.map((l) => `<button data-acao="pj-escolher-local" data-id="${esc(l.id)}" data-nome="${esc(l.nome)}" data-mun="${esc(l.municipio)}" data-bairro="${esc(l.bairro || '')}"><b>${esc(l.nome)}</b> <span class="mut">${esc([l.bairro, l.municipio].filter(Boolean).join(' · '))}</span></button>`).join('') || '<div class="mut" style="padding:.6rem">Nenhum local.</div>';
      sug.classList.remove('oculto'); }, 250); });
  }
  async function salvarMeta(id) {
    const meta = Number(val('mt-meta').replace(/\D/g, '')), ref = Number(val('mt-ref').replace(/\D/g, '')) || 0;
    if (!meta) return toast('Informe a meta de votos.');
    let body = { meta_votos: meta, ref_votos: ref, observacao: val('mt-obs') };
    if (!id) {
      const nivel = val('mt-nivel'); body.nivel = nivel;
      const selMun = el('mt-mun'); const opt = selMun.selectedOptions[0];
      body.municipio = val('mt-mun'); body.cd_mun = opt && opt.dataset.cd ? Number(opt.dataset.cd) : 0;
      if (nivel === 'bairro') { const o = el('mt-bairro').selectedOptions[0]; if (!o || !o.value) return toast('Escolha o município e o bairro.'); body.bairro_chave = o.value; body.bairro = o.dataset.nome; }
      else if (nivel === 'local') { if (!val('mt-local')) return toast('Escolha o local de votação na lista.'); body.local_id = val('mt-local'); body.local_nome = val('mt-local-busca'); body.municipio = P._mtLocalMun || body.municipio; }
      else if (nivel === 'lideranca') { const lid = val('mt-lid'); const l = (P.pessoas || []).find((x) => x.id === lid); if (!l) return toast('Escolha a liderança.'); body.lideranca_id = lid; body.lideranca_nome = l.nome; body.municipio = l.municipio || ''; }
      else if (!body.municipio) return toast('Escolha o município.');
    }
    try { await api('/api/c/metas' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body }); fecharFolha(); toast('Meta salva.'); renderConteudo(); }
    catch (e) { toast('Não foi possível salvar a meta.'); }
  }
  // Sugere metas por bairro a partir dos votos do candidato escolhido na aba Análise.
  async function folhaSugerir() {
    const An = window.CCAnalise; const st = An && An.estado;
    if (!st || !st.cands.length || !st.mun) {
      return abrirFolha(`<div class="folha-topo"><h4>✨ Sugerir metas</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
        <p>Abra a aba <b>Análise</b>, escolha a eleição, um <b>município</b> e o <b>candidato de referência</b> (o seu, ou um aliado de perfil parecido). Depois volte aqui.</p>
        <p class="mut">O app usa os votos que ele teve em cada bairro para propor uma meta inicial, que você ajusta.</p>
        <button class="btn btn-primario btn-bloco" data-acao="ir-aba" data-aba="analise">Ir para a Análise</button>`);
    }
    const nivelAnt = st.nivel, fb = st.fBairro, fl = st.fLocal;
    st.nivel = 'bairro'; st.fBairro = st.fLocal = null;
    let C; try { C = await An.calcular(); } finally { st.nivel = nivelAnt; st.fBairro = fb; st.fLocal = fl; }
    const man = await An.manifesto(); const mun = man.municipios.find((x) => String(x.cd) === String(st.mun));
    const ls = C.linhas.filter((l) => l.chave !== '~' && l.votos[0] > 0).sort((a, b) => b.votos[0] - a.votos[0]);
    P._sug = { ls, mun, rot: `${st.cands[0].urna} · ${C.cargo.nome} ${C.el.ano}` };
    abrirFolha(`<div class="folha-topo"><h4>✨ Sugerir metas por bairro</h4><button class="icone-btn" data-acao="fechar-folha">✕</button></div>
      <p class="mut">Referência: <b>${esc(st.cands[0].urna)}</b> em ${esc(mun ? mun.nome : '')} (${esc(C.cargo.nome)} ${C.el.ano}) — ${fmt(C.candTot[0])} votos em ${ls.length} bairros.</p>
      <div class="campo"><label>Crescimento desejado sobre a referência (%)</label><input id="sg-pct" inputmode="numeric" value="20"></div>
      <div class="tab-rolagem" style="max-height:40vh"><table class="tab"><thead><tr><th>Bairro</th><th class="num">Votos ref.</th><th class="num">Meta</th></tr></thead><tbody id="sg-corpo"></tbody></table></div>
      <button class="btn btn-primario btn-bloco" style="margin-top:.8rem" data-acao="pj-sugerir-criar">Criar estas metas</button>
      <p class="mut" style="font-size:.76rem">Bairros que já têm meta são atualizados; os demais são criados.</p>`);
    const pintar = () => { const f = 1 + (Number(val('sg-pct').replace(/[^\d-]/g, '')) || 0) / 100;
      el('sg-corpo').innerHTML = ls.map((l) => `<tr><td>${esc(l.nome)}</td><td class="num">${fmt(l.votos[0])}</td><td class="num"><b>${fmt(Math.ceil(l.votos[0] * f))}</b></td></tr>`).join(''); };
    el('sg-pct').addEventListener('input', pintar); pintar();
  }
  async function criarSugeridas() {
    const s = P._sug; if (!s) return;
    const f = 1 + (Number(val('sg-pct').replace(/[^\d-]/g, '')) || 0) / 100;
    const atuais = await api('/api/c/metas');
    let n = 0;
    try {
      for (const l of s.ls) {
        const body = { meta_votos: Math.ceil(l.votos[0] * f), ref_votos: l.votos[0], ref_rotulo: s.rot };
        const ja = atuais.find((m) => m.nivel === 'bairro' && Comum.chaveTexto(m.municipio) === Comum.chaveTexto(s.mun.nome) && m.bairro_chave === l.chave);
        if (ja) await api('/api/c/metas/' + ja.id, { method: 'PUT', body });
        else await api('/api/c/metas', { method: 'POST', body: { ...body, nivel: 'bairro', municipio: s.mun.nome, cd_mun: s.mun.cd, bairro: l.nome, bairro_chave: l.chave } });
        n++;
      }
      fecharFolha(); toast(`${n} metas por bairro salvas.`); renderConteudo();
    } catch (e) { toast(`Parou em ${n} de ${s.ls.length}. Tente de novo.`); renderConteudo(); }
  }
  function exportarMetas() {
    if (!(P.metas || []).length) return toast('Nenhuma meta para exportar.');
    baixar('planejamento-de-votos.csv', [['nivel', 'municipio', 'bairro', 'local', 'lideranca', 'votos de referencia', 'referencia', 'meta de votos', 'cadastrados', 'andamento (%)']]
      .concat(P.metas.map((m) => { const ex = executado(m, P.pessoas || []); return [rotulo(NV, m.nivel), m.municipio, m.bairro, m.local_nome, m.lideranca_nome, m.ref_votos || '', m.ref_rotulo || '', m.meta_votos, ex, m.meta_votos ? Math.round(ex / m.meta_votos * 100) : '']; })));
    toast('Planilha gerada.');
  }

  // ============================================================ registro no app
  const apagar = async (col, id, msg) => { if (!confirm(msg)) return; try { await api(`/api/c/${col}/${id}`, { method: 'DELETE' }); fecharFolha(); toast('Excluído.'); renderConteudo(); } catch (e) { toast('Não foi possível excluir.'); } };
  EXT.abas.push({ id: 'planejamento', ic: '🎯', nome: 'Planejamento', min: 'coordenador', ordem: 45 },
    { id: 'atendimentos', ic: '🤝', nome: 'Atendimentos', min: 'colaborador', ordem: 60 },
    { id: 'agenda', ic: '📅', nome: 'Agenda', min: 'colaborador', ordem: 70 });
  Object.assign(EXT.telas, { pessoas: telaContatos, atendimentos: telaAtendimentos, agenda: telaAgenda, planejamento: telaPlanejamento });
  Object.assign(EXT.mudancas, { 'pl-classe': (a) => { P.classe = a.value; listaContatos(); } });
  Object.assign(EXT.acoes, {
    'pl-sub': (a) => { P.sub = a.dataset.s; renderConteudo(); },
    'pl-nova-pessoa': () => folhaPessoa(null),
    'pl-editar-pessoa': (a) => folhaPessoa(a.dataset.id), 'pl-salvar-pessoa': (a) => salvarPessoa(a.dataset.id),
    'pl-escolher-local': (a) => { el('np-local').value = a.dataset.id; el('np-local-busca').value = a.dataset.nome; el('np-local-sug').classList.add('oculto');
      if (!val('np-bairro') && a.dataset.bairro) el('np-bairro').value = a.dataset.bairro; if (!val('np-mun') && a.dataset.mun) el('np-mun').value = a.dataset.mun; },
    'pl-importar': folhaImportar, 'pl-importar-enviar': enviarImportacao, 'pl-exportar': exportarContatos,
    'pl-novo-link': folhaNovoLink, 'pl-salvar-link': salvarLink,
    'pl-copiar-link': async (a) => { try { await navigator.clipboard.writeText(a.dataset.url); toast('Link copiado.'); } catch (e) { toast('Selecione o endereço e copie.'); } },
    'pl-alternar-link': async (a) => { try { await api('/api/c/links_cadastro/' + a.dataset.id, { method: 'PUT', body: { ativo: a.dataset.ativo !== '1' } }); renderConteudo(); } catch (e) { toast('Não foi possível alterar.'); } },
    'at-filtro': (a) => { P.atFiltro = a.dataset.f; renderConteudo(); },
    'at-novo': () => folhaAtendimento(null), 'at-abrir': (a) => folhaAtendimento(a.dataset.id), 'at-salvar': (a) => salvarAtendimento(a.dataset.id),
    'at-apagar': (a) => apagar('atendimentos', a.dataset.id, 'Excluir este atendimento?'),
    'ag-sub': (a) => { P.agSub = a.dataset.s; renderConteudo(); },
    'ag-nova': () => folhaAtividade(null), 'ag-abrir': (a) => folhaAtividade(a.dataset.id), 'ag-salvar': (a) => salvarAtividade(a.dataset.id),
    'ag-apagar': (a) => apagar('atividades', a.dataset.id, 'Excluir esta atividade?'),
    'ag-nova-enquete': folhaEnquete, 'ag-salvar-enquete': salvarEnquete,
    'ag-votar': async (a) => { try { await api(`/api/c/enquetes/${a.dataset.id}/votar`, { method: 'POST', body: { opcao: Number(a.dataset.o) } }); renderConteudo(); } catch (e) { toast('Não foi possível votar.'); } },
    'ag-encerrar': async (a) => { try { await api('/api/c/enquetes/' + a.dataset.id, { method: 'PUT', body: { encerrada: true } }); renderConteudo(); } catch (e) { toast('Não foi possível encerrar.'); } },
    'pj-nivel': (a) => { P.plNivel = a.dataset.n; renderConteudo(); },
    'pj-nova': () => folhaMeta(null), 'pj-editar': (a) => folhaMeta(a.dataset.id), 'pj-salvar': (a) => salvarMeta(a.dataset.id),
    'pj-apagar': (a) => apagar('metas', a.dataset.id, 'Excluir esta meta?'),
    'pj-escolher-local': (a) => { el('mt-local').value = a.dataset.id; el('mt-local-busca').value = a.dataset.nome; P._mtLocalMun = a.dataset.mun; el('mt-local-sug').classList.add('oculto'); },
    'pj-sugerir': folhaSugerir, 'pj-sugerir-criar': criarSugeridas, 'pj-exportar': exportarMetas,
  });
})();
