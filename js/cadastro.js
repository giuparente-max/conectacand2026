'use strict';
/* Página externa de cadastro de apoiadores (pública). Só funciona com um link
   ativo criado pela coordenação (?c=CODIGO). Exige consentimento (LGPD). */
(function () {
  const el = (id) => document.getElementById(id);
  const codigo = (new URLSearchParams(location.search).get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  const chamar = async (metodo, corpo) => {
    const caminho = '/api/publico/cadastro/' + encodeURIComponent(codigo);
    // Na demonstração o "servidor" é simulado no navegador.
    if (window.API_DEMO) return window.API_DEMO(caminho, { method: metodo, body: corpo });
    const r = await fetch(caminho, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error('http'), { status: r.status, dados: j });
    return j;
  };
  function mensagem(texto, erro) {
    const m = el('msg'); m.textContent = texto; m.classList.remove('oculto'); m.classList.toggle('erro', !!erro);
  }
  async function iniciar() {
    if (!codigo) { el('sub').textContent = ''; return mensagem('Link de cadastro inválido. Peça um novo link à equipe.', true); }
    try {
      const d = await chamar('GET');
      el('titulo').textContent = d.titulo || 'Cadastro de apoiador';
      el('sub').textContent = 'Preencha seus dados para receber as novidades da campanha.';
      if (d.municipio) el('municipio').value = d.municipio;
      el('form').classList.remove('oculto');
    } catch (e) {
      el('sub').textContent = '';
      mensagem(e.status === 429 ? 'Muitas tentativas. Tente de novo mais tarde.' : 'Este link de cadastro não está mais ativo.', true);
    }
  }
  el('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const corpo = { nome: el('nome').value.trim(), telefone: el('telefone').value.trim(), municipio: el('municipio').value.trim(), bairro: el('bairro').value.trim(),
      nascimento: el('nascimento').value, site: el('site').value, consentimento: el('consentimento').checked };
    if (corpo.nome.length < 3) return mensagem('Informe o nome completo.', true);
    if (corpo.telefone.replace(/\D/g, '').length < 10) return mensagem('Informe o telefone com DDD.', true);
    if (!corpo.consentimento) return mensagem('Marque a autorização para concluir.', true);
    el('enviar').disabled = true;
    try {
      await chamar('POST', corpo);
      el('form').classList.add('oculto');
      el('sub').textContent = '';
      mensagem('Cadastro recebido. Obrigado por apoiar! 🎉', false);
    } catch (e) {
      el('enviar').disabled = false;
      mensagem(e.status === 429 ? 'Muitas tentativas. Tente de novo mais tarde.' : 'Não foi possível enviar. Confira os dados e tente de novo.', true);
    }
  });
  iniciar();
})();
