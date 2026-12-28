/*
 * CAMPANHA CONECTA — regras compartilhadas entre o servidor (Node), o app no
 * navegador e a demonstração. Um só lugar para: normalização de bairro,
 * montagem dos locais oficiais do TSE, esquema das coleções da plataforma
 * (atendimentos, atividades, metas…) e leitura do QR do boletim de urna.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.CCComum = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------ texto
  const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Chave de comparação de bairro: "Algodoal" = "ALGODOAL" = "algodoal ".
  function chaveBairro(s) {
    let k = semAcento(s).toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    k = k.replace(/^(BAIRRO|BRO|B)\s+(?=\S)/, '');
    return k;
  }
  const chaveTexto = (s) => semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim();

  // [393,394,395,400] -> "393–395, 400"
  function rotuloSecoes(secoes) {
    const a = (secoes || []).slice().sort((x, y) => x - y); const out = [];
    for (let i = 0; i < a.length; i++) {
      let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
      out.push(j > i ? `${a[i]}–${a[j]}` : String(a[i])); i = j;
    }
    return out.join(', ');
  }

  // ------------------------------------------------------------ locais do TSE
  // Converte o arquivo compacto dados/tse/locais-<ano>.json em objetos de local
  // de votação. O id é estável (código do município + zona + nº do local no TSE).
  function montarLocaisTse(json) {
    if (!json || !Array.isArray(json.l)) return [];
    return json.l.map((r) => {
      const cd = r[0], zona = r[1], nr = r[2], secoes = r[9] || [];
      return { id: `tse-${cd}-${zona}-${nr}`, cd_mun: cd, nr_local: nr, nome: r[3], uf: json.uf || 'PA', municipio: json.mun[cd] || '',
        bairro: r[5] || '', bairro_chave: chaveBairro(r[5]), zona: String(zona).padStart(3, '0'), secao: rotuloSecoes(secoes), secoes,
        n_secoes: secoes.length, endereco: r[4] || '', lat: r[6], lng: r[7], raio_m: 200, eleitores: r[8] || 0,
        origem_tse: true, sem_posicao: r[6] == null };
    });
  }

  // ------------------------------------------------------------ coleções
  const TEMAS = [['saude', 'Saúde'], ['infraestrutura', 'Infraestrutura'], ['educacao', 'Educação'], ['assistencia', 'Assistência social'],
    ['documentacao', 'Documentação'], ['seguranca', 'Segurança'], ['emprego', 'Emprego e renda'], ['outros', 'Outros']];
  const TIPOS_ATIVIDADE = [['reuniao', 'Reunião'], ['visita', 'Visita'], ['evento', 'Evento'], ['caminhada', 'Caminhada'],
    ['panfletagem', 'Panfletagem'], ['ligacao', 'Ligação'], ['outro', 'Outro']];
  const CLASSIFICACOES = [['contato', 'Contato'], ['apoiador', 'Apoiador'], ['lideranca', 'Liderança'], ['voluntario', 'Voluntário'], ['indeciso', 'Indeciso']];
  const ids = (l) => l.map((x) => x[0]);
  // cifra:true => o servidor guarda o campo criptografado (AES-256-GCM).
  const COLECOES = {
    atendimentos: {
      ler: 'colaborador', criar: 'colaborador', editar: 'coordenador', apagar: 'coordenador', proprios: true,
      campos: {
        solicitante: { max: 160, cifra: true, obrig: true }, telefone: { max: 40, cifra: true }, pessoa_id: { max: 60 },
        tema: { opcoes: ids(TEMAS), padrao: 'outros' }, descricao: { max: 4000, cifra: true }, municipio: { max: 120 }, bairro: { max: 120 },
        responsavel_id: { max: 60 }, prazo: { data: true }, status: { opcoes: ['aberto', 'andamento', 'concluido'], padrao: 'aberto' },
        prioridade: { opcoes: ['baixa', 'media', 'alta'], padrao: 'media' }, retorno: { max: 4000, cifra: true },
      },
    },
    atividades: {
      ler: 'colaborador', criar: 'colaborador', editar: 'coordenador', apagar: 'coordenador',
      campos: {
        tipo: { opcoes: ids(TIPOS_ATIVIDADE), padrao: 'reuniao' }, titulo: { max: 160, obrig: true }, data: { data: true, obrig: true }, hora: { max: 5 },
        municipio: { max: 120 }, bairro: { max: 120 }, local: { max: 160 }, participantes: { num: true, min: 0, max: 1000000 },
        descricao: { max: 4000, cifra: true }, responsavel_id: { max: 60 }, status: { opcoes: ['planejada', 'realizada', 'cancelada'], padrao: 'planejada' },
      },
    },
    metas: {
      ler: 'coordenador', criar: 'coordenador', editar: 'coordenador', apagar: 'coordenador',
      campos: {
        nivel: { opcoes: ['municipio', 'bairro', 'local', 'lideranca'], obrig: true }, cd_mun: { num: true, min: 0, max: 99999 }, municipio: { max: 120 },
        bairro: { max: 120 }, bairro_chave: { max: 120 }, local_id: { max: 80 }, local_nome: { max: 200 }, lideranca_id: { max: 60 }, lideranca_nome: { max: 160 },
        meta_votos: { num: true, min: 0, max: 10000000, obrig: true }, ref_votos: { num: true, min: 0, max: 10000000 }, ref_rotulo: { max: 160 }, observacao: { max: 400 },
      },
    },
    enquetes: {
      ler: 'colaborador', criar: 'coordenador', editar: 'coordenador', apagar: 'coordenador',
      campos: { pergunta: { max: 240, obrig: true }, opcoes: { lista: true, min: 2, max: 8, maxItem: 120, obrig: true }, encerrada: { bool: true } },
    },
    links_cadastro: {
      ler: 'coordenador', criar: 'coordenador', editar: 'coordenador', apagar: 'coordenador',
      campos: { titulo: { max: 120, obrig: true }, lideranca_id: { max: 60 }, lideranca_nome: { max: 160 }, municipio: { max: 120 }, ativo: { bool: true, padrao: true } },
    },
  };
  // Valida e limpa o corpo de uma requisição conforme o esquema da coleção.
  function validar(nome, corpo, parcial) {
    const col = COLECOES[nome]; if (!col) return { erro: 'colecao' };
    const out = {}; corpo = corpo || {};
    for (const [k, r] of Object.entries(col.campos)) {
      let v = corpo[k];
      const vazio = v === undefined || v === null || v === '';
      if (vazio) {
        if (parcial) { if (v === '' || v === null) out[k] = r.num ? null : r.bool ? false : r.lista ? [] : ''; continue; }
        if (r.obrig) return { erro: 'obrigatorio', campo: k };
        if (r.padrao !== undefined) out[k] = r.padrao;
        continue;
      }
      if (r.num) {
        v = Number(v); if (!isFinite(v)) return { erro: 'numero', campo: k };
        v = Math.round(v); if (r.min != null && v < r.min) v = r.min; if (r.max != null && v > r.max) v = r.max;
      } else if (r.bool) { v = v === true || v === 'true' || v === 1 || v === '1';
      } else if (r.lista) {
        if (!Array.isArray(v)) return { erro: 'lista', campo: k };
        v = v.map((x) => String(x).trim().slice(0, r.maxItem || 120)).filter(Boolean).slice(0, r.max || 20);
        if (r.min && v.length < r.min) return { erro: 'lista', campo: k };
      } else if (r.data) {
        v = String(v).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { erro: 'data', campo: k };
      } else if (r.opcoes) {
        v = String(v); if (!r.opcoes.includes(v)) return { erro: 'opcao', campo: k };
      } else { v = String(v).slice(0, r.max || 200); }
      out[k] = v;
    }
    return { dados: out };
  }

  // ------------------------------------------------------------ boletim de urna (QR code)
  // Lê o conteúdo do(s) QR code(s) impressos no boletim de urna, no formato
  // público do TSE: pares CHAVE:VALOR separados por espaço; um BU pode ter
  // vários QR ("QRBU:1:3" = parte 1 de 3). Recebe as partes em qualquer ordem.
  const CARGOS = { 1: 'Presidente', 3: 'Governador', 5: 'Senador', 6: 'Deputado Federal', 7: 'Deputado Estadual', 8: 'Deputado Distrital', 11: 'Prefeito', 13: 'Vereador' };
  const CAB_BU = new Set(['QRBU', 'VRQR', 'VRCH']);
  function lerBU(partes) {
    const lidas = {}; let total = 0;
    for (const bruto of (Array.isArray(partes) ? partes : [partes])) {
      const txt = String(bruto || '').replace(/\s+/g, ' ').trim();
      const m = /^QRBU:(\d+):(\d+)\b/.exec(txt);
      if (!m) continue;
      const i = Number(m[1]), t = Number(m[2]);
      if (!t || i < 1 || i > t || t > 20) continue;
      if (total && t !== total) continue; // parte de outro boletim
      total = t; lidas[i] = txt;
    }
    if (!total) return { erro: 'nao_e_bu' };
    const tem = Object.keys(lidas).map(Number).sort((a, b) => a - b);
    if (tem.length < total) return { incompleto: true, tem, total };
    const bu = { cargos: [] }; let cargo = null, idel = null, partido = null;
    const num = (v) => { const n = parseInt(v, 10); return isFinite(n) ? n : 0; };
    for (let i = 1; i <= total; i++) {
      for (const tok of lidas[i].split(' ')) {
        const p = tok.indexOf(':'); if (p <= 0) continue;
        const k = tok.slice(0, p), v = tok.slice(p + 1);
        if (CAB_BU.has(k) || k === 'HASH' || k === 'ASSI') continue;
        if (k === 'IDEL') { idel = v; cargo = null; continue; }
        if (k === 'CARG') { cargo = { cd: num(v), nome: CARGOS[num(v)] || 'Cargo ' + v, idel, votos: {}, legenda: {}, brancos: 0, nulos: 0, nominais: 0, total: 0 }; bu.cargos.push(cargo); partido = null; continue; }
        if (!cargo) { // cabeçalho geral do boletim
          if (k === 'UNFE') bu.uf = v; else if (k === 'MUNI') bu.muni = num(v); else if (k === 'ZONA') bu.zona = num(v);
          else if (k === 'SECA') bu.secao = num(v); else if (k === 'LOCA') bu.local = num(v); else if (k === 'TURN') bu.turno = num(v);
          else if (k === 'APTO') bu.aptos = num(v); else if (k === 'COMP') bu.comparecimento = num(v); else if (k === 'FALT') bu.faltas = num(v);
          else if (k === 'DTPL') bu.data = v; else if (k === 'AGRE') bu.agregadas = v; else if (k === 'ORIG') bu.origem = v;
          continue;
        }
        if (k === 'PART') { partido = v; continue; }
        if (k === 'LEGP') { if (partido) cargo.legenda[partido] = (cargo.legenda[partido] || 0) + num(v); continue; }
        if (k === 'BRAN') { cargo.brancos = num(v); continue; }
        if (k === 'NULO') { cargo.nulos = num(v); continue; }
        if (k === 'NOMI') { cargo.nominais = num(v); continue; }
        if (k === 'TOTC') { cargo.total = num(v); continue; }
        if (/^\d+$/.test(k)) { cargo.votos[k] = (cargo.votos[k] || 0) + num(v); continue; }
      }
    }
    if (!bu.uf || !bu.zona || !bu.secao) return { erro: 'bu_sem_identificacao' };
    bu.turno = bu.turno || 1;
    bu.chave = `${bu.uf}-${bu.muni || 0}-${bu.zona}-${bu.secao}-T${bu.turno}`;
    return { bu };
  }

  return { semAcento, chaveBairro, chaveTexto, rotuloSecoes, montarLocaisTse, COLECOES, validar, TEMAS, TIPOS_ATIVIDADE, CLASSIFICACOES, CARGOS, lerBU };
});
