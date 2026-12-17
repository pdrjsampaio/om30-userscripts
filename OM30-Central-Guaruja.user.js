// ==UserScript==
// @name         OM30 - Central Guarujá (GLPI)
// @namespace    om30
// @version      0.6.0
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Central-Guaruja.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Central-Guaruja.user.js
// @description  GLPI já modificado para a operação Guarujá: Fila na página inicial, tempo parado na lista, respostas prontas e WhatsApp/Teams no chamado
// @match        https://suporte.om30.cloud/*
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @run-at       document-idle
// ==/UserScript==

(function () {
'use strict';

// ===== core.js =====
const CG = {};

CG.H = 3600000;
CG.D = 86400000;

CG.cfg = {
  ENT_GUARUJA: 567,
  ENT_PRODUTOS: 606,
  TAG_TAREFA: '[Guarujá]',
  AUTO_MS: 300000,
  PILULA_MS: 60000,
  POOL: 4,
  PAUSA_MS: 60,
  LIMIARES: {
    email: { ambar: 2 * CG.H, vermelho: 4 * CG.H },
    tarefa: { ambar: 24 * CG.H, vermelho: 72 * CG.H },
    sistema: { ambar: 3 * CG.D, vermelho: 7 * CG.D },
  },
  FORM_NOVA_TAREFA: 23,
};

// ---------- texto ----------
CG.norm = function (s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
};

CG.casa = function (textoNorm, consulta) {
  const termos = CG.norm(consulta).split(' ').filter(Boolean);
  const texto = String(textoNorm == null ? '' : textoNorm);
  return termos.every((t) => texto.includes(t));
};

CG.esc = function (s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

// ---------- datas ----------
CG.parseData = function (s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  let m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  let d, mo, a;
  let hh, mi, ss;
  if (m) {
    d = +m[1]; mo = +m[2]; a = +m[3];
    hh = +(m[4] || 0); mi = +(m[5] || 0); ss = +(m[6] || 0);
  } else {
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
    if (!m) return null;
    a = +m[1]; mo = +m[2]; d = +m[3];
    hh = +(m[4] || 0); mi = +(m[5] || 0); ss = +(m[6] || 0);
  }
  if (hh > 23 || mi > 59 || ss > 59) return null;
  const dt = new Date(a, mo - 1, d, hh, mi, ss, 0);
  if (dt.getFullYear() !== a || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
};

CG.fmtDuracao = function (ms) {
  if (typeof ms !== 'number' || !(ms >= 0) || !isFinite(ms)) return '?';
  const s = Math.floor(ms / 1000);
  if (s < 60) return '<1min';
  const min = Math.floor(s / 60);
  if (min < 60) return min + 'min';
  const h = Math.floor(min / 60);
  if (h < 24) {
    const rm = min % 60;
    return rm ? h + 'h ' + rm + 'min' : h + 'h';
  }
  const dias = Math.floor(h / 24);
  if (dias >= 30) return dias + 'd';
  const rh = h % 24;
  return rh ? dias + 'd ' + rh + 'h' : dias + 'd';
};

CG.fmtData = function (d, agora) {
  const p = (n) => String(n).padStart(2, '0');
  const ref = agora instanceof Date ? agora : new Date();
  let out = p(d.getDate()) + '/' + p(d.getMonth() + 1);
  if (d.getFullYear() !== ref.getFullYear()) out += '/' + d.getFullYear();
  return out + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};

// ---------- DOM ----------
CG.h = function (tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false) continue;
    el.appendChild(typeof f === 'string' || typeof f === 'number' ? document.createTextNode(String(f)) : f);
  }
  return el;
};

CG._cssTexto = '';
CG.css = function (texto) {
  CG._cssTexto += texto + '\n';
  let st = document.getElementById('cg-style');
  if (!st) {
    st = document.createElement('style');
    st.id = 'cg-style';
    (document.head || document.documentElement).appendChild(st);
  }
  st.textContent = CG._cssTexto;
};

CG.toast = function (msg, tipo = 'info') {
  if (!CG._toastCss) {
    CG._toastCss = true;
    CG.css(
      '.cg-toast-area{position:fixed;right:16px;bottom:16px;z-index:2020;display:flex;flex-direction:column;gap:8px;align-items:flex-end;pointer-events:none}' +
        '.cg-toast{background:#2b3440;color:#fff;padding:10px 14px;border-radius:6px;font:14px/1.3 sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3);max-width:360px;pointer-events:auto}' +
        '.cg-toast-ok{background:#1e7a3c}.cg-toast-erro{background:#b3261e}'
    );
  }
  let area = document.querySelector('.cg-toast-area');
  if (!area) {
    area = CG.h('div', { class: 'cg-toast-area' });
    document.body.appendChild(area);
  }
  const t = CG.h('div', { class: 'cg-toast cg-toast-' + tipo, role: 'status' }, String(msg));
  area.appendChild(t);
  setTimeout(() => {
    t.remove();
    if (!area.childNodes.length) area.remove();
  }, 4000);
  return t;
};

// ---------- storage ----------
CG.store = {
  get(k, padrao) {
    try {
      let bruto;
      if (typeof GM_getValue === 'function') {
        bruto = GM_getValue(k, undefined);
      } else {
        bruto = localStorage.getItem('cg:' + k);
      }
      if (bruto === undefined || bruto === null) return padrao;
      return typeof bruto === 'string' ? JSON.parse(bruto) : bruto;
    } catch (e) {
      return padrao;
    }
  },
  set(k, v) {
    const json = JSON.stringify(v);
    if (typeof GM_setValue === 'function') GM_setValue(k, json);
    else localStorage.setItem('cg:' + k, json);
  },
  del(k) {
    if (typeof GM_deleteValue === 'function') GM_deleteValue(k);
    else localStorage.removeItem('cg:' + k);
  },
};

// ---------- async ----------
CG.sleep = function (ms) {
  return new Promise((r) => setTimeout(r, ms));
};

CG.pool = async function (itens, n, fn, pausaMs = 0) {
  const lista = Array.from(itens);
  const res = new Array(lista.length);
  let prox = 0;
  const trabalhador = async () => {
    while (prox < lista.length) {
      const i = prox++;
      if (pausaMs > 0) await CG.sleep(pausaMs);
      try {
        res[i] = await fn(lista[i], i);
      } catch (e) {
        res[i] = { erro: e && e.message ? e.message : String(e) };
      }
    }
  };
  const k = Math.max(1, Math.min(n || 1, lista.length));
  const ws = [];
  for (let j = 0; j < k; j++) ws.push(trabalhador());
  await Promise.all(ws);
  return res;
};

CG._fila = Promise.resolve();
CG.mutex = function (fn) {
  const r = CG._fila.then(() => fn());
  CG._fila = r.then(() => {}, () => {});
  return r;
};

// ===== glpi.js =====
// glpi.js — acesso ao GLPI (só leitura). Contratos: docs/SPEC.md § glpi.js
// Só definições; nada executa no carregamento. Nenhum POST, nenhum clique.
// O bloco { } evita colisão de nomes com os outros módulos (todos ficam no mesmo escopo no build).
{
  const G = (CG.glpi = {});

  G.MSG_SESSAO = 'Sua sessão do GLPI expirou. Entre de novo e clique em Atualizar.';
  G.MSG_LISTA = 'O GLPI não devolveu a lista. Tente de novo.';
  // cg.tl3: cada entrada guarda também o "ultimo" (quem escreveu por último). Entradas sem ele não valem.
  G.CHAVE_TL = 'cg.tl3';
  G.CHAVES_ANTIGAS = ['cg.tl', 'cg.tl2'];
  G.IDADE_MAX_CACHE = 15 * 86400000;

  // ---------- CSV (puro) ----------
  // Separador ';', aspas, "" dentro de aspas, quebra de linha dentro de aspas, \r\n, BOM.
  // Linhas totalmente vazias são ignoradas. Cada linha do GLPI termina em ';', então a
  // última célula vem vazia (quem usa decide; linhasParaObjetos ignora).
  G.csvParse = function (texto) {
    let s = String(texto == null ? '' : texto);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    const linhas = [];
    let linha = [];
    let cel = '';
    let aspas = false;
    const fechaLinha = () => {
      linha.push(cel);
      cel = '';
      if (!(linha.length === 1 && linha[0] === '')) linhas.push(linha);
      linha = [];
    };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (aspas) {
        if (c === '"') {
          if (s[i + 1] === '"') {
            cel += '"';
            i++;
          } else {
            aspas = false;
          }
        } else {
          cel += c;
        }
        continue;
      }
      if (c === '"' && cel === '') {
        aspas = true;
      } else if (c === ';') {
        linha.push(cel);
        cel = '';
      } else if (c === '\n') {
        fechaLinha();
      } else if (c === '\r') {
        if (s[i + 1] === '\n') i++;
        fechaLinha();
      } else {
        cel += c;
      }
    }
    if (cel !== '' || linha.length > 0) fechaLinha();
    return linhas;
  };

  G.idNum = function (s) {
    const d = String(s == null ? '' : s).replace(/\D+/g, '');
    return d ? Number(d) : null;
  };

  // matriz[0] = cabeçalhos. Cabeçalho vazio é ignorado; repetido ganha " (2)", " (3)".
  // Só entram linhas com ID numérico na coluna "ID". Sem coluna "ID": nenhuma linha.
  G.linhasParaObjetos = function (matriz) {
    if (!Array.isArray(matriz) || matriz.length === 0) return { cabecalhos: [], linhas: [] };
    const vistos = new Map();
    const colunas = [];
    matriz[0].forEach((h, idx) => {
      const base = String(h == null ? '' : h).trim();
      if (!base) return;
      const n = (vistos.get(base) || 0) + 1;
      vistos.set(base, n);
      colunas.push({ idx, nome: n === 1 ? base : base + ' (' + n + ')' });
    });
    const cabecalhos = colunas.map((c) => c.nome);
    const colId = colunas.find((c) => CG.norm(c.nome) === 'id');
    const linhas = [];
    if (!colId) return { cabecalhos, linhas };
    for (let r = 1; r < matriz.length; r++) {
      const row = matriz[r];
      if (G.idNum(row[colId.idx]) == null) continue;
      const obj = {};
      for (const c of colunas) obj[c.nome] = row[c.idx] == null ? '' : String(row[c.idx]);
      linhas.push(obj);
    }
    return { cabecalhos, linhas };
  };

  // 1ª coluna com cabeçalho IGUAL (via CG.norm) a um dos nomes; senão a 1ª que CONTÉM; senão ''.
  G.col = function (linha, ...nomes) {
    if (!linha) return '';
    const alvos = nomes.map((n) => CG.norm(n)).filter(Boolean);
    if (!alvos.length) return '';
    const chaves = Object.keys(linha).map((k) => [k, CG.norm(k)]);
    const igual = chaves.find(([, n]) => alvos.includes(n));
    if (igual) return linha[igual[0]];
    const contem = chaves.find(([, n]) => alvos.some((a) => n.includes(a)));
    return contem ? linha[contem[0]] : '';
  };

  // ---------- query de busca (puro) ----------
  // criterio = {link, field, searchtype, value} ou {link, criteria:[...]}
  G.montarQuery = function (criterios, opcoes) {
    const q = new URLSearchParams();
    const nivel = (lista, prefixo) => {
      (lista || []).forEach((c, i) => {
        const p = prefixo + '[' + i + ']';
        q.append(p + '[link]', c.link || 'AND');
        if (Array.isArray(c.criteria)) {
          nivel(c.criteria, p + '[criteria]');
        } else {
          q.append(p + '[field]', String(c.field));
          q.append(p + '[searchtype]', c.searchtype || 'contains');
          q.append(p + '[value]', c.value == null ? '' : String(c.value));
        }
      });
    };
    nivel(criterios, 'criteria');
    const op = opcoes || {};
    const lista = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
    lista(op.sort).forEach((s) => q.append('sort[]', String(s)));
    lista(op.order).forEach((o) => q.append('order[]', String(o)));
    return q;
  };

  // ---------- respostas do servidor (puro) ----------
  G._ehLogin = function (texto, url) {
    const t = String(texto == null ? '' : texto);
    if (/name\s*=\s*["']login_name["']/.test(t)) return true;
    if (url && /login\.php/.test(String(url))) return true;
    // "login.php" no texto só vale em páginas curtas (a tela de login); páginas grandes são o chamado.
    return t.length < 50000 && /login\.php/.test(t);
  };

  // Devolve o texto do CSV ('' = sem resultado) ou lança o erro certo.
  G._csvOuErro = function (texto, contentType) {
    const t = String(texto == null ? '' : texto);
    if (t.trim() === '') return '';
    if (/text\/csv/i.test(String(contentType || ''))) return t;
    if (G._ehLogin(t)) throw new Error(G.MSG_SESSAO);
    throw new Error(G.MSG_LISTA);
  };

  // ---------- rede ----------
  G._get = async function (url, ajax) {
    const opts = { method: 'GET', credentials: 'same-origin', cache: 'no-store' };
    if (ajax) opts.headers = { 'X-Requested-With': 'XMLHttpRequest' };
    const res = await fetch(url, opts);
    const texto = await res.text();
    return { res, texto };
  };

  // ---------- busca salva do usuário (preservar / restaurar) ----------
  // Junta os campos do formulário com a ordenação. Se há ordenação lida do cabeçalho da
  // tabela, ela vale; senão mantém a do formulário. Tira token, página inicial e reset.
  G._montarEstado = function (camposForm, ordens) {
    const fora = /^(_glpi_csrf_token|start|reset)$/;
    const ehOrdem = /^(sort|order)(\[\])?$/;
    const campos = (camposForm || []).filter(([k, v]) => k && typeof v === 'string' && !fora.test(k));
    const ordemForm = campos.filter(([k]) => ehOrdem.test(k));
    const resto = campos.filter(([k]) => !ehOrdem.test(k));
    const ordemTh = [];
    (ordens || []).forEach(([id, valor]) => {
      ordemTh.push(['sort[]', String(id)]);
      ordemTh.push(['order[]', String(valor)]);
    });
    return resto.concat(ordemTh.length ? ordemTh : ordemForm);
  };

  G._urlRestaurar = function (pares) {
    const q = new URLSearchParams();
    (pares || []).forEach(([k, v]) => q.append(k, v));
    q.append('reset', 'reset');
    return '/front/ticket.php?' + q.toString();
  };

  G._lerBusca = async function () {
    const { res, texto } = await G._get('/front/ticket.php');
    if (G._ehLogin(texto, res.url) && !/searchformticket/.test(texto)) throw new Error(G.MSG_SESSAO);
    if (!res.ok) throw new Error('Não consegui ler a sua busca da lista de chamados. Nada foi alterado.');
    const doc = new DOMParser().parseFromString(texto, 'text/html');
    const form = doc.querySelector('form[name="searchformticket"]');
    if (!form) throw new Error('Não consegui ler a sua busca da lista de chamados. Nada foi alterado.');
    const campos = Array.from(new FormData(form).entries());
    const ordens = [];
    doc.querySelectorAll('th[data-searchopt-id][data-sort-order]').forEach((th) => {
      const v = (th.getAttribute('data-sort-order') || '').toUpperCase();
      if (v === 'ASC' || v === 'DESC') ordens.push([th.getAttribute('data-searchopt-id'), v]);
    });
    return G._montarEstado(campos, ordens);
  };

  G._restaurarBusca = async function (pares) {
    const { res } = await G._get(G._urlRestaurar(pares));
    if (!res.ok) throw new Error('restaurar');
  };

  // Lê a busca do usuário, roda fn e restaura a busca no finally. Se a leitura falhar, fn não roda.
  // Se fn funcionar mas a restauração falhar, lança erro (o usuário precisa saber); se fn já
  // falhou, o erro de fn é o que sobe.
  G.preservarBusca = function (fn) {
    return CG.mutex(async () => {
      const estado = await G._lerBusca();
      let ok = false;
      try {
        const r = await fn();
        ok = true;
        return r;
      } finally {
        try {
          await G._restaurarBusca(estado);
        } catch (e) {
          if (ok) throw new Error('Não consegui devolver a sua busca da lista de chamados. Abra a lista e refaça a busca.');
        }
      }
    });
  };

  // Uma exportação (sem preservar a busca: quem chama já está dentro de preservarBusca).
  G._exportar = async function (criterios, opcoes) {
    const url =
      '/front/report.dynamic.php?item_type=Ticket&display_type=-3&is_deleted=0&reset=reset&' +
      G.montarQuery(criterios, opcoes).toString();
    const { res, texto } = await G._get(url);
    if (!res.ok) {
      if (G._ehLogin(texto, res.url)) throw new Error(G.MSG_SESSAO);
      throw new Error(G.MSG_LISTA);
    }
    const csv = G._csvOuErro(texto, res.headers.get('content-type'));
    if (csv === '') return { cabecalhos: [], linhas: [] };
    const r = G.linhasParaObjetos(G.csvParse(csv));
    if (r.cabecalhos.length && !r.cabecalhos.some((h) => CG.norm(h) === 'id')) throw new Error(G.MSG_LISTA);
    return r;
  };

  G.buscar = function (criterios, opcoes) {
    return G.preservarBusca(() => G._exportar(criterios, opcoes));
  };

  // Várias buscas de uma vez, com a busca do usuário lida e restaurada UMA vez só.
  // lista = [{criterios, opcoes, opcional?}]. Devolve um resultado por item, na mesma ordem, no
  // formato de G.buscar ({cabecalhos, linhas}). Erro numa busca derruba todas (a busca do usuário
  // é restaurada do mesmo jeito) — exceto itens "opcional": se falharem, o resultado fica null.
  // aoChegar(indice, resultado) (opcional) roda logo depois de cada exportação, antes da próxima e
  // da restauração; erro dele é engolido (nunca impede as outras buscas nem a restauração).
  G.buscarVarias = function (lista, aoChegar) {
    const itens = Array.isArray(lista) ? lista : [];
    if (!itens.length) return Promise.resolve([]);
    const avisar = (i, r) => {
      if (typeof aoChegar !== 'function') return;
      try {
        const ret = aoChegar(i, r);
        if (ret && typeof ret.then === 'function') ret.then(null, () => {});
      } catch (e) {
        /* quem chama cuida do próprio erro */
      }
    };
    return G.preservarBusca(async () => {
      const out = [];
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i];
        try {
          out.push(await G._exportar(it.criterios, it.opcoes));
        } catch (e) {
          if (!it.opcional) throw e;
          out.push(null);
        }
        avisar(i, out[i]);
      }
      return out;
    });
  };

  // ---------- linha do tempo ----------
  // Selo da solução: "Aceitou em dd-mm-yyyy HH:MM por <nome>" / "Recusado em ...".
  // Só a data é usada; o nome nunca é lido nem guardado.
  G._dataDoSelo = function (texto) {
    const m = /^(recusad[oa]|aceit(?:ou|ad[oa])) em (\d{1,2}[-/]\d{1,2}[-/]\d{4} \d{1,2}:\d{2})/.exec(CG.norm(texto));
    if (!m) return null;
    const d = CG.parseData(m[2]);
    if (!d) return null;
    return { tipo: m[1].startsWith('recus') ? 'recusa' : 'aceite', t: d.getTime() };
  };

  G._TIPOS = { ITILContent: 'abertura', ITILFollowup: 'acompanhamento', ITILSolution: 'solucao' };

  // Lado do item. `autor` = nome já normalizado (ou ''), usado só aqui: nunca sai da função.
  // Tarefa: autor só nos requerentes → solicitante; só nos técnicos → equipe.
  // Todos os outros casos: classe ms-auto do próprio item → equipe.
  G._lado = function (tipo, msAuto, autor, ctx) {
    if (tipo === 'abertura') return 'solicitante';
    if (ctx && ctx.tipo === 'tarefa' && autor) {
      const noReq = Array.isArray(ctx.requerentes) && ctx.requerentes.includes(autor);
      const noTec = Array.isArray(ctx.tecnicos) && ctx.tecnicos.includes(autor);
      if (noReq && !noTec) return 'solicitante';
      if (noTec && !noReq) return 'equipe';
    }
    return msAuto ? 'equipe' : 'solicitante';
  };

  // Põe "ultimo" no resultado (propriedade que não aparece em JSON nem em comparações do array).
  G._comUltimo = function (itens, ultimo) {
    Object.defineProperty(itens, 'ultimo', { value: ultimo || null, enumerable: false, writable: true, configurable: true });
    return itens;
  };

  // Resultado: lista [{tipo, lado, t}] (do mais antigo ao mais novo) + propriedade `ultimo`:
  // {autor, lado, data, tipo} do último item que o radar considera (aceite fica de fora), ou null.
  // `autor` é o nome de exibição do GLPI (vazio quando não há: ex. recusa). Nunca o texto da mensagem.
  G.parseTimeline = function (doc, ctx) {
    const out = [];
    const tarefa = !!(ctx && ctx.tipo === 'tarefa');
    let ordem = 0;
    doc.querySelectorAll('.timeline-item').forEach((el) => {
      if (el.closest('[id^="new-"]')) return;
      if (el.classList.contains('Log')) return;
      let tipo = null;
      for (const cls of Object.keys(G._TIPOS)) {
        if (el.classList.contains(cls)) {
          tipo = G._TIPOS[cls];
          break;
        }
      }
      if (!tipo) return;
      if (!tarefa && el.querySelector('.ti-lock, .fa-lock')) return;
      let t = null;
      const cab = el.querySelector('.timeline-header');
      if (cab) {
        for (const e of cab.querySelectorAll('[title], [data-bs-original-title]')) {
          const d = CG.parseData(e.getAttribute('title')) || CG.parseData(e.getAttribute('data-bs-original-title'));
          if (d) {
            t = d.getTime();
            break;
          }
        }
      }
      if (t == null) return;
      // 1º span de usuário do "Criado em … por <autor>" (o 2º é quem editou por último; o id é aleatório).
      const spanAutor = el.querySelector('.timeline-header .creator span[id^="user_"]');
      const nomeAutor = spanAutor ? String(spanAutor.textContent).replace(/\s+/g, ' ').trim() : '';
      const autor = tarefa ? CG.norm(nomeAutor) : '';
      const lado = G._lado(tipo, el.classList.contains('ms-auto'), autor, ctx);
      out.push({ tipo, lado, t, a: nomeAutor, _o: ordem++ });
      if (tipo === 'solucao') {
        for (const b of el.querySelectorAll('.timeline-badges .badge')) {
          const s = G._dataDoSelo(b.textContent);
          if (s) {
            out.push({ tipo: s.tipo, lado: 'solicitante', t: s.t, a: '', _o: ordem++ });
            break;
          }
        }
      }
    });
    out.sort((a, b) => a.t - b.t || a._o - b._o);
    const considerados = out.filter((i) => i.tipo !== 'aceite');
    const u = considerados[considerados.length - 1];
    return G._comUltimo(
      out.map((i) => ({ tipo: i.tipo, lado: i.lado, t: i.t })),
      u ? { autor: u.a, lado: u.lado, data: u.t, tipo: u.tipo } : null
    );
  };

  G.lerTimeline = async function (id, ctx) {
    const n = G.idNum(id);
    const url =
      '/ajax/common.tabs.php?_target=/front/ticket.form.php&_itemtype=Ticket&_glpi_tab=Ticket%24main&id=' + n;
    const { res, texto } = await G._get(url, true);
    if (!res.ok) throw new Error('Falha ao ler o chamado #' + n);
    if (texto.length === 0) throw new Error('sem acesso');
    if (G._ehLogin(texto, res.url)) throw new Error(G.MSG_SESSAO);
    const doc = new DOMParser().parseFromString(texto, 'text/html');
    return G.parseTimeline(doc, ctx);
  };

  // ---------- cache da linha do tempo (cg.tl2) ----------
  // Assinatura curta (hash) do ctx: o lado depende dos nomes do ctx, então ctx diferente = reler. Nenhum nome é guardado.
  G._assinatura = function (ctx) {
    if (!ctx) return '';
    const l = (a) => (Array.isArray(a) ? a.slice().sort() : []);
    const s = JSON.stringify([ctx.tipo || '', l(ctx.requerentes), l(ctx.tecnicos)]);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  G._marca = (mod, ctx) => (mod == null || String(mod) === '' ? '' : String(mod) + (ctx ? '#' + G._assinatura(ctx) : ''));

  // Tudo o que está no cache (leitura única; passe em cacheLer para não reler o storage a cada item).
  G.cacheTodos = () => CG.store.get(G.CHAVE_TL, {}) || {};

  // Leitura síncrona do cache: devolve os itens (com `ultimo`) se estão guardados para esse mod/ctx; senão null.
  // Entrada sem o campo "ultimo" (formato velho) não vale.
  G.cacheLer = function (id, mod, ctx, todos) {
    const marca = G._marca(mod, ctx);
    if (!marca) return null;
    const c = (todos || G.cacheTodos())[String(G.idNum(id))];
    if (!c || c.mod !== marca || !Array.isArray(c.itens) || !Object.prototype.hasOwnProperty.call(c, 'ultimo')) return null;
    return G._comUltimo(c.itens, c.ultimo);
  };

  // Guarda {tipo, lado, t} e o "ultimo" {autor, lado, data, tipo}: nome de usuário sim, texto de mensagem nunca.
  // Leitura-modificação-gravação síncrona depois do await.
  G.timelineCache = async function (id, mod, ctx) {
    const chave = String(G.idNum(id));
    const marca = G._marca(mod, ctx);
    const guardado = G.cacheLer(id, mod, ctx);
    if (guardado) return guardado;
    const lido = await G.lerTimeline(id, ctx);
    const itens = lido.map((i) => ({ tipo: i.tipo, lado: i.lado, t: i.t }));
    const u = lido.ultimo;
    const ultimo = u ? { autor: String(u.autor == null ? '' : u.autor), lado: u.lado, data: u.data, tipo: u.tipo } : null;
    const todos = CG.store.get(G.CHAVE_TL, {}) || {};
    todos[chave] = { mod: marca, itens, ultimo, salvo: Date.now() };
    CG.store.set(G.CHAVE_TL, todos);
    return G._comUltimo(itens, ultimo);
  };

  // Remove do cache o que não está em idsAtuais ou foi salvo há mais de 15 dias. Devolve quantos saíram.
  G.podarCache = function (idsAtuais) {
    // As chaves antigas (cg.tl, cg.tl2) valem outro formato/regra: somem de vez.
    for (const k of G.CHAVES_ANTIGAS) CG.store.del(k);
    const vivos = new Set((idsAtuais || []).map((i) => String(G.idNum(i))));
    const todos = CG.store.get(G.CHAVE_TL, {}) || {};
    const limite = Date.now() - G.IDADE_MAX_CACHE;
    let removidos = 0;
    for (const k of Object.keys(todos)) {
      const e = todos[k];
      if (!vivos.has(k) || !e || typeof e.salvo !== 'number' || e.salvo < limite) {
        delete todos[k];
        removidos++;
      }
    }
    if (removidos) CG.store.set(G.CHAVE_TL, todos);
    return removidos;
  };

  // ---------- entidade ativa ----------
  G.entidade = {};

  // O botão do usuário traz perfil, entidade e as iniciais do avatar no fim ("... (estrutura completa) SF"):
  // procura o modo em qualquer ponto do texto, não só no fim.
  G._modoDoRotulo = function (texto) {
    const n = CG.norm(texto);
    if (n.includes('(estrutura completa)')) return 'todas';
    if (n.includes('(estrutura de arvore)')) return 'arvore';
    return 'so';
  };

  // 1º nó (em profundidade) com selected verdadeiro (true ou "true"); null se nenhum.
  G._noSelecionado = function (arvore) {
    const lista = Array.isArray(arvore) ? arvore : arvore ? [arvore] : [];
    for (const no of lista) {
      if (!no) continue;
      if (no.selected === true || no.selected === 'true') return no;
      const filho = G._noSelecionado(no.children);
      if (filho) return filho;
    }
    return null;
  };

  // title do nó é HTML: tira tags, decodifica entidades, colapsa espaços, remove "OM30 > ".
  G._nomeDoNo = function (no) {
    let s = String((no && no.title) || '').replace(/<[^>]*>/g, '');
    s = s
      .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(Number(d)))
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&nbsp;/g, ' ')
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
    return s.replace(/\s+/g, ' ').trim().replace(/^OM30\s*>\s*/i, '');
  };

  // opcoes.doc: página já aberta (a inicial), de onde ler o rótulo do usuário sem buscar
  // /front/central.php de novo. Sem doc (ou sem o rótulo nele), busca a página inicial.
  G.entidade.ler = async function (opcoes) {
    const a = await G._get('/ajax/entitytreesons.php', true);
    if (G._ehLogin(a.texto, a.res.url)) throw new Error(G.MSG_SESSAO);
    let arvore;
    try {
      arvore = JSON.parse(a.texto);
    } catch (e) {
      throw new Error('Não consegui ler a entidade do GLPI.');
    }
    if (!a.res.ok) throw new Error('Não consegui ler a entidade do GLPI.');
    const no = G._noSelecionado(arvore);
    const aberto = opcoes && opcoes.doc;
    let rotulo = aberto && typeof aberto.querySelector === 'function' ? aberto.querySelector('.user-menu-dropdown-toggle') : null;
    if (!rotulo) {
      const b = await G._get('/front/central.php');
      if (G._ehLogin(b.texto, b.res.url) && !/user-menu-dropdown-toggle/.test(b.texto)) throw new Error(G.MSG_SESSAO);
      rotulo = new DOMParser().parseFromString(b.texto, 'text/html').querySelector('.user-menu-dropdown-toggle');
    }
    const chave = no ? Number(no.key) : null;
    return {
      id: no ? (Number.isFinite(chave) ? chave : no.key) : null,
      modo: G._modoDoRotulo(rotulo ? rotulo.textContent : ''),
      nome: no ? G._nomeDoNo(no) : '',
    };
  };

  // Só chamada por clique do usuário. Devolve true se, relendo, a entidade ficou como pedido.
  G.entidade.trocar = function (alvo) {
    return CG.mutex(async () => {
      const modo = alvo && alvo.modo;
      const id = Number(alvo && alvo.id);
      let url;
      if (modo === 'todas') url = '/front/central.php?active_entity=all';
      else if (!Number.isFinite(id)) return false;
      else if (modo === 'arvore') url = '/front/central.php?active_entity=' + id + '&is_recursive=1';
      else url = '/front/central.php?active_entity=' + id;
      const { res, texto } = await G._get(url);
      if (!res.ok) {
        if (G._ehLogin(texto, res.url)) throw new Error(G.MSG_SESSAO);
        return false;
      }
      const novo = await G.entidade.ler();
      if (modo === 'todas') return novo.modo === 'todas';
      return Number(novo.id) === id && novo.modo === modo;
    });
  };
}

// ===== radar.js =====
// radar.js — lógica pura do radar de espera (sem DOM, sem rede, sem storage). Ver docs/SPEC.md.

CG.radar = {
  // ---------- apoio interno ----------

  // Mesmo contrato de CG.glpi.col: 1º cabeçalho igual (via CG.norm) a um dos nomes;
  // senão o 1º que contém; senão ''. Cópia local para não depender de glpi.js.
  _col(linha, ...nomes) {
    if (!linha || typeof linha !== 'object') return '';
    const chaves = Object.keys(linha);
    const alvo = nomes.map((n) => CG.norm(n));
    const norms = chaves.map((k) => CG.norm(k));
    for (const a of alvo) {
      const i = norms.indexOf(a);
      if (i >= 0) return linha[chaves[i]] == null ? '' : String(linha[chaves[i]]);
    }
    for (const a of alvo) {
      if (!a) continue;
      const i = norms.findIndex((k) => k.includes(a));
      if (i >= 0) return linha[chaves[i]] == null ? '' : String(linha[chaves[i]]);
    }
    return '';
  },

  _ultimoTrecho(s) {
    const partes = String(s == null ? '' : s).split('>');
    return partes[partes.length - 1].trim();
  },

  _decodificar(s) {
    return s
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#(\d+);/g, (m, n) => {
        const c = Number(n);
        return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
      })
      .replace(/&amp;/gi, '&');
  },

  _tirarTags(s) {
    return s
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\/\s*(p|div|li|tr|h[1-6]|ul|ol|table|blockquote)\s*>/gi, '\n')
      .replace(/<[^>]*>/g, '');
  },

  // Descrição → 1ª linha não vazia, sem tags, entidades decodificadas, máx 160.
  _resumo(html) {
    let t = CG.radar._decodificar(CG.radar._tirarTags(String(html == null ? '' : html)));
    // Descrição vinda com tags escapadas (&lt;p&gt;…): depois de decodificar, aparecem tags.
    if (/<\/?[a-z][^>]*>/i.test(t)) t = CG.radar._tirarTags(t);
    t = t.replace(/\u00a0/g, ' ');
    const linhas = t
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!linhas.length) return '';
    const R = CG.radar;
    // Tarefa do formulário: o que importa é o campo "DESCRIÇÃO" (na mesma linha ou nas seguintes).
    const iDesc = linhas.findIndex((l) => /^\d+\)\s*descri[cç][aã]o\s*:/i.test(l));
    if (iDesc >= 0) {
      const mesma = linhas[iDesc].replace(/^\d+\)\s*descri[cç][aã]o\s*:\s*/i, '');
      if (mesma) return mesma.slice(0, 160);
      const prox = linhas.slice(iDesc + 1).find((l) => !/^\d+\)\s*[^:]{1,60}:/.test(l));
      if (prox) return prox.slice(0, 160);
    }
    // E-mail: pula saudação ("Bom dia!", "Prezados(as),", "Fulana, boa tarde") e cabeçalhos curtos.
    const util = linhas.find((l) => !R._ehSaudacao(l));
    return (util || linhas[0]).slice(0, 160);
  },

  // Linha curta que é só saudação/vocativo: não serve de resumo.
  _ehSaudacao(linha) {
    const n = CG.norm(linha);
    if (n.length > 45) return false;
    // tirando a saudação, sobra no máximo um nome ("Fulana, bom dia", "Olá, equipe")
    const sauda = /\b(bom dia|boa tarde|boa noite|ola|oi|prezad[oa]s?(\(as\))?|caro|cara|caros|senhores|senhoras|a quem possa interessar)\b/g;
    if (sauda.test(n)) {
      const resto = n.replace(sauda, ' ').replace(/[^a-z0-9 ]+/g, ' ').trim();
      return !resto || resto.split(/\s+/).length <= 2;
    }
    if (/^dados do formulario$|^solicitacao de suporte$/.test(n)) return true;
    return n.length <= 25 && /[,:!]$/.test(n);
  },

  // Descrição inteira em texto (dica ao passar o mouse; só na memória): sem tags, máx 3000.
  _descricao(html) {
    const R = CG.radar;
    let t = R._decodificar(R._tirarTags(String(html == null ? '' : html)));
    if (/<\/?[a-z][^>]*>/i.test(t)) t = R._tirarTags(t);
    t = t
      .replace(/\u00a0/g, ' ')
      .split(/\r?\n/)
      .map((l) => l.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return t.length > 3000 ? t.slice(0, 3000).trimEnd() + '…' : t;
  },

  _statusNum(txt) {
    const n = CG.norm(txt);
    const mapa = {
      'novo': 1,
      'em atendimento (atribuido)': 2,
      'em atendimento (planejado)': 3,
      'pendente': 4,
      'solucionado': 5,
      'fechado': 6,
    };
    return mapa[n] || 0;
  },

  _ms(agora) {
    if (agora instanceof Date) return agora.getTime();
    return Number(agora);
  },

  _forcar(campos) {
    return campos.map((f) => ({ link: 'AND', field: f, searchtype: 'contains', value: '' }));
  },

  // ---------- consultas ----------

  consultas(agora) {
    const R = CG.radar;
    return {
      emails: [
        { link: 'AND', field: 80, searchtype: 'equals', value: CG.cfg.ENT_GUARUJA },
        { link: 'AND', field: 12, searchtype: 'equals', value: 'notold' },
        ...R._forcar([1, 12, 15, 19, 83, 4, 5, 8, 7, 9, 159, 82, 21]),
      ],
      tarefas: [
        { link: 'AND', field: 80, searchtype: 'under', value: CG.cfg.ENT_PRODUTOS },
        { link: 'AND', field: 1, searchtype: 'contains', value: CG.cfg.TAG_TAREFA },
        { link: 'AND', field: 12, searchtype: 'equals', value: 'notclosed' },
        ...R._forcar([1, 12, 15, 19, 83, 4, 5, 8, 7, 76672, 76674, 76675, 21]),
      ],
    };
  },

  // Fechados dos últimos 2 anos. Cada palavra precisa aparecer (no título ou na descrição), em qualquer ordem.
  HIST_DIAS: 730,
  palavrasBusca(q) {
    const ps = String(q == null ? '' : q).trim().split(/\s+/).filter(Boolean);
    return ps.length ? ps.slice(0, 5) : [''];
  },
  consultaHistorico(q, agora) {
    const p = (n) => String(n).padStart(2, '0');
    const ref = new Date(CG.radar._ms(agora) - CG.radar.HIST_DIAS * CG.D);
    const data = ref.getFullYear() + '-' + p(ref.getMonth() + 1) + '-' + p(ref.getDate()) + ' 00:00:00';
    const palavras = CG.radar.palavrasBusca(q);
    return [
      {
        link: 'AND',
        criteria: [
          { link: 'AND', field: 80, searchtype: 'equals', value: CG.cfg.ENT_GUARUJA },
          {
            link: 'OR',
            criteria: [
              { link: 'AND', field: 80, searchtype: 'under', value: CG.cfg.ENT_PRODUTOS },
              { link: 'AND', field: 1, searchtype: 'contains', value: CG.cfg.TAG_TAREFA },
            ],
          },
        ],
      },
      ...palavras.map((w) => ({
        link: 'AND',
        criteria: [
          { link: 'AND', field: 1, searchtype: 'contains', value: w },
          { link: 'OR', field: 21, searchtype: 'contains', value: w },
        ],
      })),
      { link: 'AND', field: 12, searchtype: 'equals', value: 'old' },
      { link: 'AND', field: 15, searchtype: 'morethan', value: data },
      ...CG.radar._forcar([1, 12, 15, 19, 83, 7, 76672, 76675, 21]),
    ];
  },

  // ---------- normalizar ----------

  normalizar(linha, tipo) {
    const R = CG.radar;
    const c = (...n) => R._col(linha, ...n);
    const idTxt = c('ID').replace(/\D/g, '');
    const id = idTxt ? Number(idTxt) : null;
    const statusTxt = c('Status');
    const item = {
      tipo: tipo === 'tarefa' ? 'tarefa' : 'email',
      id,
      titulo: c('Título').trim(),
      status: R._statusNum(statusTxt),
      statusTxt: statusTxt.trim(),
      unidade: R._ultimoTrecho(c('Localização')),
      categoria: R._ultimoTrecho(c('Categoria')),
      modulo: c('Plug-ins - CamposPersonalizados - Módulo', 'Módulo').trim(),
      statusOm30: c('Plug-ins - CamposPersonalizados - Status-Om30', 'Status-Om30').trim(),
      tipoAtividade: c('Plug-ins - CamposPersonalizados - Tipo de Atividade', 'Tipo de Atividade').trim(),
      tecnico: c('Atribuído - Técnico').trim(),
      grupo: c('Atribuído - Grupo técnico').trim(),
      requerente: c('Requerente - Requerente', 'Requerente').trim(),
      origem: c('Origem da requisição').trim(),
      abertura: CG.parseData(c('Data de abertura').trim()),
      mod: c('Última atualização'),
      prazoVencido:
        CG.norm(c('Tempo para adquirir excedido')) === 'sim' ||
        CG.norm(c('Tempo para resolver excedido')) === 'sim',
      resumo: R._resumo(c('Descrição')),
      descricao: R._descricao(c('Descrição')),
    };
    item.busca = CG.norm(
      [
        item.id,
        item.titulo,
        item.unidade,
        item.categoria,
        item.modulo,
        item.statusTxt,
        item.statusOm30,
        item.tecnico,
        item.grupo,
        item.requerente,
        item.descricao || item.resumo, // busca na descrição inteira (só na memória)
      ]
        .map((x) => (x == null ? '' : x))
        .join(' ')
    );
    return item;
  },

  // ---------- avaliar ----------

  avaliar(item, itens, agora) {
    const ag = CG.radar._ms(agora);
    const ehTarefa = item.tipo === 'tarefa';
    const nosso = ehTarefa ? 'solicitante' : 'equipe';
    const tiposOk = ['abertura', 'acompanhamento', 'solucao', 'recusa'];

    const tl = (Array.isArray(itens) ? itens : [])
      .filter((i) => i && tiposOk.includes(i.tipo) && typeof i.t === 'number' && isFinite(i.t))
      .map((i, k) => ({ tipo: i.tipo, lado: i.lado, t: i.t, k }))
      .sort((a, b) => a.t - b.t || a.k - b.k);

    let espera = 'sem-dados';
    let desdeT = null;
    let seguidas = 0;

    if (tl.length) {
      const ult = tl[tl.length - 1];
      const ladoUlt = ult.lado === nosso;
      // sequência final de itens do mesmo lado do último
      let ini = tl.length - 1;
      while (ini > 0 && (tl[ini - 1].lado === nosso) === ladoUlt) ini--;
      seguidas = tl.length - ini;
      desdeT = tl[ini].t;
      espera = ladoUlt ? (ehTarefa ? 'sistema' : 'unidade') : 'nos';
    }

    const selos = [];
    const addSelo = (s) => {
      if (!selos.includes(s)) selos.push(s);
    };

    // Regras da tarefa
    if (ehTarefa) {
      if (item.status === 5) {
        const sol = tl.filter((i) => i.tipo === 'solucao');
        if (sol.length) desdeT = sol[sol.length - 1].t;
        if (espera !== 'nos') {
          espera = 'nos';
          seguidas = desdeT == null ? 0 : tl.filter((i) => i.t >= desdeT && i.lado !== nosso).length;
        }
        addSelo('Testar entrega');
      }
      const om30 = CG.norm(item.statusOm30);
      if (om30.includes('devolvid')) {
        addSelo('N2 devolveu');
        if (espera === 'sem-dados') espera = 'nos';
      }
      if (om30.includes('valida')) {
        addSelo('Testar entrega');
        if (espera === 'sem-dados') espera = 'nos';
      }
    }

    // nunca: o lado que não escreveu por último não tem nenhum item
    let nunca = false;
    if (espera === 'nos') nunca = !tl.some((i) => i.lado === nosso);
    else if (espera === 'sistema' || espera === 'unidade') nunca = !tl.some((i) => i.lado !== nosso);

    const recusas = tl.filter((i) => i.tipo === 'recusa').length;
    if (recusas > 0) addSelo(recusas === 1 ? 'Entrega recusada' : 'Entrega recusada ' + recusas + 'x');

    if (!ehTarefa && item.prazoVencido) addSelo('Prazo vencido');

    if (seguidas >= 2) {
      if (espera === 'nos') addSelo(seguidas + ' mensagens sem resposta');
      else if (espera === 'sistema') addSelo(seguidas + ' cobranças');
      else if (espera === 'unidade') addSelo(seguidas + ' envios sem retorno');
    }
    if (nunca) {
      if (espera === 'sistema' && ehTarefa) addSelo('N2 nunca respondeu');
      else if (espera === 'nos' && !ehTarefa) addSelo('Ninguém respondeu');
    }

    // nível
    const desde = desdeT == null ? null : new Date(desdeT);
    let nivel = 'neutro';
    if (desde && desdeT > ag + CG.H) {
      nivel = 'neutro';
      addSelo('Data no futuro');
    } else if (desde && (espera === 'nos' || espera === 'sistema')) {
      const lim =
        espera === 'sistema'
          ? CG.cfg.LIMIARES.sistema
          : ehTarefa
            ? CG.cfg.LIMIARES.tarefa
            : CG.cfg.LIMIARES.email;
      const dif = ag - desdeT;
      if (dif >= lim.vermelho) nivel = 'vermelho';
      else if (dif >= lim.ambar) nivel = 'ambar';
      else nivel = espera === 'nos' ? 'verde' : 'neutro';
    }

    return { espera, desde, nunca, seguidas, nivel, selos, recusas };
  },

  // ---------- textos da tela (puros) ----------

  // Cor do selo pelo texto.
  corSelo(txt) {
    const t = String(txt == null ? '' : txt);
    if (t === 'Prazo vencido' || t.startsWith('Entrega recusada')) return 'vermelho';
    if (['Testar entrega', 'N2 devolveu', 'Ninguém respondeu', 'N2 nunca respondeu'].includes(t)) return 'ambar';
    return 'cinza';
  },

  // Tempo de espera para a coluna de tempo: 'agora', '12 min', '5 h', '1 dia', '12 dias'.
  fmtEspera(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return '—';
    if (ms < 60000) return 'agora';
    if (ms < CG.H) return Math.floor(ms / 60000) + ' min';
    if (ms < CG.D) return Math.floor(ms / CG.H) + ' h';
    const d = Math.floor(ms / CG.D);
    return d === 1 ? '1 dia' : d + ' dias';
  },

  // Limiar de cor para texto: '2 h', '1 dia', '3 dias'.
  fmtLimiar(ms) {
    if (ms < CG.D) return Math.floor(ms / CG.H) + ' h';
    const d = Math.floor(ms / CG.D);
    return d === 1 ? '1 dia' : d + ' dias';
  },

  _temSelo(item, selo) {
    return !!(item && item.aval && Array.isArray(item.aval.selos) && item.aval.selos.includes(selo));
  },

  // Coluna de tempo da linha: {tempo, texto, title}.
  legenda(item, agora) {
    const R = CG.radar;
    const a = item && item.aval;
    if (!a) {
      if (item && item.erroTl) {
        return { tempo: '—', texto: item.erroTl === 'sem acesso' ? 'fora da visão' : 'erro ao ler', title: '' };
      }
      return { tempo: '…', texto: 'carregando', title: '' };
    }
    if (R._temSelo(item, 'Data no futuro')) return { tempo: '—', texto: 'data errada', title: '' };
    if (!(a.desde instanceof Date) || isNaN(a.desde.getTime())) {
      return { tempo: '—', texto: 'sem histórico', title: '' };
    }
    const ag = R._ms(agora);
    const tempo = R.fmtEspera(ag - a.desde.getTime());
    const title = 'Desde ' + CG.fmtData(a.desde, new Date(ag));
    let texto;
    if (a.espera === 'nos') {
      if (item.tipo === 'tarefa') {
        if (R._temSelo(item, 'Testar entrega')) texto = 'testar';
        else if (R._temSelo(item, 'N2 devolveu')) texto = 'N2 pediu info';
        else texto = 'N2 respondeu';
      } else {
        texto = 'sem resposta';
      }
    } else if (a.espera === 'sistema') {
      texto = a.nivel === 'vermelho' ? 'parada' : 'sem retorno';
    } else if (a.espera === 'unidade') {
      texto = 'aguardando';
    } else {
      texto = 'sem histórico';
    }
    return { tempo, texto, title };
  },

  _nomes(s) {
    return String(s == null ? '' : s)
      .split(/\r?\n|<\s*br\s*\/?\s*>/i)
      .map((x) => CG.norm(x))
      .filter(Boolean);
  },

  // Tarefas de Guarujá fechadas nos últimos 180 dias (só título, requerente e técnico).
  consultaEquipe(agora) {
    const p = (n) => String(n).padStart(2, '0');
    const ref = new Date(CG.radar._ms(agora) - 180 * CG.D);
    const data = ref.getFullYear() + '-' + p(ref.getMonth() + 1) + '-' + p(ref.getDate()) + ' 00:00:00';
    return [
      { link: 'AND', field: 80, searchtype: 'under', value: CG.cfg.ENT_PRODUTOS },
      { link: 'AND', field: 1, searchtype: 'contains', value: CG.cfg.TAG_TAREFA },
      { link: 'AND', field: 12, searchtype: 'equals', value: 'old' },
      { link: 'AND', field: 15, searchtype: 'morethan', value: data },
      ...CG.radar._forcar([1, 4, 5]),
    ];
  },

  // Quem abre tarefas (nos) e quem é atribuído nelas (n2); quem faz os dois papéis fica fora.
  elenco(itens) {
    const req = new Set();
    const tec = new Set();
    for (const i of itens || []) {
      for (const n of CG.radar._nomes(i && i.requerente)) req.add(n);
      for (const n of CG.radar._nomes(i && i.tecnico)) tec.add(n);
    }
    return {
      nos: [...req].filter((n) => !tec.has(n)),
      n2: [...tec].filter((n) => !req.has(n)),
    };
  },

  // Contexto para parseTimeline: nomes normalizados dos requerentes e dos técnicos.
  // Com elenco (só tarefa), acrescenta os nomes conhecidos; quem atua na própria tarefa manda.
  contexto(item, elenco) {
    const R = CG.radar;
    const requerentes = R._nomes(item && item.requerente);
    const tecnicos = R._nomes(item && item.tecnico);
    if (elenco && item && item.tipo === 'tarefa') {
      const r0 = new Set(requerentes);
      const t0 = new Set(tecnicos);
      for (const n of elenco.nos || []) if (!t0.has(n) && !r0.has(n)) requerentes.push(n);
      for (const n of elenco.n2 || []) if (!r0.has(n) && !t0.has(n)) tecnicos.push(n);
    }
    return { tipo: item && item.tipo, requerentes, tecnicos };
  },

  // Em qual aba do seu mundo o item aparece.
  // Chamado: 'responder' | 'unidade' | 'sem-dados'. Tarefa: 'testar' | 'responder' | 'cobrar' | 'sem-dados'.
  aba(item) {
    const a = item && item.aval;
    const e = a && a.espera;
    if (item && item.tipo === 'tarefa') {
      if (e !== 'nos' && e !== 'sistema' && e !== 'unidade') return 'sem-dados';
      if (CG.radar._temSelo(item, 'Testar entrega')) return 'testar';
      if (e === 'nos') return 'responder';
      if (e === 'sistema') return 'cobrar';
      return 'sem-dados';
    }
    if (e === 'nos') return 'responder';
    if (e === 'unidade') return 'unidade';
    return 'sem-dados';
  },

  // Só o dia (DD/MM, com o ano se for outro): "03/12 14:10" vira "03/12".
  _dia(d, agora) {
    return CG.fmtData(d, new Date(CG.radar._ms(agora))).split(' ')[0];
  },

  // Uma linha curta: por que o item está nessa aba e nessa cor (vira o title do bloco de tempo).
  porque(item, agora) {
    const R = CG.radar;
    const a = item && item.aval;
    if (!a) {
      if (item && item.erroTl === 'sem acesso') {
        return 'Fora da visão atual do GLPI. Use “Ver tudo”.';
      }
      if (item && item.erroTl) return 'Não deu para ler o histórico agora.';
      return 'Lendo o histórico…';
    }
    if (R._temSelo(item, 'Data no futuro')) {
      return 'Data da última mensagem no futuro. Confira no chamado.';
    }
    if (!(a.desde instanceof Date) || isNaN(a.desde.getTime())) return 'Ainda não há mensagens no histórico.';
    const data = CG.fmtData(a.desde, new Date(R._ms(agora)));
    const dia = R._dia(a.desde, agora);
    const tarefa = item.tipo === 'tarefa';
    let frase;
    if (a.espera === 'nos') {
      if (!tarefa) {
        frase = a.nunca ? 'Aberta ' + data + '. Ninguém respondeu.' : 'Unidade respondeu ' + data + '. Sem resposta.';
      } else if (R._temSelo(item, 'Testar entrega')) {
        frase = 'N2 entregou ' + dia + '. Falta testar.';
      } else if (R._temSelo(item, 'N2 devolveu')) {
        frase = 'N2 pediu informação.';
      } else {
        frase = 'N2 respondeu ' + data + '. Sem resposta.';
      }
    } else if (a.espera === 'sistema') {
      frase = a.nunca
        ? 'Aberta ' + dia + '. N2 nunca respondeu.'
        : 'Última mensagem nossa ' + dia + '. N2 não respondeu.';
    } else if (a.espera === 'unidade') {
      frase = 'Respondido ' + dia + '. Aguardando a unidade.';
    } else {
      return 'Ainda não há mensagens no histórico.';
    }
    if (a.espera === 'nos' || a.espera === 'sistema') {
      const L = CG.cfg.LIMIARES;
      const lim = a.espera === 'sistema' ? L.sistema : tarefa ? L.tarefa : L.email;
      frase += ' · vermelho com ' + R.fmtLimiar(lim.vermelho);
    }
    return frase;
  },

  // Etiqueta única da coluna "Situação": {texto, cor}; cor = vermelho | ambar | verde | azul | cinza.
  // Só diz de quem é a vez: Falta responder / Testar (nossa vez) · Aguardando N2 / Aguardando unidade.
  situacao(item) {
    const R = CG.radar;
    const a = item && item.aval;
    if (!a) {
      if (item && item.erroTl) return { texto: item.erroTl === 'sem acesso' ? 'Fora da visão' : 'Sem leitura', cor: 'cinza' };
      return { texto: 'Lendo…', cor: 'cinza' };
    }
    if (R._temSelo(item, 'Data no futuro')) return { texto: 'Data errada', cor: 'cinza' };
    // Situação diz só de quem é a vez. Detalhe (N2 pediu info, entrega recusada) fica no "?" do tempo.
    switch (R.aba(item)) {
      case 'responder':
        return { texto: 'Falta responder', cor: a.nivel === 'vermelho' ? 'vermelho' : a.nivel === 'ambar' ? 'ambar' : 'cinza' };
      case 'testar':
        return { texto: 'Testar', cor: 'ambar' };
      case 'cobrar':
        return { texto: 'Aguardando N2', cor: 'azul' };
      case 'unidade':
        return { texto: 'Aguardando unidade', cor: 'cinza' };
      default:
        return { texto: 'Sem histórico', cor: 'cinza' };
    }
  },

  // Legenda curta (botão "?"). Os números vêm de CG.cfg.LIMIARES.
  regras() {
    const f = CG.radar.fmtLimiar;
    const L = CG.cfg.LIMIARES;
    const par = (x) => 'laranja ' + f(x.ambar) + ' · vermelho ' + f(x.vermelho);
    return [
      {
        titulo: 'Parado há',
        itens: ['Chamado: ' + par(L.email), 'Tarefa: ' + par(L.tarefa), 'Aguardando N2: ' + par(L.sistema)],
      },
      {
        titulo: 'Situação',
        itens: [
          'Falta responder: a vez é nossa',
          'Aguardando: esperamos a unidade ou o N2',
          'Tempo corrido, desde a 1ª mensagem sem resposta',
          'Na tarefa, nota privada conta',
        ],
      },
    ];
  },

  // ---------- lista ----------

  ordenar(lista) {
    const ordem = { nos: 0, sistema: 1, unidade: 2, 'sem-dados': 3 };
    const chave = (it) => {
      const a = it && it.aval;
      const g = a && Object.prototype.hasOwnProperty.call(ordem, a.espera) ? ordem[a.espera] : 3;
      const d = a && a.desde instanceof Date ? a.desde.getTime() : NaN;
      return { g, d: isFinite(d) ? d : Infinity };
    };
    return (Array.isArray(lista) ? lista : [])
      .map((it, k) => ({ it, k, c: chave(it) }))
      .sort((x, y) => {
        if (x.c.g !== y.c.g) return x.c.g - y.c.g;
        if (x.c.d !== y.c.d) return x.c.d < y.c.d ? -1 : 1;
        const ix = Number(x.it.id);
        const iy = Number(y.it.id);
        if (ix !== iy && !isNaN(ix) && !isNaN(iy)) return ix - iy;
        return x.k - y.k;
      })
      .map((x) => x.it);
  },

  filtrar(lista, { tipo = 'todos', q = '' } = {}) {
    return (Array.isArray(lista) ? lista : []).filter(
      (it) => (tipo === 'todos' || it.tipo === tipo) && CG.casa(it.busca, q)
    );
  },

  contar(lista) {
    const r = { nos: 0, sistema: 0, unidade: 0, 'sem-dados': 0, email: 0, tarefa: 0, total: 0 };
    for (const it of Array.isArray(lista) ? lista : []) {
      const e = it.aval && it.aval.espera;
      r[e === 'nos' || e === 'sistema' || e === 'unidade' ? e : 'sem-dados']++;
      if (it.tipo === 'email') r.email++;
      else if (it.tipo === 'tarefa') r.tarefa++;
      r.total++;
    }
    return r;
  },
};

// ===== respostas-padrao.js =====
// Kit inicial de respostas prontas (entra no build). Curto e formal de propósito: cada pessoa
// ajusta o seu em Fila > Respostas. Por assunto; em cada um, positivas (concluído) e negativas
// (falta algo / pendência). Toda resposta termina com o nome de quem usa ({atendente}).
// Poucas respostas de propósito: a equipe cria as suas em Fila > Respostas.
// Marcadores: {saudacao} {atendente} {chamado} {hoje}. Lacunas entre [colchetes] a pessoa completa.
// Qualquer outro marcador some ao preencher.
CG.respostas = CG.respostas || {};

CG.respostas.ASSINATURA = 'Atenciosamente,\n{atendente}\nSuporte Técnico – OM30';

CG.respostas.PADRAO = (function () {
  const A = CG.respostas.ASSINATURA;
  const S = '{saudacao},\n\n';
  const P = 'positivo';
  const N = 'negativo';
  return {
    versao: 15,
    categorias: [
      {
        id: 'geral',
        nome: 'Geral',
        respostas: [
          {
            id: 'ger-registrada',
            tipo: P,
            titulo: 'Demanda registrada',
            texto: S + 'Sua demanda foi registrada e em breve será atendida pela equipe técnica.\n\n' + A
          }
        ]
      },
      {
        id: 'cadastro',
        nome: 'Cadastro',
        respostas: [
          {
            id: 'cad-cadastrado',
            tipo: P,
            titulo: 'Cadastro ok',
            texto: S + 'Conforme solicitado, o profissional foi cadastrado no sistema Saúde Simples.\n\nPara o primeiro acesso, foi enviado ao e-mail cadastrado um link para redefinição de senha.\n⚠️ O e-mail pode ser direcionado para a caixa de spam ou lixo eletrônico.\n\nApós a criação da senha, o acesso ao sistema deve ser realizado utilizando:\n• Login: CPF (sem pontos ou traços);\n• Senha: a senha criada na redefinição.\n\nCaso o profissional não localize o e-mail ou enfrente dificuldades de acesso, basta acessar a página de login do sistema Saúde Simples e clicar em "Esqueceu a senha?", utilizando o e-mail informado no cadastro.\n\nEm caso de dúvidas ou necessidade de ajustes, permanecemos à disposição.\n\n' + A
          },
          {
            id: 'cad-unidade-incluida',
            tipo: P,
            titulo: 'Unidade incluída',
            texto: S + 'Conforme solicitado, a unidade foi incluída no cadastro do profissional.\n\nO profissional já possui cadastro no sistema Saúde Simples. Para acessar, deve utilizar o login e a senha já cadastrados anteriormente. Ao entrar no sistema, é importante selecionar a unidade onde está atuando, que foi recentemente vinculada ao seu perfil.\n\nCaso não lembre a senha ou enfrente dificuldades de acesso:\n1. Acesse a página de login do sistema Saúde Simples.\n2. Clique em "Esqueceu a senha?".\n3. Faça a recuperação utilizando o e-mail previamente cadastrado.\n\nO login deve ser feito utilizando o número do CPF, sem pontos ou traços. Exemplo: 11122233344\n\nCaso haja dúvidas ou necessidade de ajustes, estamos à disposição.\n\n' + A
          },
          {
            id: 'cad-sem-ficha',
            tipo: N,
            titulo: 'Sem ficha',
            texto: S + 'Para realizar o cadastro, solicitamos a Ficha de Inclusão preenchida e assinada.\n\n' + A
          },
          {
            id: 'cad-sem-cnes',
            tipo: N,
            titulo: 'Sem CNES',
            texto: S + 'O profissional ainda não consta no CNES da unidade. O cadastro só pode ser realizado após o registro no CNES ou a confirmação da unidade de que o profissional já foi cadastrado.\n\n' + A
          }
        ]
      },
      {
        id: 'perfil',
        nome: 'Liberação de perfil',
        respostas: [
          {
            id: 'per-liberado',
            tipo: P,
            titulo: 'Perfil liberado',
            texto: S + 'O perfil [perfil] foi liberado na unidade [unidade].\n\n' + A
          }
        ]
      },
      {
        id: 'equipamento',
        nome: 'Equipamento',
        respostas: [
          {
            id: 'eq-normalizado',
            tipo: P,
            titulo: 'Normalizado',
            texto: S + 'O equipamento foi verificado e está funcionando normalmente.\n\n' + A
          },
          {
            id: 'eq-visita',
            tipo: N,
            titulo: 'Visita técnica',
            texto: S + 'A equipe técnica irá até a unidade para verificar o equipamento.\n\n' + A
          }
        ]
      },
      {
        id: 'suprimentos',
        nome: 'Insumos',
        respostas: [
          {
            id: 'sup-entregue',
            tipo: P,
            titulo: 'Entrega feita',
            texto: S + 'Foram entregues [quantidade] [item] na unidade em {hoje}.\n\n' + A
          },
          {
            id: 'sup-sem-estoque',
            tipo: N,
            titulo: 'Sem estoque',
            texto: S + 'O item solicitado está em falta. A entrega será feita assim que houver reposição.\n\n' + A
          }
        ]
      },
      {
        id: 'treinamento',
        nome: 'Treinamento',
        respostas: [
          {
            id: 'tre-agendado',
            tipo: P,
            titulo: 'Treinamento agendado',
            texto: S + 'O treinamento está agendado para [data], às [horário].\n\n' + A
          },
          {
            id: 'tre-pedir-data',
            tipo: N,
            titulo: 'Combinar data',
            texto: S + 'Para agendar o treinamento, solicitamos as datas e horários disponíveis.\n\n' + A
          }
        ]
      },
      {
        id: 'sistema',
        nome: 'Sistema',
        respostas: [
          {
            id: 'sis-corrigido',
            tipo: P,
            titulo: 'Corrigido',
            texto: S + 'O problema foi corrigido. Solicitamos que teste novamente.\n\n' + A
          },
          {
            id: 'sis-analise',
            tipo: N,
            titulo: 'Em análise',
            texto: S + 'O caso está em análise. Retornaremos assim que houver atualização.\n\n' + A
          }
        ]
      },
      {
        id: 'registro',
        nome: 'Registro',
        respostas: [
          {
            id: 'reg-visita',
            tipo: P,
            titulo: 'Visita técnica',
            texto: 'Visita técnica realizada na unidade [unidade] em {hoje}.\n\nAtendimento: [o que foi feito]\n\nResponsável: {atendente}'
          },
          {
            id: 'reg-insumos',
            tipo: P,
            titulo: 'Entrega de insumos',
            texto: 'Entrega de [quantidade] [item] na unidade [unidade] em {hoje}.\n\nRecebido por: [nome]\n\nResponsável: {atendente}'
          },
          {
            id: 'reg-treinamento',
            tipo: P,
            titulo: 'Treinamento realizado',
            texto: 'Treinamento de [assunto] realizado na unidade [unidade] em {hoje}.\n\nParticipantes: [nomes]\n\nResponsável: {atendente}'
          },
          {
            id: 'reg-instalacao',
            tipo: P,
            titulo: 'Instalação de equipamento',
            texto: 'Instalação de [equipamento] na unidade [unidade] em {hoje}.\n\nResponsável: {atendente}'
          },
          {
            id: 'reg-telefone',
            tipo: P,
            titulo: 'Atendimento por telefone',
            texto: 'Atendimento por telefone à unidade [unidade] em {hoje}.\n\nSolicitação: [o que foi pedido]\nSolução: [o que foi feito]\n\nResponsável: {atendente}'
          }
        ]
      },
      {
        id: 'tarefa',
        nome: 'Tarefa N2',
        respostas: [
          {
            id: 'tar-testado-ok',
            tipo: P,
            titulo: 'Testado ok',
            texto: 'Testado e funcionando. Pode encerrar.\n\n{atendente}'
          },
          {
            id: 'tar-cobrar',
            tipo: N,
            titulo: 'Cobrar retorno',
            texto: '{saudacao}. Há atualização sobre esta tarefa?\n\n{atendente}'
          }
        ]
      }
    ]
  };
})();

// ===== respostas.js =====
// respostas.js — respostas prontas na tela do chamado (ver docs/SPEC.md, "Etapa 2").
// Parte pura (testável em Node): preencher, paraHtml, previa, validar, carregar, salvar, categoriasPara, porTipo.
// Parte de tela: iniciar() — só em /front/ticket.form.php: painel acoplado na coluna da direita
// (antes do <form> do GLPI, nunca dentro). montarConfig(contêiner) = tela de configurar (assuntos e
// respostas positivas/negativas), usada na janela "Editar" e na aba Respostas da Fila.
// Nada é clicado nem enviado no GLPI.
// Storage: só modelos de texto (cg.respostas), nunca texto de chamado.
CG.respostas = CG.respostas || {};

(function (R) {
  const CHAVE = 'cg.respostas';
  const h = (...a) => CG.h(...a);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  R.CHAVE = CHAVE;
  R.ARQUIVO = 'respostas-guaruja.json';
  R.LIM = { categorias: 30, respostas: 60, nome: 40, titulo: 60, texto: 5000, id: 60 };
  R.MARCADORES = ['saudacao', 'atendente', 'chamado', 'hoje'];

  // Cor de cada categoria padrão; categorias da própria pessoa pegam da lista extra.
  R.CORES = {
    cnes: '#0891b2',
    cadastro: '#2563eb',
    acesso: '#4f46e5',
    equipamento: '#0d9488',
    suprimentos: '#d97706',
    sistema: '#7c3aed',
    duvidas: '#65a30d',
    encerrar: '#64748b',
    tarefa: '#db2777',
  };
  R.EXTRAS = ['#c026d3', '#ea580c', '#be123c', '#0284c7', '#a16207', '#059669'];

  // Tipo da resposta: positivo (deu certo / concluído) ou negativo (falta algo / não deu / pendência).
  R.TIPOS = {
    positivo: { rotulo: 'Positivo', cor: '#2fb344' },
    negativo: { rotulo: 'Negativo', cor: '#d63939' },
  };
  R.ORDEM_TIPOS = ['positivo', 'negativo'];
  R.tipoDe = (r) => (r && r.tipo === 'negativo' ? 'negativo' : 'positivo');
  // Separa as respostas de um assunto: { positivo: [...], negativo: [...] } (ordem de cada grupo preservada).
  R.porTipo = function (respostas) {
    const g = { positivo: [], negativo: [] };
    for (const r of respostas || []) g[R.tipoDe(r)].push(r);
    return g;
  };
  R.ID_TAREFA = 'tarefa';
  R.ID_REGISTRO = 'registro';

  R.corDe = function (cat, todas) {
    if (R.CORES[cat.id]) return R.CORES[cat.id];
    const i = Math.max(0, (todas || []).indexOf(cat));
    return R.EXTRAS[i % R.EXTRAS.length];
  };

  R.novoId = function (prefixo) {
    return (prefixo || 'u') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  };

  // ---------- puras ----------

  R.saudacao = function (agora) {
    const hh = (agora instanceof Date ? agora : new Date()).getHours();
    if (hh < 12) return 'Bom dia';
    if (hh < 18) return 'Boa tarde';
    return 'Boa noite';
  };

  // Troca {saudacao} {atendente} {chamado} {hoje} (dd/mm/aaaa); qualquer outro marcador some.
  // Linha que só tinha marcador e ficou vazia é descartada.
  R.dataCurta = function (agora) {
    const d = agora == null ? new Date() : new Date(agora);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  };

  R.preencher = function (texto, ctx) {
    const c = ctx || {};
    const valores = {
      saudacao: R.saudacao(c.agora),
      atendente: c.atendente == null ? '' : String(c.atendente).trim(),
      chamado: c.chamado == null ? '' : String(c.chamado).trim(),
      hoje: R.dataCurta(c.agora),
    };
    const trocar = (linha) =>
      linha.replace(/([ \t]?)\{([A-Za-z_]+)\}/g, (m, esp, nome) => {
        const v = valores[nome.toLowerCase()];
        return v ? esp + v : '';
      });
    return String(texto == null ? '' : texto)
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((linha) => ({ linha, nova: trocar(linha) }))
      .filter((p) => !(p.linha.trim() !== '' && p.nova.trim() === ''))
      .map((p) => p.nova)
      .join('\n');
  };

  // Texto puro -> HTML do editor: escapa, linha em branco = parágrafo, quebra simples = <br>.
  R.paraHtml = function (texto) {
    const t = String(texto == null ? '' : texto).replace(/\r\n?/g, '\n').trim();
    if (!t) return '';
    return t
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => '<p>' + p.split('\n').map((l) => CG.esc(l.trim() === '' ? '' : l)).join('<br>') + '</p>')
      .join('');
  };

  // Miolo da resposta: sem a saudação do começo e sem a assinatura do fim (iguais em todas).
  R.miolo = function (texto) {
    let t = String(texto == null ? '' : texto).replace(/\r\n?/g, '\n').trim();
    const a = R.ASSINATURA;
    if (a && t.endsWith(a)) t = t.slice(0, -a.length);
    t = t.replace(/^\{saudacao\}[,.!]?[ \t]*\n*/i, '');
    t = t.replace(/\n\s*\{atendente\}\s*$/i, '');
    return t.trim();
  };

  // "Com saudação e assinatura" (o que a resposta põe sozinha), ou '' se nada.
  R.extras = function (texto) {
    const t = String(texto == null ? '' : texto).replace(/\r\n?/g, '\n').trim();
    const s = /^\{saudacao\}/i.test(t);
    const a = (R.ASSINATURA && t.endsWith(R.ASSINATURA)) || /\{atendente\}\s*$/i.test(t);
    if (s && a) return 'Com saudação e assinatura';
    if (s) return 'Com saudação';
    if (a) return 'Com assinatura';
    return '';
  };

  // Prévia curta do cartão: só o miolo, sem marcadores, uma linha só.
  R.previa = function (texto) {
    return R.miolo(texto)
      .replace(/\{hoje\}/gi, R.dataCurta(new Date()))
      .replace(/\{[A-Za-z_]+\}/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,.!;:]+/, '')
      .trim()
      .slice(0, 160);
  };

  // Texto para mandar no WhatsApp/Teams: título numa linha, link na seguinte.
  R.BASE_CHAMADO = 'https://suporte.om30.cloud/front/ticket.form.php?id=';
  R.linkChamado = (id) => R.BASE_CHAMADO + encodeURIComponent(String(id));
  R.textoCompartilhar = function (o) {
    const x = o || {};
    const tarefa = x.tipo === 'tarefa';
    let titulo = String(x.titulo == null ? '' : x.titulo);
    if (tarefa) titulo = titulo.split(CG.cfg.TAG_TAREFA).join('');
    titulo = titulo.replace(/\s+/g, ' ').trim();
    const cab = (tarefa ? 'Tarefa #' : 'Chamado #') + x.id + (titulo ? ' · ' + titulo : '');
    return cab + '\n' + R.linkChamado(x.id);
  };
  R.urlWhatsApp = (texto) => 'https://wa.me/?text=' + encodeURIComponent(texto);
  R.urlTeams = (o) => 'https://teams.microsoft.com/share?href=' + encodeURIComponent(R.linkChamado(o.id)) + '&msgText=' + encodeURIComponent(o.texto);

  const TEM_HTML = /<\/?[A-Za-z!]/;

  // Para importar/salvar. Devolve { ok: true, dados } (cópia limpa) ou { ok: false, erro }.
  R.validar = function (obj) {
    const L = R.LIM;
    const erro = (e) => ({ ok: false, erro: e });
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return erro('Arquivo inválido');
    if (!Array.isArray(obj.categorias) || obj.categorias.length === 0) return erro('Sem categorias');
    if (obj.categorias.length > L.categorias) return erro('Categorias demais');
    const ids = new Set();
    const idOk = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) && id.length <= L.id && !ids.has(id);
    const dados = { versao: typeof obj.versao === 'number' ? obj.versao : 2, categorias: [] };
    for (const c of obj.categorias) {
      if (!c || typeof c !== 'object') return erro('Categoria inválida');
      if (!idOk(c.id)) return erro('Código de categoria inválido');
      ids.add(c.id);
      const nome = typeof c.nome === 'string' ? c.nome.trim() : '';
      if (!nome) return erro('Categoria sem nome');
      if (nome.length > L.nome) return erro('Nome longo demais: ' + nome.slice(0, 20));
      if (TEM_HTML.test(nome)) return erro('HTML não é aceito');
      if (!Array.isArray(c.respostas)) return erro('Categoria sem respostas: ' + nome);
      if (c.respostas.length > L.respostas) return erro('Respostas demais em ' + nome);
      const cat = { id: c.id, nome, respostas: [] };
      for (const r of c.respostas) {
        if (!r || typeof r !== 'object') return erro('Resposta inválida em ' + nome);
        if (!idOk(r.id)) return erro('Código de resposta inválido em ' + nome);
        ids.add(r.id);
        const titulo = typeof r.titulo === 'string' ? r.titulo.trim() : '';
        if (!titulo) return erro('Resposta sem título em ' + nome);
        if (titulo.length > L.titulo) return erro('Título longo demais: ' + titulo.slice(0, 20));
        if (typeof r.texto !== 'string') return erro('Resposta sem texto: ' + titulo);
        if (r.texto.length > L.texto) return erro('Texto longo demais: ' + titulo);
        if (TEM_HTML.test(titulo) || TEM_HTML.test(r.texto)) return erro('HTML não é aceito: ' + titulo);
        // sem tipo (dados antigos ou arquivo antigo) = positivo
        cat.respostas.push({ id: r.id, titulo, texto: r.texto, tipo: R.tipoDe(r) });
      }
      dados.categorias.push(cat);
    }
    return { ok: true, dados };
  };

  R.padrao = function () {
    return clone(R.PADRAO);
  };

  // Códigos de tudo que já veio no kit (atual e versões antigas). Resposta com um desses códigos
  // é "do kit": muda quando o kit muda. Ao editar uma, ela ganha código novo e vira da pessoa.
  R.IDS_KIT = ["ace-liberado","ace-pedir-cpf","ace-sem-email","ace-senha-redefinida","cad-aguardando-cnes","cad-cadastrado","cad-cadastrado-ps","cad-como-preencher","cad-ficha-fora-padrao","cad-removido","cad-sem-cnes","cad-sem-cns","cad-sem-ficha","cad-unidade-incluida","cad-unidade-incluida-ps","cnes-aguardando","cnes-enviar-sesau","cnes-ok","cnes-sem-vinculo","duv-mais-detalhes","duv-orientado","duv-verificando","eq-impressora-manut","eq-impressora-ok","eq-info","eq-normalizado","eq-trocado","eq-visita","ger-aguardando","ger-atendida","ger-outro-chamado","ger-registrada","ger-sem-retorno","per-liberado","per-pedir-dados","per-sem-cnes","sis-analise","sis-corrigido","sis-encaminhado","sis-municipe-unificado","sis-print","sup-bobinas","sup-entrega","sup-entregue","sup-registrada","sup-sem-estoque","sup-toner","tar-cobrar","tar-detalhes","tar-testado-erro","tar-testado-ok","tre-agendado","tre-pedir-data","tre-realizado","tre-remarcado"];
  R.CATS_KIT = ["acesso","cadastro","cnes","duvidas","encerrar","equipamento","equipamentos","geral","perfil","registro","sistema","suprimentos","tarefa","treinamento"];
  R.ehDoKit = function (id) {
    if (R.IDS_KIT.indexOf(id) >= 0) return true;
    return R.PADRAO.categorias.some((c) => c.respostas.some((x) => x.id === id));
  };

  // Salvo de um kit antigo -> kit atual + o que a pessoa criou (respostas e assuntos próprios).
  // Respostas do kit que saíram somem; as que mudaram entram com o texto novo.
  R.atualizarKit = function (salvo) {
    const novo = R.padrao();
    for (const c of salvo.categorias) {
      const proprias = c.respostas.filter((x) => !R.ehDoKit(x.id));
      const destino = novo.categorias.find((k) => k.id === c.id);
      if (destino) {
        for (const x of proprias) if (!destino.respostas.some((k) => k.id === x.id)) destino.respostas.push(x);
      } else if (R.CATS_KIT.indexOf(c.id) < 0 || proprias.length) {
        novo.categorias.push({ id: c.id, nome: c.nome, respostas: R.CATS_KIT.indexOf(c.id) < 0 ? c.respostas : proprias });
      }
    }
    // Tarefa N2 fica sempre por último
    const i = novo.categorias.findIndex((k) => k.id === R.ID_TAREFA);
    if (i >= 0) novo.categorias.push(novo.categorias.splice(i, 1)[0]);
    return novo;
  };

  // Salvo da pessoa (se válido) ou cópia do kit. Salvo de kit antigo é atualizado uma vez e gravado.
  R.carregar = function () {
    const salvo = CG.store.get(CHAVE, null);
    if (salvo) {
      const v = R.validar(salvo);
      if (v.ok) {
        if ((v.dados.versao || 0) >= R.PADRAO.versao) return v.dados;
        const novo = R.atualizarKit(v.dados);
        const w = R.validar(novo);
        if (w.ok) {
          CG.store.set(CHAVE, w.dados);
          return w.dados;
        }
        return v.dados;
      }
    }
    return R.padrao();
  };

  // Gravado por esta versão = kit atual (importar ou editar não puxa o kit de volta depois).
  R.salvar = function (dados) {
    const v = R.validar(dados);
    if (v.ok) {
      v.dados.versao = R.PADRAO.versao;
      CG.store.set(CHAVE, v.dados);
    }
    return v;
  };

  R.restaurar = function () {
    CG.store.del(CHAVE);
  };

  // Texto do arquivo de exportação (a Fila/Editar baixam isto).
  R.paraArquivo = (dados) => JSON.stringify(dados, null, 2);

  // 'tarefa' -> só "Tarefa N2"; 'novo' (tela de criar chamado) -> só "Registro";
  // 'chamado' -> todas menos Tarefa N2 e Registro.
  R.categoriasPara = function (tipo, dados) {
    const d = dados || R.carregar();
    return d.categorias.filter((c) => {
      if (tipo === 'tarefa') return c.id === R.ID_TAREFA;
      if (tipo === 'novo') return c.id === R.ID_REGISTRO;
      return c.id !== R.ID_TAREFA && c.id !== R.ID_REGISTRO;
    });
  };

  // ---------- estilos ----------

  R.estilos = [
    '.cg-rpainel,.cg-rmodal{font-family:inherit}',
    '.cg-rpainel button,.cg-rmodal button{font-family:inherit;line-height:1.2}',
    '.cg-rpainel :focus-visible,.cg-rmodal :focus-visible{outline:2px solid #206bc4;outline-offset:2px}',
    '.cg-rdot{display:inline-block;flex:none;width:8px;height:8px;border-radius:50%;background:var(--cg-cor,#667382)}',
    // painel acoplado (coluna da direita do chamado, antes do formulário)
    '.cg-rpainel{margin:0 0 12px;background:#fff;border:1px solid #e6e7e9;border-radius:8px;font-size:13px;color:#1d273b}',
    '.cg-rp-topo{display:flex;align-items:center;gap:4px;padding:8px 8px 8px 12px}',
    '.cg-rp-tit{display:flex;flex:1;align-items:center;gap:6px;min-width:0;font-size:14px;font-weight:600}',
    '.cg-rp-tit i{font-size:18px;color:#667382}',
    '.cg-redit{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border:0;border-radius:6px;background:none;font-size:12px;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-redit:hover{background:#f1f3f5;color:#1d273b}',
    '.cg-rp-seta i{display:block;transition:transform 120ms}',
    '.cg-rpainel.cg-fechado .cg-rp-seta i{transform:rotate(180deg)}',
    '.cg-rp-corpo{padding:8px 0 4px;border-top:1px solid #e6e7e9}',
    '.cg-rpainel.cg-fechado .cg-rp-corpo{display:none}',
    '.cg-rbusca{position:relative;margin:0 12px}',
    '.cg-rbusca i{position:absolute;left:9px;top:50%;transform:translateY(-50%);font-size:15px;color:#9aa4b0;pointer-events:none}',
    '.cg-rbusca input{display:block;width:100%;height:30px;padding:0 10px 0 30px!important;border:1px solid #dadfe5;border-radius:6px;background:#fff;font-size:13px;color:#1d273b;box-shadow:none;transition:all 120ms}',
    '.cg-rbusca input:focus{outline:0;border-color:#206bc4;box-shadow:0 0 0 3px rgba(32,107,196,.15)}',
    '.cg-rchips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px}',
    '.cg-rchip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:500;background:#fff;border:1px solid #dadfe5;color:#3a4859;cursor:pointer;transition:all 120ms}',
    '.cg-rchip:hover{border-color:var(--cg-cor)}',
    '.cg-rchip.cg-ativo{background:color-mix(in srgb,var(--cg-cor) 10%,white);border-color:var(--cg-cor);color:#1d273b}',
    '.cg-rlista{display:flex;flex-direction:column;gap:6px;max-height:340px;padding:0 12px 8px;overflow:auto}',
    '.cg-rcard{display:flex;flex:none;flex-direction:column;align-items:stretch;gap:2px;width:100%;min-width:0;padding:8px 10px;border:1px solid #e6e7e9;border-radius:6px;background:#fff;text-align:left;cursor:pointer;transition:all 120ms}',
    '.cg-rcard:hover{background:color-mix(in srgb,var(--cg-cor) 6%,white);border-color:var(--cg-cor)}',
    '.cg-rcard-t{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:#1d273b}',
    '.cg-rcard-p{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:#667382}',
    '.cg-rnova{display:flex;flex:none;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:6px 12px;border:1px dashed #c5ccd4;border-radius:6px;background:transparent;font-size:13px;font-weight:500;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-rnova:hover{border-color:#206bc4;color:#206bc4;background:#f8fafc}',
    '.cg-rvazio{padding:12px;text-align:center;font-size:13px;color:#9aa4b0}',
    // grupos Positivo / Negativo (painel do chamado e tela de configurar)
    '.cg-rgrp{display:flex;align-items:center;gap:6px;margin:6px 0 0;font-size:11px;font-weight:600;color:#667382}',
    '.cg-rgrp:first-child{margin-top:0}',
    // janela de editar (guarda a tela de configurar)
    '.cg-rmodal{position:fixed;inset:0;z-index:2050;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45);font-size:13px;color:#1d273b}',
    'body .cg-toast-area{z-index:2060}',
    '.cg-rcaixa{display:flex;flex-direction:column;width:900px;max-width:100%;max-height:90vh;background:#fff;border-radius:8px;box-shadow:0 24px 64px rgba(15,23,42,.35)}',
    '.cg-rtopo{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #e6e7e9}',
    '.cg-rtopo b{font-size:15px;font-weight:600}',
    '.cg-rcorpo{flex:1;min-height:0;padding:16px;overflow:auto}',
    '.cg-rinput,.cg-rtexto{display:block;width:100%;border:1px solid #dadfe5;border-radius:6px;background:#fff;font-size:13px;color:#1d273b;box-shadow:none;transition:all 120ms}',
    '.cg-rinput{height:32px;padding:0 10px}',
    '.cg-rtexto{padding:8px 10px;line-height:1.5;resize:vertical}',
    '.cg-rinput:focus,.cg-rtexto:focus{outline:0;border-color:#206bc4;box-shadow:0 0 0 3px rgba(32,107,196,.15)}',
    '.cg-rmarcs{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 6px}',
    '.cg-rmarc{padding:2px 8px;border:0;border-radius:6px;background:#f1f3f5;font:12px/1.6 monospace;color:#3a4859;cursor:pointer;transition:all 120ms}',
    '.cg-rmarc:hover{background:#e6e7e9;color:#1d273b}',
    '.cg-ricone{display:inline-flex;align-items:center;justify-content:center;flex:none;width:30px;height:30px;border:0;border-radius:6px;background:none;font-size:16px;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-ricone:hover{background:#f1f3f5;color:#1d273b}',
    '.cg-rbtn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid #dadfe5;border-radius:6px;background:#fff;font-size:13px;font-weight:500;color:#3a4859;cursor:pointer;transition:all 120ms}',
    '.cg-rbtn:hover{background:#f6f8fb;border-color:#c5ccd4;color:#1d273b}',
    '.cg-rbtn-prim{background:#206bc4;border-color:#206bc4;color:#fff}',
    '.cg-rbtn-prim:hover{background:#1a5ba8;border-color:#1a5ba8;color:#fff}',
    '.cg-rbtn-perigo{background:#d63939;border-color:#d63939;color:#fff}',
    '.cg-rbtn-perigo:hover{background:#b82f2f;border-color:#b82f2f;color:#fff}',
    '.cg-rbtn-leve{border-color:transparent;background:none;color:#d63939}',
    '.cg-rbtn-leve:hover{background:#fdf0f0;border-color:transparent;color:#b82f2f}',
    // tela de configurar: assuntos à esquerda, respostas à direita
    '.cg-rconf{display:grid;grid-template-columns:180px minmax(0,1fr);gap:16px;align-items:start;font-family:inherit;font-size:13px;color:#1d273b}',
    '.cg-rconf button{font-family:inherit;line-height:1.2}',
    '.cg-rc-nomebox{grid-column:1/-1;display:flex;align-items:center;gap:10px;padding:0 0 12px;border-bottom:1px solid #e6e7e9;margin:0}',
    '.cg-rc-nomet{font-size:13px;font-weight:600;color:#1d273b;white-space:nowrap}',
    '.cg-rc-meunome{height:32px;width:260px;max-width:100%;padding:0 10px !important;border:1px solid #dadfe5;border-radius:8px;font:inherit;font-size:13px;color:#1d273b;background:#fff}',
    '.cg-rc-meunome:focus{border-color:#206bc4;outline:none;box-shadow:0 0 0 3px rgba(32,107,196,.15)}',
    '.cg-rconf :focus-visible{outline:2px solid #206bc4;outline-offset:2px}',
    '.cg-rc-lado{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.cg-rc-linha{display:flex;align-items:center;gap:2px;min-height:34px;padding-right:4px;border-radius:8px;transition:all 120ms}',
    '.cg-rc-linha:hover{background:#f6f8fb}',
    '.cg-rc-linha.cg-ativo{background:#eaf1fb}',
    '.cg-rc-cat{display:flex;flex:1;align-items:center;gap:8px;min-width:0;height:34px;padding:0 4px 0 10px;border:0;background:none;font-size:13px;color:#3a4859;text-align:left;cursor:pointer}',
    '.cg-rc-linha.cg-ativo .cg-rc-cat{font-weight:600;color:#1d273b}',
    '.cg-rc-nome{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.cg-rc-n{flex:none;font-size:11px;font-weight:500;color:#9aa4b0}',
    '.cg-rc-ic{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border:0;border-radius:6px;background:none;font-size:14px;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-rc-ic:hover{background:#dfe8f5;color:#1d273b}',
    '.cg-rc-ic.cg-perigo:hover{background:#fdf0f0;color:#d63939}',
    '.cg-rc-linha .cg-rinput{margin:0 0 0 4px;height:30px}',
    '.cg-rc-conf{display:flex;flex:1;align-items:center;gap:4px;min-width:0;padding-left:10px;font-size:12px;color:#d63939}',
    '.cg-rc-conf span{flex:1}',
    '.cg-rc-sm{display:inline-flex;align-items:center;height:24px;padding:0 8px;border:1px solid #dadfe5;border-radius:6px;background:#fff;font-size:12px;color:#3a4859;cursor:pointer}',
    '.cg-rc-sm:hover{background:#f6f8fb}',
    '.cg-rc-sm.cg-perigo{background:#d63939;border-color:#d63939;color:#fff}',
    '.cg-rc-novo{display:flex;align-items:center;gap:6px;width:100%;height:34px;margin-top:4px;padding:0 10px;border:0;border-radius:8px;background:none;font-size:13px;color:#667382;text-align:left;cursor:pointer;transition:all 120ms}',
    '.cg-rc-novo:hover{background:#f6f8fb;color:#206bc4}',
    '.cg-rc-main{min-width:0}',
    '.cg-rc-barra{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 14px}',
    '.cg-rc-tit{font-size:15px;font-weight:600}',
    '.cg-rc-acoes{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
    '.cg-rc-aviso{font-size:12px;color:#d63939}',
    '.cg-rc-bloco{margin:0 0 18px}',
    '.cg-rc-bloco .cg-rgrp{margin:0 0 8px;font-size:12px}',
    '.cg-rc-cards{display:flex;flex-direction:column;gap:8px}',
    '.cg-rc-card{padding:10px 12px;border:1px solid #e6e7e9;border-left:3px solid var(--cg-cor,#e6e7e9);border-radius:8px;background:#fff}',
    '.cg-rc-card.cg-editando{border-color:#206bc4;border-left-color:var(--cg-cor,#206bc4);box-shadow:0 0 0 3px rgba(32,107,196,.1)}',
    '.cg-rc-card-cab{display:flex;align-items:center;gap:8px}',
    '.cg-rc-card-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600}',
    '.cg-rc-card-p{display:-webkit-box;margin:4px 0 0;overflow:hidden;font-size:12.5px;line-height:1.5;color:#3b4656;-webkit-box-orient:vertical;-webkit-line-clamp:2}',
    '.cg-rc-card-m{margin-top:6px;font-size:11px;color:#94a3b8}',
    '.cg-rc-rod{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:10px}',
    '.cg-rc-rod-b{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
    '.cg-rc-seg{display:inline-flex;padding:2px;border:1px solid #e6e7e9;border-radius:8px;background:#f6f8fb}',
    '.cg-rc-seg-b{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border:0;border-radius:6px;background:none;font-size:12px;font-weight:500;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-rc-seg-b[aria-pressed="true"]{background:#fff;color:#1d273b;box-shadow:0 0 0 1px #e6e7e9}',
    '.cg-rc-nova{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:34px;margin-top:8px;padding:6px 12px;border:1px dashed #c5ccd4;border-radius:8px;background:transparent;font-size:13px;font-weight:500;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-rc-nova:hover{border-color:#206bc4;color:#206bc4;background:#f8fafc}',
  ].join('\n');

  // ---------- tela ----------

  const icone = (nome) => h('i', { class: 'ti ti-' + nome, 'aria-hidden': 'true' });
  const semEnter = (el) =>
    // dentro do formulário do GLPI, Enter num campo enviaria o formulário: nunca.
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') ev.preventDefault();
    });

  function tinyGlobal() {
    try {
      const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      return w.tinymce || null;
    } catch (e) {
      return null;
    }
  }

  // Tela de criar chamado: /front/ticket.form.php sem ?id= numérico maior que zero.
  function telaNova() {
    if (CG.chamado && CG.chamado.idAtual) return !CG.chamado.idAtual();
    const id = new URLSearchParams(location.search).get('id');
    return !(id && /^\d+$/.test(id) && Number(id) > 0);
  }

  function tipoAtual() {
    if (telaNova()) return 'novo';
    const campo = document.querySelector('input[name="name"]');
    const titulo = (campo && campo.value) || document.title || '';
    return titulo.includes(CG.cfg.TAG_TAREFA) ? 'tarefa' : 'chamado';
  }

  // Nome que entra no {atendente}: a pessoa escreve o dela em Respostas (o menu do GLPI mostra o
  // perfil, ex. "TI | Atendimento", e não o nome). Sem nome, a linha do {atendente} some.
  const PREF_NOME = 'cg.pref.nome';
  R.nomeAtendente = function () {
    try {
      return String(CG.store.get(PREF_NOME, '') || '').trim();
    } catch (e) {
      return '';
    }
  };
  R.salvarNome = function (nome) {
    const n = String(nome == null ? '' : nome).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (n) CG.store.set(PREF_NOME, n);
    else CG.store.del(PREF_NOME);
    return n;
  };
  function atendenteAtual() {
    return R.nomeAtendente();
  }

  function chamadoAtual() {
    const id = new URLSearchParams(location.search).get('id');
    return id && id !== '0' ? id : '';
  }

  // Última resposta posta por nós (só na memória): {campo, antes, depois}. Se a pessoa clica em
  // outra resposta sem ter mexido no texto, a anterior sai e a nova entra no lugar.
  let ultimaInsercao = null;

  // Põe o texto no editor `textarea`. Vazio: substitui; com texto: entra no cursor.
  R.inserir = function (textarea, texto) {
    const html = R.paraHtml(texto);
    const T = tinyGlobal();
    const ed = T && textarea.id ? T.get(textarea.id) : null;
    const u = ultimaInsercao;
    if (ed) {
      if (u && u.campo === textarea.id && ed.getContent() === u.depois) {
        ed.setContent(u.antes);
        try {
          ed.selection.select(ed.getBody(), true);
          ed.selection.collapse(false);
        } catch (e) {
          /* sem seleção: insere onde o editor deixar */
        }
      }
      const antes = ed.getContent();
      const vazio = !String(ed.getContent({ format: 'text' }) || '').trim();
      if (vazio) ed.setContent(html);
      else ed.insertContent(html);
      ultimaInsercao = { campo: textarea.id, antes, depois: ed.getContent() };
      ed.focus();
      return 'editor';
    }
    if (u && u.campo === textarea && textarea.value === u.depois) textarea.value = u.antes;
    const antes = textarea.value;
    const v = antes.trim();
    textarea.value = v ? antes.replace(/\s+$/, '') + '\n\n' + texto.trim() : texto.trim();
    ultimaInsercao = { campo: textarea, antes, depois: textarea.value };
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.focus();
    return 'texto';
  };

  const ABRE_RESPOSTA = '.answer-action[data-bs-target="#new-ITILFollowup-block"]';

  // Escolhe onde a resposta entra, na ordem: bloco já aberto (Solução, Tarefa, Responder), formulário
  // de "Aprovação da solução" (chamado solucionado: Comentários + Aprovar/Recusar) e, por último,
  // Responder (abre o bloco; único clique no GLPI, só expande o formulário).
  R.escolherCampo = function (doc) {
    const d = doc || document;
    const aberto = (id) => {
      const b = d.getElementById(id);
      return b && (b.classList.contains('show') || b.classList.contains('collapsing')) ? b : null;
    };
    const ja = aberto('new-ITILSolution-block') || aberto('new-TicketTask-block') || aberto('new-ITILFollowup-block');
    if (ja) return { bloco: ja, abrir: null };
    const aprovacao = Array.from(d.querySelectorAll('form')).find(
      (fm) =>
        fm.querySelector('textarea[name="content"]') &&
        Array.from(fm.querySelectorAll('button')).some((b) => ['add_close', 'add_reopen'].includes(b.getAttribute('name')))
    );
    if (aprovacao) return { bloco: aprovacao, abrir: null };
    const fup = d.getElementById('new-ITILFollowup-block');
    if (fup) return { bloco: fup, abrir: d.querySelector(ABRE_RESPOSTA) };
    return null;
  };

  R.inserirNoChamado = async function (texto) {
    const alvo = R.escolherCampo(document);
    if (!alvo) return null;
    if (alvo.abrir) alvo.abrir.click();
    const bloco = alvo.bloco;
    const T0 = Date.now();
    let ta = null;
    while (Date.now() - T0 <= 3000) {
      ta = bloco.querySelector('textarea[name="content"]');
      const T = tinyGlobal();
      if (ta && ta.id && T && T.get(ta.id)) return R.inserir(ta, texto);
      await CG.sleep(100);
    }
    return ta ? R.inserir(ta, texto) : null;
  };

  // Tela de criar: põe o texto na descrição do chamado (campo "content" do formulário de criar),
  // esperando o TinyMCE ficar pronto. Só preenche; quem clica em Adicionar é a pessoa.
  R.inserirNaDescricao = async function (texto) {
    const T0 = Date.now();
    let ta = null;
    while (Date.now() - T0 <= 3000) {
      ta = document.querySelector('form[id="itil-form"] textarea[name="content"]') || document.querySelector('textarea[name="content"]');
      const T = tinyGlobal();
      if (ta && ta.id && T && T.get(ta.id)) return R.inserir(ta, texto);
      await CG.sleep(100);
    }
    return ta ? R.inserir(ta, texto) : null;
  };

  // Título do último modelo posto no campo Título (só na memória): permite trocar de modelo sem
  // acumular, e nunca mexe num título que a pessoa escreveu.
  let ultimoTituloModelo = null;

  // Põe o título do modelo no campo Título se estiver vazio ou ainda for o do último modelo.
  // Devolve true se mudou o campo.
  R.preencherTitulo = function (titulo) {
    const campo = document.querySelector('input[name="name"]');
    if (!campo) return false;
    const atual = String(campo.value == null ? '' : campo.value).trim();
    if (atual && atual !== ultimoTituloModelo) return false;
    campo.value = titulo;
    ultimoTituloModelo = titulo;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };

  // ---------- painel acoplado ----------
  // Fica na coluna da direita, ANTES do <form> do GLPI (irmão dele, nunca dentro): qualquer
  // campo dentro do form iria junto no "Salvar" e Enter nele enviaria o chamado.

  const PREF_ABERTO = 'cg.pref.respAberto';
  let painelAtual = null; // { render } do painel montado, para o editor pedir atualização

  // Atualiza chips e lista (o editor chama ao salvar).
  R.atualizarPainel = function () {
    if (painelAtual) painelAtual.render();
  };

  function montarPainel() {
    const lado = document.querySelector('.itil-right-side');
    if (!lado) return null;
    const jaTem = lado.querySelector('.cg-rpainel');
    if (jaTem) return jaTem;
    R.garantirCss();

    const est = { catId: null, busca: '' };
    let aberto = true;
    try {
      aberto = CG.store.get(PREF_ABERTO, true) !== false;
    } catch (e) {
      aberto = true;
    }

    const dadosAtuais = () => {
      const d = R.carregar();
      return { d, cats: R.categoriasPara(tipoAtual(), d) };
    };

    const novo = tipoAtual() === 'novo'; // tela de criar chamado: modelos de Registro
    const rotuloBusca = novo ? 'Buscar modelo' : 'Buscar resposta';
    const campo = h('input', { type: 'text', placeholder: rotuloBusca, autocomplete: 'off', 'aria-label': rotuloBusca });
    // Enter nunca envia nada nem sobe para o resto da página.
    const semEnviar = (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };
    campo.addEventListener('keydown', semEnviar);
    campo.addEventListener('keypress', semEnviar);
    const chips = h('div', { class: 'cg-rchips' });
    const lista = h('div', { class: 'cg-rlista' });

    async function usarModelo(r) {
      const texto = R.preencher(r.texto, { agora: new Date(), atendente: atendenteAtual(), chamado: '' });
      const mudouTitulo = R.preencherTitulo(r.titulo);
      const como = await R.inserirNaDescricao(texto);
      if (como || mudouTitulo) CG.toast('Modelo colocado', 'ok');
      else CG.toast('Sem campo de descrição', 'erro');
    }

    async function usar(r) {
      if (novo) return usarModelo(r);
      const texto = R.preencher(r.texto, { agora: new Date(), atendente: atendenteAtual(), chamado: chamadoAtual() });
      const como = await R.inserirNoChamado(texto);
      if (como) CG.toast('Resposta colocada no editor', 'ok');
      else CG.toast('Sem campo de resposta', 'erro');
    }

    function renderChips() {
      const { d, cats } = dadosAtuais();
      if (!cats.some((c) => c.id === est.catId)) est.catId = cats.length ? cats[0].id : null;
      chips.textContent = '';
      // um assunto só (ex.: Modelos no Criar chamado): sem fila de chips
      chips.hidden = cats.length <= 1;
      const busca = est.busca.trim();
      for (const c of cats) {
        chips.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rchip' + (!busca && c.id === est.catId ? ' cg-ativo' : ''),
              style: '--cg-cor:' + R.corDe(c, d.categorias),
              onclick: () => {
                est.catId = c.id;
                est.busca = '';
                campo.value = '';
                renderChips();
                renderLista();
              },
            },
            h('span', { class: 'cg-rdot' }),
            c.nome
          )
        );
      }
    }

    function renderLista() {
      const { cats } = dadosAtuais();
      lista.textContent = '';
      const busca = est.busca.trim();
      // a cor do cartão é a do tipo (verde positivo, vermelho negativo)
      const cartao = (r) => {
        const tipo = R.tipoDe(r);
        return h(
          'button',
          { type: 'button', class: 'cg-rcard', 'data-tipo': tipo, style: '--cg-cor:' + R.TIPOS[tipo].cor, onclick: () => usar(r) },
          h('span', { class: 'cg-rcard-t' }, h('span', { class: 'cg-rdot' }), r.titulo),
          h('span', { class: 'cg-rcard-p' }, R.previa(r.texto))
        );
      };
      const nova = (catId) =>
        h('button', { type: 'button', class: 'cg-rnova', onclick: () => abrirEditor({ catId, nova: true }) }, icone('plus'), novo ? 'Novo modelo' : 'Nova resposta');
      if (busca) {
        let n = 0;
        for (const cat of cats) {
          for (const r of cat.respostas) {
            if (CG.casa(CG.norm(r.titulo + ' ' + r.texto), busca)) {
              lista.appendChild(cartao(r));
              n++;
            }
          }
        }
        if (!n) lista.appendChild(h('div', { class: 'cg-rvazio' }, 'Nada encontrado'));
      } else {
        const cat = cats.find((c) => c.id === est.catId);
        if (cat) {
          if (cat.id === R.ID_REGISTRO) {
            // Registro: um grupo só, sem título de grupo
            for (const r of cat.respostas) lista.appendChild(cartao(r));
          } else {
            // dois grupos com título pequeno: Positivo e Negativo (grupo vazio não aparece)
            const grupos = R.porTipo(cat.respostas);
            for (const tipo of R.ORDEM_TIPOS) {
              if (!grupos[tipo].length) continue;
              lista.appendChild(
                h('div', { class: 'cg-rgrp', 'data-tipo': tipo, style: '--cg-cor:' + R.TIPOS[tipo].cor }, h('span', { class: 'cg-rdot' }), R.TIPOS[tipo].rotulo)
              );
              for (const r of grupos[tipo]) lista.appendChild(cartao(r));
            }
          }
        }
        lista.appendChild(nova(cat ? cat.id : undefined));
      }
    }

    campo.addEventListener('input', () => {
      est.busca = campo.value;
      renderChips();
      renderLista();
    });

    const seta = h('button', { type: 'button', class: 'cg-ricone cg-rp-seta', onclick: alternar }, icone('chevron-up'));
    function pintarSeta() {
      const rotulo = aberto ? 'Recolher' : 'Abrir';
      seta.setAttribute('title', rotulo);
      seta.setAttribute('aria-label', rotulo);
      seta.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      painel.classList.toggle('cg-fechado', !aberto);
    }
    function alternar() {
      aberto = !aberto;
      try {
        CG.store.set(PREF_ABERTO, aberto);
      } catch (e) {
        /* sem storage: só não lembra */
      }
      pintarSeta();
    }

    const painel = h(
      'div',
      { class: 'cg-rpainel' },
      h(
        'div',
        { class: 'cg-rp-topo' },
        h('span', { class: 'cg-rp-tit' }, icone('message-2'), novo ? 'Modelos' : 'Respostas'),
        h('button', { type: 'button', class: 'cg-redit', onclick: () => abrirEditor({ catId: est.catId }) }, icone('pencil'), 'Editar'),
        seta
      ),
      h('div', { class: 'cg-rp-corpo' }, h('div', { class: 'cg-rbusca' }, icone('search'), campo), chips, lista)
    );

    const render = () => {
      renderChips();
      renderLista();
    };
    painelAtual = { render };
    pintarSeta();
    render();

    // Tela de criar: primeiro filho da coluna (no topo, não lá embaixo).
    if (novo) {
      lado.insertBefore(painel, (lado.children && lado.children[0]) || null);
      return painel;
    }
    // Irmão do <form>: sobe do form até o filho direto da coluna e entra antes dele.
    const form = lado.querySelector('form');
    let ancora = form;
    while (ancora && ancora.parentNode !== lado) ancora = ancora.parentNode;
    lado.insertBefore(painel, ancora || null);
    return painel;
  }

  R.montarPainel = montarPainel;

  // ---------- tela de configurar ----------
  // Assuntos à esquerda; à direita as respostas do assunto em dois blocos (Positivo e Negativo).
  // Cada ação confirmada grava na hora em cg.respostas (R.salvar valida) e atualiza o painel do chamado.
  // Nada de confirm()/alert(): confirmações ficam na própria linha ou cartão.

  R.garantirCss = function () {
    if (!R._cssOk) {
      CG.css(R.estilos);
      R._cssOk = true;
    }
  };

  // Põe o marcador onde está o cursor do campo (troca a seleção, se houver; sem cursor, vai para o fim).
  // Devolve o novo texto do campo.
  R.inserirNoCursor = function (campo, marcador) {
    const v = String(campo.value == null ? '' : campo.value);
    const a = typeof campo.selectionStart === 'number' ? Math.min(campo.selectionStart, v.length) : v.length;
    const b = typeof campo.selectionEnd === 'number' ? Math.min(Math.max(campo.selectionEnd, a), v.length) : a;
    campo.value = v.slice(0, a) + marcador + v.slice(b);
    try {
      campo.selectionStart = a + marcador.length;
      campo.selectionEnd = a + marcador.length;
    } catch (e) {
      /* campo sem seleção: tudo bem */
    }
    return campo.value;
  };

  // Enter nunca envia formulário nem sobe; `aoEnter` (opcional) roda no Enter e `aoEsc` no Escape.
  function teclasDeCampo(el, aoEnter, aoEsc) {
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        if (aoEnter) aoEnter();
      } else if (ev.key === 'Escape' && aoEsc) {
        ev.preventDefault();
        ev.stopPropagation();
        aoEsc();
      }
    });
    el.addEventListener('keypress', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
      }
    });
  }

  // opcoes: { catId, nova, tipo } — abrir já num assunto, com uma resposta nova em branco naquele tipo.
  R.montarConfig = function (conteiner, opcoes) {
    const op = opcoes || {};
    R.garantirCss();
    let dados = R.carregar();
    let catId = (dados.categorias.find((c) => c.id === op.catId) || dados.categorias[0]).id;
    let edicao = null; // { id, nova, bloco, apagando, foco, rascunho: { titulo, texto, tipo } }
    let modoCat = null; // null | 'nova' | 'renomear' | 'apagar'
    let restaurando = false;

    const catAtual = () => dados.categorias.find((c) => c.id === catId) || dados.categorias[0];

    const raiz = h('div', { class: 'cg-rconf' });
    const lado = h('div', { class: 'cg-rc-lado' });
    const main = h('div', { class: 'cg-rc-main' });
    const arquivo = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', tabindex: '-1' });
    const nome = h('input', { type: 'text', class: 'cg-rc-meunome', placeholder: 'Seu nome', autocomplete: 'off', 'aria-label': 'Seu nome nas respostas' });
    nome.value = R.nomeAtendente();
    const guardarNome = () => {
      if (nome.value.trim() === R.nomeAtendente()) return;
      nome.value = R.salvarNome(nome.value);
      CG.toast(nome.value ? 'Nome salvo' : 'Nome apagado', 'ok');
    };
    nome.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        guardarNome();
      }
    });
    nome.addEventListener('change', guardarNome);
    const caixaNome = h('label', { class: 'cg-rc-nomebox' }, h('span', { class: 'cg-rc-nomet' }, 'Seu nome nas respostas'), nome);
    raiz.append(caixaNome, lado, main, arquivo);

    // Muda uma cópia, valida e grava; só então vira o estado da tela. Inválido: avisa e nada muda.
    function aplicar(fn) {
      const copia = clone(dados);
      fn(copia);
      const v = R.salvar(copia);
      if (!v.ok) {
        CG.toast(v.erro, 'erro');
        return false;
      }
      dados = v.dados;
      R.atualizarPainel();
      return true;
    }

    function render() {
      renderLado();
      renderMain();
    }

    const ehRegistro = (c) => !!c && c.id === R.ID_REGISTRO;

    function novaResposta(tipo) {
      if (ehRegistro(catAtual())) tipo = 'positivo'; // Registro não separa por tipo
      edicao = { id: R.novoId('r'), nova: true, bloco: tipo, apagando: false, foco: true, rascunho: { titulo: '', texto: '', tipo } };
    }

    // ----- assuntos -----

    function campoNome(valor, confirmar, cancelar) {
      const campo = h('input', { type: 'text', class: 'cg-rinput', placeholder: 'Nome', maxlength: R.LIM.nome, 'aria-label': 'Nome do assunto', value: valor });
      let feito = false;
      const fim = (ok) => {
        if (feito) return;
        feito = true;
        const nome = campo.value.trim();
        if (ok && nome) confirmar(nome);
        else cancelar();
      };
      teclasDeCampo(
        campo,
        () => fim(true),
        () => fim(false)
      );
      campo.addEventListener('blur', () => fim(true));
      setTimeout(() => campo.focus(), 0);
      return campo;
    }

    function criarAssunto(nome) {
      modoCat = null;
      const c = { id: R.novoId('c'), nome, respostas: [] };
      if (aplicar((d) => d.categorias.push(c))) {
        catId = c.id;
        edicao = null;
      }
      render();
    }

    function renomearAssunto(id, nome) {
      modoCat = null;
      aplicar((d) => {
        d.categorias.find((c) => c.id === id).nome = nome;
      });
      render();
    }

    function apagarAssunto(id) {
      modoCat = null;
      if (
        aplicar((d) => {
          d.categorias = d.categorias.filter((c) => c.id !== id);
        })
      ) {
        catId = dados.categorias[0].id;
        edicao = null;
      }
      render();
    }

    function linhaAssunto(c) {
      const sel = c.id === catId;
      const linha = h('div', { class: 'cg-rc-linha' + (sel ? ' cg-ativo' : ''), 'data-id': c.id, style: '--cg-cor:' + R.corDe(c, dados.categorias) });
      if (sel && modoCat === 'renomear') {
        linha.appendChild(
          campoNome(
            c.nome,
            (nome) => renomearAssunto(c.id, nome),
            () => {
              modoCat = null;
              renderLado();
            }
          )
        );
        return linha;
      }
      if (sel && modoCat === 'apagar') {
        linha.append(
          h('div', { class: 'cg-rc-conf' }, h('span', null, 'Apagar?')),
          h('button', { type: 'button', class: 'cg-rc-sm cg-perigo', onclick: () => apagarAssunto(c.id) }, 'Sim'),
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rc-sm',
              onclick: () => {
                modoCat = null;
                renderLado();
              },
            },
            'Não'
          )
        );
        return linha;
      }
      linha.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'cg-rc-cat',
            title: c.nome,
            onclick: () => {
              if (sel && !modoCat) return;
              catId = c.id;
              modoCat = null;
              edicao = null;
              restaurando = false;
              render();
            },
          },
          h('span', { class: 'cg-rdot' }),
          h('span', { class: 'cg-rc-nome' }, c.nome),
          h('span', { class: 'cg-rc-n' }, String(c.respostas.length))
        )
      );
      if (sel) {
        const ic = (acao, nome, titulo, fn, extra) =>
          h('button', { type: 'button', class: 'cg-rc-ic' + (extra ? ' ' + extra : ''), 'data-acao': acao, title: titulo, 'aria-label': titulo, onclick: fn }, icone(nome));
        linha.appendChild(
          ic('renomear', 'pencil', 'Renomear', () => {
            modoCat = 'renomear';
            renderLado();
          })
        );
        if (c.id !== R.ID_TAREFA && c.id !== R.ID_REGISTRO && dados.categorias.length > 1) {
          linha.appendChild(
            ic(
              'apagar',
              'trash',
              'Apagar assunto',
              () => {
                modoCat = 'apagar';
                renderLado();
              },
              'cg-perigo'
            )
          );
        }
      }
      return linha;
    }

    function renderLado() {
      lado.textContent = '';
      for (const c of dados.categorias) lado.appendChild(linhaAssunto(c));
      if (modoCat === 'nova') {
        lado.appendChild(
          campoNome(
            '',
            (nome) => criarAssunto(nome),
            () => {
              modoCat = null;
              renderLado();
            }
          )
        );
      } else if (dados.categorias.length < R.LIM.categorias) {
        lado.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rc-novo',
              onclick: () => {
                modoCat = 'nova';
                renderLado();
              },
            },
            icone('plus'),
            'Novo assunto'
          )
        );
      }
    }

    // ----- respostas -----

    function cancelarEdicao() {
      edicao = null;
      renderMain();
    }

    function salvarCartao() {
      const e = edicao;
      const t = e.rascunho.titulo.trim();
      const x = e.rascunho.texto.trim();
      if (!t) return CG.toast('Falta o título', 'erro');
      if (!x) return CG.toast('Falta o texto', 'erro');
      const tipo = R.tipoDe(e.rascunho);
      const ok = aplicar((d) => {
        const c = d.categorias.find((k) => k.id === catId);
        if (e.nova) {
          c.respostas.push({ id: e.id, titulo: t, texto: x, tipo });
        } else {
          const r = c.respostas.find((k) => k.id === e.id);
          const mudou = r.titulo !== t || r.texto !== x || R.tipoDe(r) !== tipo;
          r.titulo = t;
          r.texto = x;
          r.tipo = tipo;
          // resposta do kit editada vira da pessoa: atualização do kit não mexe mais nela
          if (mudou && R.ehDoKit(r.id)) r.id = R.novoId('r');
        }
      });
      if (!ok) return;
      edicao = null;
      render();
      CG.toast('Salvo', 'ok');
    }

    function apagarResposta() {
      const e = edicao;
      const ok = aplicar((d) => {
        const c = d.categorias.find((k) => k.id === catId);
        c.respostas = c.respostas.filter((k) => k.id !== e.id);
      });
      if (!ok) return;
      edicao = null;
      render();
      CG.toast('Apagado', 'ok');
    }

    function cartao(r, tipo) {
      return h(
        'div',
        { class: 'cg-rc-card', 'data-id': r.id, style: '--cg-cor:' + R.TIPOS[tipo].cor },
        h(
          'div',
          { class: 'cg-rc-card-cab' },
          h('b', { class: 'cg-rc-card-t' }, r.titulo),
          h(
            'button',
            {
              type: 'button',
              class: 'cg-redit',
              onclick: () => {
                edicao = { id: r.id, nova: false, bloco: tipo, apagando: false, foco: true, rascunho: { titulo: r.titulo, texto: r.texto, tipo } };
                renderMain();
              },
            },
            icone('pencil'),
            'Editar'
          )
        ),
        h('div', { class: 'cg-rc-card-p' }, R.miolo(r.texto).replace(/\s+/g, ' ').slice(0, 300)),
        R.extras(r.texto) ? h('div', { class: 'cg-rc-card-m' }, R.extras(r.texto)) : null
      );
    }

    function cartaoEdicao() {
      const e = edicao;
      const rasc = e.rascunho;
      const soSair = (ev) => {
        // Escape sai do campo (não perde o texto) e não fecha a janela
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          if (ev.target && ev.target.blur) ev.target.blur();
        }
      };
      const titulo = h('input', { type: 'text', class: 'cg-rinput', placeholder: 'Título', maxlength: R.LIM.titulo, 'aria-label': 'Título', value: rasc.titulo });
      teclasDeCampo(titulo);
      titulo.addEventListener('keydown', soSair);
      titulo.addEventListener('input', () => {
        rasc.titulo = titulo.value;
      });
      const texto = h('textarea', { class: 'cg-rtexto', rows: '8', maxlength: R.LIM.texto, 'aria-label': 'Texto' });
      texto.value = rasc.texto;
      texto.addEventListener('keydown', soSair);
      texto.addEventListener('input', () => {
        rasc.texto = texto.value;
      });
      const marcs = h(
        'div',
        { class: 'cg-rmarcs' },
        R.MARCADORES.map((m) =>
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rmarc',
              title: 'Inserir no cursor',
              onclick: () => {
                rasc.texto = R.inserirNoCursor(texto, '{' + m + '}');
                texto.focus();
              },
            },
            '{' + m + '}'
          )
        )
      );

      const unico = ehRegistro(catAtual());
      const seg = h('div', { class: 'cg-rc-seg', role: 'group', 'aria-label': 'Tipo' });
      const pintarSeg = () => {
        for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', b.getAttribute('data-tipo') === rasc.tipo ? 'true' : 'false');
      };
      for (const t of R.ORDEM_TIPOS) {
        seg.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rc-seg-b',
              'data-tipo': t,
              style: '--cg-cor:' + R.TIPOS[t].cor,
              onclick: () => {
                rasc.tipo = t;
                pintarSeg();
              },
            },
            h('span', { class: 'cg-rdot' }),
            R.TIPOS[t].rotulo
          )
        );
      }
      pintarSeg();

      const btn = (rotulo, classe, fn) => h('button', { type: 'button', class: 'cg-rbtn' + (classe ? ' ' + classe : ''), onclick: fn }, rotulo);
      let botoes;
      if (e.apagando) {
        botoes = h(
          'div',
          { class: 'cg-rc-rod-b' },
          h('span', { class: 'cg-rc-aviso' }, 'Apagar?'),
          btn('Sim', 'cg-rbtn-perigo', apagarResposta),
          btn('Não', '', () => {
            e.apagando = false;
            renderMain();
          })
        );
      } else {
        botoes = h(
          'div',
          { class: 'cg-rc-rod-b' },
          btn('Apagar', 'cg-rbtn-leve', () => {
            if (e.nova) {
              cancelarEdicao();
            } else {
              e.apagando = true;
              renderMain();
            }
          }),
          btn('Cancelar', '', cancelarEdicao),
          btn('Salvar', 'cg-rbtn-prim', salvarCartao)
        );
      }

      const card = h(
        'div',
        { class: 'cg-rc-card cg-editando', 'data-id': e.id, style: '--cg-cor:' + R.TIPOS[e.bloco].cor },
        titulo,
        marcs,
        texto,
        h('div', { class: 'cg-rc-rod' }, unico ? null : seg, botoes)
      );
      if (e.foco) {
        e.foco = false;
        setTimeout(() => titulo.focus(), 0);
      }
      return card;
    }

    // unico: Registro, um bloco só ("Modelos") com todas as respostas, sempre como positivo.
    function bloco(c, tipo, unico) {
      const T = R.TIPOS[tipo];
      const cards = h('div', { class: 'cg-rc-cards' });
      for (const r of unico ? c.respostas : R.porTipo(c.respostas)[tipo]) {
        cards.appendChild(edicao && !edicao.nova && edicao.id === r.id ? cartaoEdicao() : cartao(r, tipo));
      }
      const rascunhoAqui = edicao && edicao.nova && edicao.bloco === tipo;
      if (rascunhoAqui) cards.appendChild(cartaoEdicao());
      const secao = h(
        'section',
        { class: 'cg-rc-bloco', 'data-tipo': tipo },
        h('div', { class: 'cg-rgrp', style: '--cg-cor:' + T.cor }, h('span', { class: 'cg-rdot' }), unico ? 'Modelos' : T.rotulo),
        cards
      );
      if (!rascunhoAqui && c.respostas.length < R.LIM.respostas) {
        secao.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rc-nova',
              onclick: () => {
                novaResposta(tipo);
                renderMain();
              },
            },
            icone('plus'),
            unico ? 'Novo modelo' : 'Nova resposta'
          )
        );
      }
      return secao;
    }

    // ----- topo: restaurar, exportar, importar -----

    function restaurar() {
      R.restaurar();
      dados = R.carregar();
      catId = dados.categorias[0].id;
      edicao = null;
      modoCat = null;
      restaurando = false;
      R.atualizarPainel();
      render();
      CG.toast('Padrão restaurado', 'ok');
    }

    function exportar() {
      const blob = new Blob([R.paraArquivo(dados)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: R.ARQUIVO, style: 'display:none' });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    arquivo.addEventListener('change', async () => {
      const f = arquivo.files && arquivo.files[0];
      arquivo.value = '';
      if (!f) return;
      let obj = null;
      try {
        obj = JSON.parse(await f.text());
      } catch (e) {
        CG.toast('Arquivo inválido', 'erro');
        return;
      }
      const v = R.validar(obj);
      if (!v.ok) {
        CG.toast(v.erro, 'erro');
        return;
      }
      const s = R.salvar(v.dados);
      if (!s.ok) {
        CG.toast(s.erro, 'erro');
        return;
      }
      dados = s.dados;
      catId = dados.categorias[0].id;
      edicao = null;
      modoCat = null;
      restaurando = false;
      R.atualizarPainel();
      render();
      CG.toast('Importado', 'ok');
    });

    function barra(c) {
      const acoes = h('div', { class: 'cg-rc-acoes' });
      const btn = (rotulo, nomeIcone, fn) => h('button', { type: 'button', class: 'cg-rbtn', onclick: fn }, icone(nomeIcone), rotulo);
      if (restaurando) {
        acoes.append(
          h('span', { class: 'cg-rc-aviso' }, 'Substituir tudo?'),
          h('button', { type: 'button', class: 'cg-rbtn cg-rbtn-perigo', onclick: restaurar }, 'Sim'),
          h(
            'button',
            {
              type: 'button',
              class: 'cg-rbtn',
              onclick: () => {
                restaurando = false;
                renderMain();
              },
            },
            'Não'
          )
        );
      } else {
        acoes.append(
          btn('Restaurar padrão', 'refresh', () => {
            restaurando = true;
            renderMain();
          }),
          btn('Exportar', 'download', exportar),
          btn('Importar', 'upload', () => arquivo.click())
        );
      }
      return h('div', { class: 'cg-rc-barra' }, h('b', { class: 'cg-rc-tit' }, c.nome), acoes);
    }

    function renderMain() {
      main.textContent = '';
      const c = catAtual();
      main.appendChild(barra(c));
      if (ehRegistro(c)) main.appendChild(bloco(c, 'positivo', true));
      else for (const tipo of R.ORDEM_TIPOS) main.appendChild(bloco(c, tipo));
    }

    if (op.nova) novaResposta(op.tipo === 'negativo' ? 'negativo' : 'positivo');
    conteiner.textContent = '';
    conteiner.appendChild(raiz);
    render();
    return raiz;
  };

  // ---------- janela de editar (painel do chamado) ----------
  // Só uma moldura em volta da tela de configurar: um lugar só para editar.

  function abrirEditor(opcoes) {
    if (document.querySelector('.cg-rmodal')) return null;
    R.garantirCss();
    const corpo = h('div', { class: 'cg-rcorpo' });
    const raiz = h('div', { class: 'cg-rmodal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Respostas prontas' });

    function fechar() {
      document.removeEventListener('keydown', tecla, true);
      raiz.remove();
    }
    function tecla(ev) {
      if (ev.key !== 'Escape') return;
      // campo de texto trata o próprio Escape (sair do campo / cancelar nome)
      const alvo = ev.target;
      const tag = String((alvo && (alvo.tagName || alvo.tag)) || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      ev.stopPropagation();
      fechar();
    }

    raiz.appendChild(
      h(
        'div',
        { class: 'cg-rcaixa' },
        h(
          'div',
          { class: 'cg-rtopo' },
          h('b', null, 'Respostas prontas'),
          h('button', { type: 'button', class: 'cg-ricone', title: 'Fechar', 'aria-label': 'Fechar', onclick: fechar }, icone('x'))
        ),
        corpo
      )
    );
    document.body.appendChild(raiz);
    document.addEventListener('keydown', tecla, true);
    R.montarConfig(corpo, opcoes);
    return raiz;
  }

  R.abrirEditor = abrirEditor;

  // Só em /front/ticket.form.php: monta o painel na coluna da direita (fora do formulário do GLPI).
  // O conteúdo do chamado chega por ajax e é trocado ao mudar de aba: vigia e monta de novo quando sumir.
  R.iniciar = function () {
    if (R._ativo) return;
    if (!/\/front\/ticket\.form\.php\/?$/.test(location.pathname)) return;
    R._ativo = true;
    const vigiar = () => {
      try {
        montarPainel();
      } catch (e) {
        /* tela diferente do esperado: tenta de novo no próximo ciclo */
      }
      R._timer = setTimeout(vigiar, 1500);
    };
    vigiar();
  };

  R.parar = function () {
    clearTimeout(R._timer);
    R._timer = null;
    R._ativo = false;
  };
})(CG.respostas);

// ===== central.js =====
// central.js — Fila Guarujá embutida na página inicial do GLPI (ver docs/SPEC.md, "Fila na página inicial"). Só define; nada executa no carregamento.
// Dados dos chamados ficam só na memória (estado). Storage: apenas cg.pref e cg.entidadeAnterior.

CG.central = {};

CG.central.estilos = `
.cg-btn-flutuante{position:fixed;left:16px;bottom:16px;z-index:1990;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.cg-nav-ic{margin-right:.4rem}
.cg-raiz{position:relative;font-family:inherit;font-size:inherit;color:#1d273b;font-variant-numeric:tabular-nums;background:transparent}
.cg-raiz *{box-sizing:border-box}
.cg-raiz [hidden]{display:none !important}
.cg-topo{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cg-busca-box{position:relative;flex:1 1 280px;min-width:220px;max-width:420px;margin-left:auto}
.cg-busca{width:100%;height:32px;font-size:13px;color:#1d273b;background:#fff;border:1px solid #e6e7e9;border-radius:8px;padding-left:34px !important;padding-right:34px !important;transition:border-color 120ms,box-shadow 120ms}
.cg-busca:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.15)}
.cg-busca-ic{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:#667382;pointer-events:none;font-size:16px}
.cg-busca-x{position:absolute;right:3px;top:50%;transform:translateY(-50%);width:26px;height:26px;border:0;border-radius:6px;background:none;color:#667382;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background 120ms}
.cg-busca-x:hover{background:#f1f5f9}
.cg-acoes{display:flex;align-items:center;gap:8px;flex:none}
.cg-sub{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:15px;color:#667382;white-space:nowrap}
.cg-ponto{width:8px;height:8px;border-radius:50%;background:#2563eb;animation:cg-pisca 1s ease-in-out infinite}
.cg-bt{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border:1px solid #e6e7e9;border-radius:8px;background:#fff;color:#1d273b;font-size:13px;font-weight:500;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background 120ms,border-color 120ms}
.cg-bt:hover{background:#f8fafc;color:#1d273b;text-decoration:none}
.cg-bt-ic{width:32px;padding:0;font-size:16px}
.cg-bt:focus-visible,.cg-busca-x:focus-visible,.cg-chip:focus-visible,.cg-seg-bt:focus-visible,.cg-link:focus-visible,.cg-linha:focus-visible,.cg-share:focus-visible,.cg-ajuda-bt:focus-visible,.cg-tit:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.cg-link{background:none;border:0;padding:0;margin:0;font:inherit;color:#2563eb;cursor:pointer;transition:color 120ms}
.cg-link:hover{color:#1d4ed8;text-decoration:underline}
.cg-ent{display:flex;align-items:center;gap:10px;font-size:12px;color:#667382;margin-top:6px}
.cg-ent strong{color:#1d273b;font-weight:600}
.cg-seg{display:inline-flex;gap:2px;height:34px;padding:2px;background:#eef0f2;border-radius:8px}
.cg-seg-bt{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border:0;border-radius:6px;background:none;color:#667382;font-size:13px;font-weight:600;cursor:pointer;transition:background 120ms,color 120ms}
.cg-seg-bt:hover{color:#1d273b}
.cg-seg-bt i{font-size:16px}
.cg-seg-bt.cg-ativa{background:#fff;color:#1d273b;box-shadow:0 0 0 1px #e6e7e9}
.cg-bol{min-width:22px;padding:0 7px;border-radius:999px;background:rgba(15,23,42,.08);color:#475569;font-size:12px;font-weight:600;line-height:20px;text-align:center}
.cg-seg-bt.cg-ativa .cg-bol{background:#f1f5f9}
.cg-filtros{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px}
.cg-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.cg-chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:1px solid #e6e7e9;border-radius:8px;background:#fff;color:#667382;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background 120ms,border-color 120ms,color 120ms}
.cg-chip:hover{background:#f8fafc;color:#1d273b}
.cg-chip-n{font-weight:600}
.cg-chip.cg-ativa{background:#eef0f2;border-color:#d9dce1;color:#1d273b}
.cg-chip-vermelho.cg-ativa{background:#fbe9e9;border-color:#f1c5c5;color:#a82b2b}
.cg-chip-verde.cg-ativa{background:#e6f6e9;border-color:#bfe3c6;color:#1f7a33}
.cg-chip-azul.cg-ativa{background:#e8f0fb;border-color:#c3d7f2;color:#1a5599}
.cg-ajuda-bt{margin-left:auto;flex:none;width:28px;height:28px;border:0;border-radius:50%;background:none;color:#667382;font-size:17px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background 120ms,color 120ms}
.cg-ajuda-bt:hover,.cg-ajuda-bt[aria-expanded="true"]{background:#f1f5f9;color:#1d273b}
.cg-pop{position:absolute;z-index:5;width:310px;max-width:calc(100% - 8px);background:#fff;border:1px solid #e6e7e9;border-radius:8px;box-shadow:0 4px 16px rgba(15,23,42,.12);padding:14px 16px;font-size:13px}
.cg-pop-tit{font-size:12px;font-weight:600;color:#667382;margin:0 0 6px}
.cg-pop-lista{list-style:none;margin:0 0 12px;padding:0;color:#1d273b}
.cg-pop-lista:last-child{margin-bottom:0}
.cg-pop-lista li{margin:0 0 4px}
.cg-card{margin-top:8px;background:#fff;border:1px solid #e6e7e9;border-radius:8px;overflow:hidden}
.cg-grade{display:grid;grid-template-columns:76px minmax(0,1fr) 260px 150px;column-gap:12px;align-items:center;padding:0 14px}
.cg-tab-t .cg-grade{grid-template-columns:76px minmax(0,1fr) 260px 150px 64px}
.cg-cab{min-height:28px;background:#f8f9fb;border-bottom:1px solid #e6e7e9;font-size:11px;font-weight:600;color:#667382;white-space:nowrap}
.cg-lista{position:relative}
.cg-linha{min-height:46px;padding-top:4px;padding-bottom:4px;border-bottom:1px solid #eef0f2;color:#1d273b;cursor:pointer;transition:background 120ms}
.cg-linha:last-child{border-bottom:0}
.cg-linha:hover{background:#f8fafc}
.cg-tempo{font-size:14px;font-weight:600;line-height:1.2;white-space:nowrap;cursor:help}
.cg-nv-vermelho{color:#d63939}
.cg-nv-ambar{color:#b45309}
.cg-nv-neutro{color:#667382}
.cg-meio{min-width:0}
.cg-tit{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;font-weight:600;line-height:1.3;color:#1d273b;text-decoration:none;transition:color 120ms}
.cg-tit:hover{color:#2563eb;text-decoration:none}
.cg-l2{font-size:12px;color:#667382;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.cg-tag{display:inline-block;max-width:220px;margin-right:6px;padding:0 6px;overflow:hidden;text-overflow:ellipsis;vertical-align:-3px;border-radius:4px;background:#eef2f7;color:#475569;font-size:11.5px;font-weight:500;line-height:18px;white-space:nowrap}
.cg-desc{color:#94a3b8}
.cg-dica{position:fixed;z-index:1060;width:520px;max-width:calc(100vw - 16px);max-height:340px;overflow:auto;padding:10px 12px;background:#fff;border:1px solid #e6e7e9;border-radius:8px;box-shadow:0 10px 28px rgba(15,23,42,.14);font-size:12.5px;line-height:1.5;color:#1d273b}
.cg-dica[hidden]{display:none}
.cg-dica-t{margin-bottom:6px;font-weight:600;font-size:12px;color:#475569}
.cg-dica-x{white-space:pre-wrap;overflow-wrap:anywhere}
.cg-tit mark,.cg-l2 mark{background:#fef08a;color:inherit;padding:0;border-radius:2px}
.cg-ult{min-width:0;line-height:1.25}
.cg-ult-1{display:flex;align-items:baseline;gap:6px;min-width:0;font-size:13px;font-weight:500;color:#1d273b}
.cg-ult-nome{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cg-ult-lado{flex:none;font-size:12px;font-weight:400;color:#667382}
.cg-ult-2{font-size:12px;color:#667382;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cg-sit{justify-self:start;max-width:100%;padding:2px 7px;border-radius:6px;font-size:12px;font-weight:500;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cg-sit-vermelho{background:#fbe9e9;color:#a82b2b}
.cg-sit-ambar{background:#fef4e0;color:#92560a}
.cg-sit-verde{background:#e6f6e9;color:#1f7a33}
.cg-sit-azul{background:#e8f0fb;color:#206bc4}
.cg-sit-cinza{background:#eef0f2;color:#4b5767}
.cg-comp{display:flex;justify-content:flex-end;gap:4px}
.cg-share{flex:none;width:26px;height:26px;padding:0;border:1px solid #e6e7e9;border-radius:50%;background:#fff;font-size:15px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background 120ms,border-color 120ms}
.cg-share-wa{color:#16a34a}
.cg-share-wa:hover{background:rgba(22,163,74,.1);border-color:rgba(22,163,74,.35)}
.cg-share-tm{color:#5b5fc7}
.cg-share-tm:hover{background:rgba(91,95,199,.1);border-color:rgba(91,95,199,.35)}
.cg-esq-linha{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;align-items:center;padding:9px 14px;border-bottom:1px solid #eef0f2}
.cg-esq-linha:last-child{border-bottom:0}
.cg-esq{border-radius:6px;background:#eef2f6;animation:cg-pisca 1.2s ease-in-out infinite}
.cg-esq-c1{width:56px;height:16px}
.cg-esq-c2{width:70%;height:14px}
@keyframes cg-pisca{50%{opacity:.45}}
.cg-vazio{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;color:#667382;font-size:14px;padding:40px 24px}
.cg-vazio-ic{font-size:40px;line-height:1;color:#86efac}
.cg-vazio-ic-busca{color:#cbd5e1}
.cg-erro{margin:16px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;color:#991b1b;font-size:14px}
.cg-resp{margin-top:12px}
.cg-novo{margin-top:12px}
.cg-novo-cab{display:flex;align-items:center;gap:10px;min-height:28px;margin-bottom:10px;font-size:13px;font-weight:600;color:#1d273b}
.cg-novo-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.cg-novo-card{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:1px solid #e6e7e9;border-radius:10px;background:#fff;color:#1d273b;font:inherit;text-align:left;text-decoration:none;cursor:pointer;transition:border-color 120ms,box-shadow 120ms}
.cg-novo-card:hover,.cg-novo-card:focus-visible{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.12);color:#1d273b;text-decoration:none;outline:none}
.cg-novo-ic{flex:none;display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:8px;background:#eef4fd;color:#2563eb;font-size:20px}
.cg-novo-tx{display:flex;flex-direction:column;min-width:0}
.cg-novo-tx b{font-size:14px;font-weight:600;line-height:1.3}
.cg-novo-tx span{font-size:12px;color:#667382}
.cg-novo-seta{margin-left:auto;color:#94a3b8;font-size:16px}
.cg-novo-rod{margin-top:12px;font-size:12px}
.cg-novo-cab .cg-novo-tit{flex:1;min-width:0}
.cg-novo-area{position:relative}
.cg-novo-frame{display:block;width:100%;height:calc(100vh - 190px);min-height:560px;border:1px solid #e6e7e9;border-radius:10px;background:#fff;opacity:1;transition:opacity 160ms ease}
.cg-novo-frame.cg-oculto{opacity:0;transition:none}
.cg-novo-carga{position:absolute;top:0;left:0;width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:10px;border:1px solid #e6e7e9;border-radius:10px;background:#fff;color:#667382;font-size:13px}
.cg-novo-carga[hidden]{display:none}
.cg-giro{width:18px;height:18px;border:2px solid #dbe3ee;border-top-color:#2563eb;border-radius:50%;animation:cg-giro 700ms linear infinite}
@keyframes cg-giro{to{transform:rotate(360deg)}}
.cg-hist{margin-top:16px}
.cg-hist-cab{display:flex;align-items:center;gap:12px;font-size:13px;font-weight:600;color:#1d273b;margin:0 0 8px 2px}
.cg-hist-cab .cg-link{font-weight:400;font-size:13px}
.cg-hist-nota{font-size:12px;color:#667382;margin:8px 0 0 2px}
@media (max-width:760px){
.cg-grade,.cg-tab-t .cg-grade{grid-template-columns:64px minmax(0,1fr);padding:0 12px}
.cg-cab{display:none}
.cg-linha{padding-top:10px;padding-bottom:10px;row-gap:4px}
.cg-linha .cg-ult,.cg-linha .cg-sit,.cg-linha .cg-comp{grid-column:2}
.cg-linha .cg-comp{justify-content:flex-start}
.cg-busca-box{order:3;flex:1 1 100%;max-width:none;margin-left:0}
.cg-seg{display:flex}
.cg-seg-bt{flex:1;padding:0 10px}
}
`;

(function () {
  const PREF = 'cg.pref';
  const ANT = 'cg.entidadeAnterior';
  const BASE_GLPI = 'https://suporte.om30.cloud';
  const NL = '\n';

  const MUNDOS = {
    chamados: {
      tipo: 'email',
      tit: 'Chamados',
      col: 'Chamado',
      ic: 'building-hospital',
      abas: [
        { k: 'responder', tit: 'Falta responder', cor: 'vermelho', vazio: 'Nada para responder' },
        { k: 'unidade', tit: 'Aguardando unidade', cor: 'cinza', vazio: 'Nada esperando a unidade' },
        { k: 'todos', tit: 'Todos', cor: 'cinza', vazio: 'Nada aberto' },
      ],
    },
    tarefas: {
      tipo: 'tarefa',
      tit: 'Tarefas',
      col: 'Tarefa',
      ic: 'code',
      abas: [
        { k: 'responder', tit: 'Falta responder', cor: 'vermelho', vazio: 'Nada para responder' },
        { k: 'testar', tit: 'Testar', cor: 'verde', vazio: 'Nada para testar' },
        { k: 'cobrar', tit: 'Aguardando N2', cor: 'azul', vazio: 'Nada esperando o N2' },
        { k: 'todos', tit: 'Todas', cor: 'cinza', vazio: 'Nada aberto' },
      ],
    },
  };
  const ORDEM_MUNDOS = ['chamados', 'tarefas'];

  const S = {
    el: null, // refs de DOM (só existe depois de iniciarNaHome)
    itens: [],
    q: '',
    mundo: 'chamados',
    mundoManual: false, // true depois que a pessoa escolhe o mundo (não troca mais sozinho)
    abas: { chamados: 'responder', tarefas: 'responder' }, // aba lembrada por mundo
    forcaTodos: false, // busca com texto mostra Todos/Todas, a menos que a pessoa clique numa aba
    popAberto: false,
    vista: 'fila', // 'fila' (busca, filtros, tabela) ou 'respostas' (configurar respostas prontas)
    eu: '', // nome do usuário logado (normalizado), para mostrar "Você"
    euLido: false,
    entidade: null,
    erro: null,
    carregando: false,
    prog: null, // {feitos, total} enquanto lê os históricos (só controla o "vazio"; não aparece na tela)
    primeira: true,
    atualizadoEm: null,
    geracao: 0,
    histGer: 0,
    hist: null, // {q, itens, carregando, erro}
    elenco: null, // {nos, n2, em}; também guardado em cg.elenco por 24 h
    chegou: { email: true, tarefa: true }, // listas já chegadas na carga em andamento
    linhas: new Map(),
    hover: false,
    timerAuto: null,
    timerPilula: null,
    debounce: null,
  };

  // ---------- util ----------
  function lerPref() {
    const p = CG.store.get(PREF, null) || {};
    S.mundo = MUNDOS[p.mundo] ? p.mundo : 'chamados';
    const ab = p.abas && typeof p.abas === 'object' ? p.abas : {};
    for (const m of ORDEM_MUNDOS) {
      S.abas[m] = MUNDOS[m].abas.some((a) => a.k === ab[m]) ? ab[m] : 'responder';
    }
  }
  function gravarPref() {
    CG.store.set(PREF, { mundo: S.mundo, abas: { chamados: S.abas.chamados, tarefas: S.abas.tarefas } });
  }
  const p2 = (n) => String(n).padStart(2, '0');
  const ddmm = (d) => p2(d.getDate()) + '/' + p2(d.getMonth() + 1);
  const icone = (c, extra) => CG.h('i', { class: 'ti ti-' + c + (extra ? ' ' + extra : ''), 'aria-hidden': 'true' });
  const txt = (x) => (x == null ? '' : String(x).replace(/\s*[\r\n]+\s*/g, ', ').trim());
  const urlChamado = (id) => '/front/ticket.form.php?id=' + encodeURIComponent(id);

  function limparNorm(c) {
    const n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return n.length === 1 ? n : c;
  }

  // Texto com <mark>: compara sem acento/maiúsculas, preserva o texto original.
  function destacar(texto, q) {
    const termos = CG.norm(q).split(' ').filter(Boolean);
    texto = String(texto == null ? '' : texto);
    if (!termos.length) return CG.esc(texto);
    let n = '';
    for (let i = 0; i < texto.length; i++) n += limparNorm(texto[i]);
    const faixas = [];
    for (const t of termos) {
      let i = n.indexOf(t);
      while (i !== -1) {
        faixas.push([i, i + t.length]);
        i = n.indexOf(t, i + t.length);
      }
    }
    if (!faixas.length) return CG.esc(texto);
    faixas.sort((a, b) => a[0] - b[0]);
    const fund = [faixas[0].slice()];
    for (const f of faixas.slice(1)) {
      const u = fund[fund.length - 1];
      if (f[0] <= u[1]) u[1] = Math.max(u[1], f[1]);
      else fund.push(f.slice());
    }
    let out = '';
    let pos = 0;
    for (const [a, b] of fund) {
      out += CG.esc(texto.slice(pos, a)) + '<mark>' + CG.esc(texto.slice(a, b)) + '</mark>';
      pos = b;
    }
    return out + CG.esc(texto.slice(pos));
  }

  function avaliarItem(it, agora) {
    try {
      const r = CG.radar.avaliar(it, it.tl, agora);
      if (r) it.aval = r;
      it.erroTl = null;
    } catch (e) {
      it.aval = null;
      it.erroTl = 'erro';
    }
  }

  // ---------- textos da linha ----------
  function tituloLimpo(it) {
    const t = String(it.titulo == null ? '' : it.titulo);
    if (it.tipo !== 'tarefa') return t;
    const tag = CG.cfg.TAG_TAREFA + ' ';
    return t.slice(0, tag.length).toLowerCase() === tag.toLowerCase() ? t.slice(tag.length) : t;
  }

  // Título na linha: "[Módulo] Texto (123)" vira etiqueta "Módulo" + "Texto" (o número já está embaixo).
  function tituloPartes(it) {
    let t = tituloLimpo(it).trim();
    const fim = ' (' + it.id + ')';
    if (it.id != null && t.endsWith(fim)) t = t.slice(0, -fim.length).trim();
    const m = t.match(/^\[([^\]]{1,40})\]\s*(.+)$/);
    return m ? { tag: m[1].trim(), texto: m[2] } : { tag: '', texto: t };
  }

  // Nome do GLPI sem o número do fim: "Ana Exemplo (39)" vira "Ana Exemplo".
  const semNumero = (nome) => String(nome == null ? '' : nome).replace(/\s*\(\d+\)\s*$/, '');

  // Só na exibição: "A > B > C" vira "C" (por linha, se houver várias).
  const ultimoTrecho = (x) =>
    x == null
      ? ''
      : String(x)
          .split(/\r?\n/)
          .map((l) => l.split('>').pop().trim())
          .filter(Boolean)
          .join('\n');
  const semPrefixo = (x) => (x == null ? '' : String(x).replace(/^[a-z]\)\s*/i, ''));

  // Status-Om30 sem o prefixo "b) "; sem ele, o status do GLPI.
  const statusLimpo = (it) => (it.statusOm30 ? semPrefixo(it.statusOm30) : it.statusTxt);



  // '12 dias' -> {num:'12', un:'dias'}; 'agora', '…', '—' -> só o texto, em corpo menor.
  function partesTempo(t) {
    const m = /^(\d+)\s+(\S+)$/.exec(String(t == null ? '' : t));
    return m ? { num: m[1], un: m[2], curto: false } : { num: String(t == null ? '' : t), un: '', curto: true };
  }

  // ---------- compartilhar (WhatsApp / Teams) ----------
  // Texto da tarefa: linha 1 = número e título; linha 2 = status e quanto tempo; linha 3 = link.
  function textoCompartilhar(it, agora) {
    const lg = CG.radar.legenda(it, agora);
    const sem = lg.tempo === '…' || lg.tempo === '—';
    const quando = sem ? '' : lg.texto + (lg.tempo === 'agora' ? ' agora' : ' há ' + lg.tempo);
    const l1 = 'Tarefa #' + it.id + ' · ' + txt(tituloLimpo(it));
    const l2 = [txt(statusLimpo(it)), quando].filter(Boolean).join(' · ');
    return [l1, l2, BASE_GLPI + urlChamado(it.id)].filter(Boolean).join(NL);
  }
  CG.central.compartilhar = {
    texto: textoCompartilhar,
    whatsapp(it, agora) {
      return 'https://wa.me/?text=' + encodeURIComponent(textoCompartilhar(it, agora));
    },
    teams(it, agora) {
      return (
        'https://teams.microsoft.com/share?href=' +
        encodeURIComponent(BASE_GLPI + urlChamado(it.id)) +
        '&msgText=' +
        encodeURIComponent(textoCompartilhar(it, agora))
      );
    },
  };
  CG.central.partesTempo = partesTempo;

  function botaoCompartilhar(it, qual) {
    const wa = qual === 'whatsapp';
    return CG.h(
      'button',
      {
        type: 'button',
        class: 'cg-share ' + (wa ? 'cg-share-wa' : 'cg-share-tm'),
        title: wa ? 'Mandar no WhatsApp' : 'Mandar no Teams',
        'aria-label': wa ? 'Mandar no WhatsApp' : 'Mandar no Teams',
        onclick: (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const c = CG.central.compartilhar;
          window.open(wa ? c.whatsapp(it, new Date()) : c.teams(it, new Date()), '_blank', 'noopener');
        },
      },
      icone(wa ? 'brand-whatsapp' : 'brand-teams')
    );
  }

  // ---------- linha ----------
  function abrirUrl(url, novaAba) {
    if (novaAba) window.open(url, '_blank', 'noopener');
    else location.href = url;
  }
  const emControle = (ev) => !!(ev.target && ev.target.closest && ev.target.closest('a, button'));

  // Nome de quem está logado (para mostrar "Você"). Sobrescrevível; lido uma vez por montagem.
  CG.central.nomeUsuario = function () {
    try {
      // o menu do GLPI mostra o perfil, não o nome: vale o nome que a pessoa salvou em Respostas
      return CG.respostas && CG.respostas.nomeAtendente ? CG.respostas.nomeAtendente() : '';
    } catch (e) {
      return '';
    }
  };
  function euMesmo(autor) {
    if (!S.euLido) {
      S.eu = CG.norm(CG.central.nomeUsuario() || '');
      S.euLido = true;
    }
    return !!S.eu && !!autor && CG.norm(autor) === S.eu;
  }

  // Coluna "Parado há": só número e unidade, colorido pelo nível (cinza quando está no prazo).
  function blocoTempo(it, lg, agora, nivel) {
    return CG.h('div', { class: 'cg-tempo cg-nv-' + nivel, title: CG.radar.porque(it, agora) }, lg.tempo);
  }

  // Último item considerado da linha do tempo: {autor, lado, data, tipo}; sem `ultimo`, deduz da lista.
  function ultimoDe(it) {
    const tl = it.tl;
    if (!tl) return null;
    if (tl.ultimo) return tl.ultimo;
    if (!Array.isArray(tl)) return null;
    for (let i = tl.length - 1; i >= 0; i--) {
      if (tl[i] && tl[i].tipo !== 'aceite') return { autor: '', lado: tl[i].lado, data: tl[i].t, tipo: tl[i].tipo };
    }
    return null;
  }
  const VERBO = { abertura: 'abriu', recusa: 'recusou' };

  // Coluna "Última mensagem": 1ª linha quem (e de que lado), 2ª linha o que fez e há quanto tempo.
  function blocoUltima(it, agora) {
    const u = ultimoDe(it);
    if (!u) return CG.h('div', { class: 'cg-ult' }, CG.h('div', { class: 'cg-ult-1' }, CG.h('span', { class: 'cg-ult-nome' }, it.tl || it.erroTl ? '—' : '…')));
    const nosso = it.tipo === 'tarefa' ? 'solicitante' : 'equipe';
    const nos = u.lado === nosso;
    const lado = nos ? 'nós' : it.tipo === 'tarefa' ? 'N2' : 'unidade';
    let nome = semNumero(u.autor || '');
    let etiqueta = lado;
    if (euMesmo(nome)) {
      nome = 'Você';
      etiqueta = '';
    } else if (!nome) {
      nome = lado.charAt(0).toUpperCase() + lado.slice(1);
      etiqueta = '';
    }
    const quanto = CG.radar.fmtEspera(CG.radar._ms(agora) - u.data);
    const verbo = VERBO[u.tipo] || 'respondeu';
    const l2 = quanto === '—' ? '' : verbo + (quanto === 'agora' ? ' agora' : ' há ' + quanto);
    return CG.h(
      'div',
      { class: 'cg-ult', title: CG.fmtData(new Date(u.data), agora) },
      CG.h('div', { class: 'cg-ult-1' }, CG.h('span', { class: 'cg-ult-nome' }, nome), etiqueta ? CG.h('span', { class: 'cg-ult-lado' }, etiqueta) : null),
      CG.h('div', { class: 'cg-ult-2' }, l2)
    );
  }

  function blocoSituacao(s) {
    return CG.h('span', { class: 'cg-sit cg-sit-' + s.cor }, s.texto);
  }

  function linha(it, opc) {
    opc = opc || {};
    const hist = !!opc.hist;
    const agora = new Date();
    const tarefa = it.tipo === 'tarefa';
    const url = urlChamado(it.id);

    let tempo;
    let ult;
    let sit;
    if (hist) {
      tempo = CG.h(
        'div',
        { class: 'cg-tempo cg-nv-neutro', title: 'Aberto em ' + (it.abertura ? ddmm(it.abertura) : '—') },
        it.abertura ? ddmm(it.abertura) : '—'
      );
      ult = CG.h('div', { class: 'cg-ult' }, CG.h('div', { class: 'cg-ult-1' }, CG.h('span', { class: 'cg-ult-nome' }, semNumero(txt(it.tecnico)) || '—')));
      sit = blocoSituacao({ texto: 'Fechado', cor: 'cinza' });
    } else {
      const lg = CG.radar.legenda(it, agora);
      const semNivel = lg.tempo === '…' || lg.tempo === '—' || !it.aval;
      const nv = semNivel ? 'neutro' : it.aval.nivel;
      tempo = blocoTempo(it, lg, agora, nv === 'vermelho' || nv === 'ambar' ? nv : 'neutro');
      ult = blocoUltima(it, agora);
      sit = blocoSituacao(CG.radar.situacao(it));
    }

    const sub = tarefa ? txt(ultimoTrecho(it.modulo)) : txt(it.unidade);
    const tp = tituloPartes(it);
    const meio = CG.h(
      'div',
      { class: 'cg-meio' },
      CG.h('a', {
        class: 'cg-tit',
        href: url,
        title: tituloLimpo(it),
        html: (tp.tag ? '<span class="cg-tag">' + destacar(tp.tag, S.q) + '</span>' : '') + destacar(tp.texto, S.q),
      }),
      CG.h('div', {
        class: 'cg-l2',
        html:
          destacar('#' + it.id + (sub ? ' · ' + sub : ''), S.q) +
          (it.resumo ? '<span class="cg-desc"> — ' + destacar(it.resumo, S.q) + '</span>' : ''),
      })
    );
    if (it.descricao) {
      meio.addEventListener('mouseenter', () => agendarDica(meio, it));
      meio.addEventListener('mouseleave', () => esconderDica(150));
    }

    const comp = tarefa && !hist ? CG.h('div', { class: 'cg-comp' }, botaoCompartilhar(it, 'whatsapp'), botaoCompartilhar(it, 'teams')) : null;

    const row = CG.h('div', { class: 'cg-grade cg-linha', role: 'link', tabindex: '0', title: it.descricao ? null : it.resumo || null }, tempo, meio, ult, sit, comp);
    row.addEventListener('click', (ev) => {
      if (emControle(ev)) return; // título (link de verdade) e botões têm o próprio comportamento
      const sel = window.getSelection && window.getSelection();
      if (sel && String(sel).length) return; // quem está copiando texto não quer abrir
      abrirUrl(url, ev.ctrlKey || ev.metaKey);
    });
    row.addEventListener('mousedown', (ev) => {
      if (ev.button === 1 && !emControle(ev)) ev.preventDefault(); // sem o cursor de rolagem do clique do meio
    });
    row.addEventListener('auxclick', (ev) => {
      if (ev.button !== 1 || emControle(ev)) return;
      ev.preventDefault();
      abrirUrl(url, true);
    });
    row.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || ev.target !== row) return;
      ev.preventDefault();
      abrirUrl(url, ev.ctrlKey || ev.metaKey);
    });
    return row;
  }

  function atualizarLinha(it) {
    const velha = S.linhas.get(it.id);
    if (!velha || !velha.isConnected) return;
    const nova = linha(it);
    velha.replaceWith(nova);
    S.linhas.set(it.id, nova);
  }

  // ---------- dica com a descrição inteira (mouse sobre o título) ----------
  function agendarDica(alvo, it) {
    clearTimeout(S.dicaT);
    S.dicaT = setTimeout(() => mostrarDica(alvo, it), 350);
  }

  function esconderDica(atraso) {
    clearTimeout(S.dicaT);
    const fechar = () => {
      if (S.el && S.el.dica) S.el.dica.hidden = true;
    };
    if (atraso) S.dicaT = setTimeout(fechar, atraso);
    else fechar();
  }

  function mostrarDica(alvo, it) {
    const d = S.el && S.el.dica;
    if (!d || !it.descricao) return;
    d.textContent = '';
    d.appendChild(CG.h('div', { class: 'cg-dica-t' }, '#' + it.id + ' · ' + tituloPartes(it).texto));
    d.appendChild(CG.h('div', { class: 'cg-dica-x' }, it.descricao));
    d.hidden = false;
    if (typeof window === 'undefined' || typeof alvo.getBoundingClientRect !== 'function') return;
    const r = alvo.getBoundingClientRect();
    const alto = window.innerHeight || 800;
    d.style.left = Math.max(8, Math.min(r.left, (window.innerWidth || 1200) - 540)) + 'px';
    if (alto - r.bottom < 220 && r.top > alto - r.bottom) {
      d.style.top = '';
      d.style.bottom = alto - r.top + 6 + 'px';
    } else {
      d.style.bottom = '';
      d.style.top = r.bottom + 6 + 'px';
    }
  }

  // Linha de títulos das colunas (card da Fila e card dos fechados).
  function cabecalho(colunas) {
    return CG.h('div', { class: 'cg-grade cg-cab' }, colunas.map((c) => CG.h('span', null, c)));
  }
  const colunasFila = (m) => ['Parado há', MUNDOS[m].col, 'Última mensagem', 'Situação'].concat(m === 'tarefas' ? [''] : []);

  // ---------- entidade ----------
  function renderEntidade() {
    if (!S.el) return;
    const box = S.el.entidade;
    box.textContent = '';
    const e = S.entidade;
    const ant = CG.store.get(ANT, null);
    if (e && e.modo !== 'todas') {
      box.appendChild(
        CG.h(
          'div',
          { class: 'cg-ent' },
          CG.h('span', null, 'Visão: ', CG.h('strong', null, e.nome || 'esta parte')),
          CG.h('button', { type: 'button', class: 'cg-link', onclick: usarVisaoCompleta }, 'Ver tudo')
        )
      );
    } else if (e && e.modo === 'todas' && ant && ant.nome) {
      box.appendChild(
        CG.h('div', { class: 'cg-ent' }, CG.h('button', { type: 'button', class: 'cg-link', onclick: voltarEntidade }, 'Voltar para ' + ant.nome))
      );
    }
  }

  async function usarVisaoCompleta(ev) {
    const bt = ev.currentTarget;
    const e = S.entidade;
    if (!e) return;
    bt.disabled = true;
    CG.store.set(ANT, { id: e.id, modo: e.modo, nome: e.nome });
    let ok = false;
    try {
      ok = await CG.glpi.entidade.trocar({ id: e.id, modo: 'todas' });
    } catch (x) {
      ok = false;
    }
    if (!ok) {
      CG.store.del(ANT);
      bt.disabled = false;
      CG.toast('Não foi possível trocar a visão. Tente de novo.', 'erro');
      return;
    }
    CG.toast('Agora o GLPI mostra tudo, em todas as abas.', 'ok');
    await CG.sleep(800);
    location.reload();
  }

  async function voltarEntidade(ev) {
    const bt = ev.currentTarget;
    const ant = CG.store.get(ANT, null);
    if (!ant) return;
    bt.disabled = true;
    let ok = false;
    try {
      ok = await CG.glpi.entidade.trocar({ id: ant.id, modo: ant.modo });
    } catch (x) {
      ok = false;
    }
    if (!ok) {
      bt.disabled = false;
      CG.toast('Não foi possível voltar. Tente de novo.', 'erro');
      return;
    }
    CG.store.del(ANT);
    CG.toast('Voltou para ' + (ant.nome || 'a visão anterior') + '.', 'ok');
    await CG.sleep(800);
    location.reload();
  }

  // ---------- legenda (popover "Como funciona") ----------
  function montarPopover() {
    return CG.h('div', { class: 'cg-pop', role: 'dialog', 'aria-label': 'Como funciona', hidden: true });
  }

  function preencherPopover() {
    const pop = S.el.pop;
    pop.textContent = '';
    for (const b of CG.radar.regras()) {
      pop.appendChild(CG.h('h3', { class: 'cg-pop-tit' }, b.titulo));
      pop.appendChild(CG.h('ul', { class: 'cg-pop-lista' }, b.itens.map((i) => CG.h('li', null, i))));
    }
  }

  function definirPopover(aberto) {
    S.popAberto = !!aberto;
    if (!S.el) return;
    const pop = S.el.pop;
    if (S.popAberto) {
      preencherPopover();
      pop.hidden = false;
      // posição relativa à raiz (position:relative): rola junto com a página, sem position:fixed
      const r = S.el.btAjuda.getBoundingClientRect();
      const base = S.el.raiz.getBoundingClientRect();
      pop.style.top = Math.round(r.bottom - base.top + 8) + 'px';
      pop.style.right = Math.max(4, Math.round(base.right - r.right)) + 'px';
    } else {
      pop.hidden = true;
    }
    S.el.btAjuda.setAttribute('aria-expanded', S.popAberto ? 'true' : 'false');
  }

  // ---------- mundos, filtros e a vista "Respostas" ----------
  const abaEfetiva = () => (S.q.trim() && S.forcaTodos ? 'todos' : S.abas[S.mundo]);
  const itensDoMundo = (mundo) => CG.radar.filtrar(S.itens, { tipo: MUNDOS[mundo || S.mundo].tipo, q: S.q });

  // Mostra a Fila (busca, filtros, tabela) ou a tela de Respostas.
  function aplicarVista() {
    if (!S.el) return;
    const fila = S.vista === 'fila';
    S.el.buscaBox.hidden = !fila;
    S.el.filtros.hidden = !fila;
    S.el.card.hidden = !fila;
    S.el.hist.hidden = !fila;
    S.el.resp.hidden = S.vista !== 'respostas';
    S.el.novo.hidden = S.vista !== 'criar';
    // Respostas não depende da fila: sem visão, hora e botão de atualizar
    S.el.entidade.hidden = !fila;
    S.el.atualizado.hidden = !fila;
    S.el.btAtualizar.hidden = !fila;
    if (!fila) S.el.ponto.hidden = true;
  }

  function trocarMundo(m) {
    if (!MUNDOS[m]) return;
    S.mundoManual = true;
    if (m === S.mundo && S.vista === 'fila') return;
    S.mundo = m;
    S.vista = 'fila';
    gravarPref();
    definirPopover(false);
    aplicarVista();
    construirChips();
    atualizarChips();
    renderLista();
  }

  function trocarVista(v) {
    S.mundoManual = true;
    if (v === S.vista) return;
    S.vista = v;
    definirPopover(false);
    aplicarVista();
    atualizarChips();
    if (v === 'respostas') abrirRespostas();
    if (v === 'criar' && !S.el.novo.firstChild) abrirCriar('inicio'); // volta onde parou (não perde o que foi preenchido)
  }

  // ---------- Criar: registro (chamado) ou suporte (tarefa pelo formulário) ----------
  // Só links: abre a tela do GLPI; nada é criado aqui.
  CG.central.FORMULARIOS = [
    { id: 23, nome: 'Suporte', sub: 'Erro ou dúvida no sistema', ic: 'tool' },
    { id: 24, nome: 'BI', sub: 'Painel ou relatório', ic: 'chart-bar' },
    { id: 29, nome: 'Banco de Dados', sub: 'Ofício, edital, dados', ic: 'database' },
    { id: 25, nome: 'Evolução', sub: 'Melhoria no sistema', ic: 'trending-up' },
    { id: 9, nome: 'Infraestrutura', sub: 'Rede, servidor, acesso', ic: 'server' },
    { id: 16, nome: 'Educação Simples', sub: 'Produtos', ic: 'school' },
  ];
  CG.central.URL_REGISTRO = '/front/ticket.form.php';
  CG.central.URL_FORM = (id) => '/plugins/formcreator/front/formdisplay.php?id=' + id;
  CG.central.URL_FORMS = '/plugins/formcreator/front/formlist.php';

  // Página aberta dentro do quadro da aba Criar: sem menu lateral e sem topo do GLPI.
  CG.central.CSS_EMBUTIDO = [
    'html.cg-embutido aside.navbar-vertical,html.cg-embutido header.navbar{display:none !important}',
    'html.cg-embutido .page-wrapper{margin-left:0 !important}',
    'html.cg-embutido body{background:#fff}',
  ].join('\n');
  CG.central.modoEmbutido = function (win) {
    const w = win || window;
    let dentro = false;
    try {
      dentro = w.self !== w.top && /\/front\/central\.php$/.test(w.top.location.pathname) && !!w.top.document.querySelector('.cg-novo');
    } catch (e) {
      dentro = false; // outro site por cima: não mexe
    }
    if (!dentro) return false;
    w.document.documentElement.classList.add('cg-embutido');
    CG.css(CG.central.CSS_EMBUTIDO);
    return true;
  };

  function cartaoNovo(o) {
    const conteudo = [
      CG.h('span', { class: 'cg-novo-ic' }, icone(o.ic)),
      CG.h('span', { class: 'cg-novo-tx' }, CG.h('b', null, o.nome), CG.h('span', null, o.sub)),
      icone('chevron-right', 'cg-novo-seta'),
    ];
    return CG.h('button', { type: 'button', class: 'cg-novo-card', onclick: o.onclick }, ...conteudo);
  }

  // A tela do GLPI abre aqui mesmo, num quadro (mesmo site). Lá dentro o script esconde o menu e o
  // topo do GLPI (CG.central.modoEmbutido) e liga Modelos e a barra de compartilhar. Quem envia é a pessoa.
  // O quadro só aparece com a tela pronta (sem menu do GLPI e com os Modelos): antes fica o "Abrindo…".
  // Ao enviar (a página lá dentro troca), volta o "Abrindo…" até a próxima estar pronta.
  CG.central.ESPERA_QUADRO_MS = 150;
  function ligarQuadro(quadro, carga) {
    let timer = null;
    const mostrar = () => {
      clearTimeout(timer);
      quadro.classList.remove('cg-oculto');
      carga.hidden = true;
    };
    const esconder = () => {
      clearTimeout(timer);
      quadro.classList.add('cg-oculto');
      carga.hidden = false;
      timer = setTimeout(mostrar, 15000); // nunca fica preso no "Abrindo…"
    };
    quadro.addEventListener('load', () => {
      try {
        const w = quadro.contentWindow;
        CG.central.prepararQuadro(w.document);
        w.addEventListener('pagehide', esconder);
      } catch (e) {
        /* outro site: só mostra */
      }
      clearTimeout(timer);
      timer = setTimeout(mostrar, CG.central.ESPERA_QUADRO_MS);
    });
    timer = setTimeout(mostrar, 15000);
  }

  // Mesmo CSS do modo embutido, posto pela Fila assim que a página do quadro carrega.
  CG.central.prepararQuadro = function (doc) {
    if (!doc || !doc.documentElement) return;
    doc.documentElement.classList.add('cg-embutido');
    if (doc.getElementById('cg-embutido-css')) return;
    const st = doc.createElement('style');
    st.id = 'cg-embutido-css';
    st.textContent = CG.central.CSS_EMBUTIDO;
    (doc.head || doc.documentElement).appendChild(st);
  };

  function abrirCriar(passo, o) {
    const box = S.el.novo;
    box.textContent = '';
    const C = CG.central;
    if (passo === 'form') {
      box.appendChild(
        CG.h(
          'div',
          { class: 'cg-novo-cab' },
          CG.h('button', { type: 'button', class: 'cg-link', onclick: () => abrirCriar(o.volta || 'inicio') }, icone('chevron-left'), 'Voltar'),
          CG.h('span', { class: 'cg-novo-tit' }, o.titulo),
          CG.h('a', { class: 'cg-link', href: o.url, title: 'Abrir na página inteira' }, icone('external-link'), 'Página inteira')
        )
      );
      const carga = CG.h('div', { class: 'cg-novo-carga' }, CG.h('span', { class: 'cg-giro', 'aria-hidden': 'true' }), 'Abrindo…');
      const quadro = CG.h('iframe', { class: 'cg-novo-frame cg-oculto', src: o.url, title: o.titulo });
      ligarQuadro(quadro, carga);
      box.appendChild(CG.h('div', { class: 'cg-novo-area' }, quadro, carga));
      return;
    }
    if (passo === 'suporte') {
      box.appendChild(
        CG.h(
          'div',
          { class: 'cg-novo-cab' },
          CG.h('button', { type: 'button', class: 'cg-link', onclick: () => abrirCriar('inicio') }, icone('chevron-left'), 'Voltar'),
          CG.h('span', null, 'Abertura de Tarefas')
        )
      );
      box.appendChild(
        CG.h(
          'div',
          { class: 'cg-novo-grade' },
          ...C.FORMULARIOS.map((x) =>
            cartaoNovo({ nome: x.nome, sub: x.sub, ic: x.ic, onclick: () => abrirCriar('form', { titulo: x.nome, url: C.URL_FORM(x.id), volta: 'suporte' }) })
          )
        )
      );
      box.appendChild(CG.h('div', { class: 'cg-novo-rod' }, CG.h('a', { class: 'cg-link', href: C.URL_FORMS }, 'Todos os formulários')));
      return;
    }
    box.appendChild(
      CG.h(
        'div',
        { class: 'cg-novo-grade' },
        cartaoNovo({
          nome: 'Registro de informação',
          sub: 'Chamado com modelos prontos',
          ic: 'file-pencil',
          onclick: () => abrirCriar('form', { titulo: 'Registro de informação', url: C.URL_REGISTRO }),
        }),
        cartaoNovo({ nome: 'Suporte', sub: 'Abertura de Tarefas', ic: 'lifebuoy', onclick: () => abrirCriar('suporte') })
      )
    );
  }

  // A tela de configurar respostas é montada por CG.respostas.montarConfig (outro módulo).
  function abrirRespostas() {
    const box = S.el.resp;
    box.textContent = '';
    const R = CG.respostas;
    if (!R || typeof R.montarConfig !== 'function') {
      box.appendChild(vazio('clock', 'Em breve'));
      return;
    }
    try {
      R.montarConfig(box);
    } catch (e) {
      box.textContent = '';
      box.appendChild(vazio('alert-circle', 'Não foi possível abrir'));
    }
  }

  function trocarAba(k) {
    if (!MUNDOS[S.mundo].abas.some((a) => a.k === k)) return;
    S.forcaTodos = false; // escolha da pessoa vale mais que a volta automática
    S.abas[S.mundo] = k;
    gravarPref();
    atualizarChips();
    renderLista();
  }

  // Recria só os chips do mundo atual (e o cabeçalho da tabela, que muda entre Chamado e Tarefa).
  function construirChips() {
    if (!S.el) return;
    const box = S.el.chipsBox;
    box.textContent = '';
    S.el.chips = {};
    for (const a of MUNDOS[S.mundo].abas) {
      const n = CG.h('span', { class: 'cg-chip-n' }, '0');
      const bt = CG.h('button', { type: 'button', class: 'cg-chip cg-chip-' + a.cor, 'aria-pressed': 'false', onclick: () => trocarAba(a.k) }, a.tit, n);
      S.el.chips[a.k] = { bt, n, cor: a.cor };
      box.appendChild(bt);
    }
    if (S.mundo === 'tarefas') S.el.card.classList.add('cg-tab-t');
    else S.el.card.classList.remove('cg-tab-t');
    S.el.cab.replaceWith(cabecalho(colunasFila(S.mundo)));
    S.el.cab = S.el.card.children[0];
  }

  // Atualiza no lugar (sem recriar botões, para não perder o foco).
  function atualizarChips() {
    if (!S.el) return;
    const atual = abaEfetiva();
    const cont = {};
    for (const a of MUNDOS[S.mundo].abas) cont[a.k] = 0;
    for (const it of itensDoMundo()) {
      const k = CG.radar.aba(it);
      if (k in cont) cont[k]++;
      cont.todos++;
    }
    for (const a of MUNDOS[S.mundo].abas) {
      const r = S.el.chips[a.k];
      if (!r) continue;
      const ativa = atual === a.k;
      r.bt.className = 'cg-chip cg-chip-' + a.cor + (ativa ? ' cg-ativa' : '');
      r.bt.setAttribute('aria-pressed', ativa ? 'true' : 'false');
      r.n.textContent = String(cont[a.k]);
    }
    for (const m of ORDEM_MUNDOS) {
      const r = S.el.mundos[m];
      const ativo = S.vista === 'fila' && S.mundo === m;
      r.bt.className = 'cg-seg-bt' + (ativo ? ' cg-ativa' : '');
      r.bt.setAttribute('aria-pressed', ativo ? 'true' : 'false');
      r.bol.textContent = String(itensDoMundo(m).length);
    }
    const resp = S.vista === 'respostas';
    S.el.respBt.className = 'cg-seg-bt' + (resp ? ' cg-ativa' : '');
    S.el.respBt.setAttribute('aria-pressed', resp ? 'true' : 'false');
    const criar = S.vista === 'criar';
    S.el.criarBt.className = 'cg-seg-bt' + (criar ? ' cg-ativa' : '');
    S.el.criarBt.setAttribute('aria-pressed', criar ? 'true' : 'false');
  }

  // ---------- lista ----------
  function esqueleto(n) {
    const f = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      f.appendChild(CG.h('div', { class: 'cg-esq-linha' }, CG.h('div', { class: 'cg-esq cg-esq-c1' }), CG.h('div', { class: 'cg-esq cg-esq-c2' })));
    }
    return f;
  }

  function vazio(ic, ...msgs) {
    return CG.h('div', { class: 'cg-vazio' }, icone(ic, 'cg-vazio-ic' + (ic === 'search' ? ' cg-vazio-ic-busca' : '')), CG.h('div', null, msgs));
  }

  function renderLista() {
    if (!S.el) return;
    const raiz = S.el.lista;
    raiz.textContent = '';
    S.linhas = new Map();

    if (S.erro) {
      raiz.appendChild(
        CG.h(
          'div',
          { class: 'cg-erro' },
          CG.h('span', null, S.erro),
          CG.h('button', { type: 'button', class: 'cg-bt', onclick: () => carregar() }, 'Tentar de novo')
        )
      );
    } else if (S.primeira && S.carregando) {
      raiz.appendChild(esqueleto(6));
    } else {
      const m = MUNDOS[S.mundo];
      const k = abaEfetiva();
      const ord = CG.radar.ordenar(itensDoMundo());
      let lista;
      if (k === 'todos') {
        // Todos/Todas: por aba, sem dados no fim; dentro de cada uma, a ordem do radar
        const rank = m.abas.map((a) => a.k).filter((x) => x !== 'todos');
        rank.push('sem-dados');
        lista = ord
          .map((it, i) => ({ it, i, r: rank.indexOf(CG.radar.aba(it)) }))
          .sort((a, b) => a.r - b.r || a.i - b.i)
          .map((x) => x.it);
      } else {
        lista = ord.filter((it) => CG.radar.aba(it) === k);
      }
      for (const it of lista) {
        const l = linha(it);
        S.linhas.set(it.id, l);
        raiz.appendChild(l);
      }
      if (!lista.length) {
        if (S.q.trim()) {
          raiz.appendChild(vazio('search', 'Nada para “' + S.q.trim() + '” ', CG.h('button', { type: 'button', class: 'cg-link', onclick: limparBusca }, 'Limpar')));
        } else if (aguardandoLista(m.tipo) || (S.prog && k !== 'todos')) {
          raiz.appendChild(esqueleto(3)); // ainda chegando listas/históricos: não dá para dizer que está vazio
        } else if (m.tipo === 'tarefa' && !ord.length && S.entidade && S.entidade.modo !== 'todas') {
          // tarefas ficam em outra parte do GLPI: com a visão parcial a busca não as alcança
          raiz.appendChild(vazio('eye-off', 'As tarefas ficam fora da sua visão atual ', CG.h('button', { type: 'button', class: 'cg-link', onclick: usarVisaoCompleta }, 'Ver tudo')));
        } else {
          const a = m.abas.find((x) => x.k === k) || m.abas[0];
          raiz.appendChild(vazio('circle-check', a.vazio));
        }
      }
    }
    renderHistorico();
  }

  function renderHistorico() {
    const box = S.el.hist;
    box.textContent = '';
    const h = S.hist;
    if (!h) return;
    const tipo = MUNDOS[S.mundo].tipo;
    const doMundo = h.itens.filter((i) => i.tipo === tipo);
    const mostrar = doMundo.slice(0, 100);
    const limpar = CG.h(
      'button',
      {
        type: 'button',
        class: 'cg-link',
        onclick: () => {
          S.hist = null;
          S.histGer++;
          renderLista();
        },
      },
      'Limpar'
    );
    const cab = CG.h('div', { class: 'cg-hist-cab' }, CG.h('span', null, 'Fechados · 2 anos (' + (h.carregando ? '…' : doMundo.length) + ')'), limpar);
    const card = CG.h('div', { class: 'cg-card' });
    if (h.carregando) card.appendChild(esqueleto(2));
    else if (h.erro) card.appendChild(CG.h('div', { class: 'cg-erro' }, h.erro));
    else if (!mostrar.length) card.appendChild(vazio('search', 'Nada fechado'));
    else {
      card.appendChild(cabecalho(['Aberto em', MUNDOS[S.mundo].col, 'Atribuído', 'Situação']));
      for (const it of mostrar) card.appendChild(linha(it, { hist: true }));
    }
    box.appendChild(
      CG.h('section', { class: 'cg-hist' }, cab, card, doMundo.length > 100 ? CG.h('div', { class: 'cg-hist-nota' }, '100 mais recentes') : null)
    );
  }

  function renderTudo() {
    if (!ativo()) return;
    renderEntidade();
    atualizarChips();
    renderLista();
  }

  // Reordena a lista, mas não enquanto o mouse está sobre ela (a linha não "foge" do clique).
  // Nesse caso só atualiza as linhas no lugar; a ordem muda no próximo ciclo.
  function atualizarSuave() {
    if (!ativo()) return;
    atualizarChips();
    if (S.hover) {
      for (const it of S.itens) atualizarLinha(it);
    } else {
      renderLista();
    }
  }

  function atualizarRotulo() {
    if (!S.el) return;
    // sem contador: só um pontinho discreto enquanto atualiza e a hora da última atualização
    let t = '';
    if (!S.carregando && S.atualizadoEm) t = 'Atualizado ' + p2(S.atualizadoEm.getHours()) + ':' + p2(S.atualizadoEm.getMinutes());
    S.el.atualizado.textContent = t;
    S.el.ponto.hidden = !S.carregando || S.vista !== 'fila';
  }

  // ---------- busca ----------
  function definirBusca(q) {
    const tinha = !!S.q.trim();
    S.q = q;
    const tem = !!q.trim();
    if (tem && !tinha) S.forcaTodos = true; // ao limpar, a aba lembrada volta sozinha
    S.el.buscaX.hidden = !q.length;
    atualizarChips();
    renderLista();
  }

  function limparBusca(focar) {
    clearTimeout(S.debounce);
    clearTimeout(S.debHist);
    if (S.hist) {
      S.hist = null;
      S.histGer++;
    }
    S.el.busca.value = '';
    definirBusca('');
    if (focar !== false) S.el.busca.focus();
  }

  const letrasDe = (v) => (v.match(/\p{L}/gu) || []).length;

  // Busca nos fechados sozinha, ao parar de digitar (3+ letras); menos que isso some com os fechados.
  function agendarHistorico(v) {
    clearTimeout(S.debHist);
    const t = v.trim();
    if (letrasDe(t) < 3 || /^#?\d+$/.test(t)) {
      if (S.hist) {
        S.hist = null;
        S.histGer++;
        renderLista();
      }
      return;
    }
    if (S.hist && S.hist.q === t) return;
    S.debHist = setTimeout(() => buscarHistorico(t), 700);
  }

  async function buscarHistorico(q) {
    clearTimeout(S.debHist);
    const g = ++S.histGer;
    S.hist = { q, itens: [], carregando: true, erro: null };
    renderLista();
    try {
      const r = await CG.glpi.buscar(CG.radar.consultaHistorico(q, new Date()), { sort: 15, order: 'DESC' });
      if (g !== S.histGer) return;
      const tag = CG.norm(CG.cfg.TAG_TAREFA);
      S.hist.itens = r.linhas.map((l) => CG.radar.normalizar(l, CG.norm(CG.glpi.col(l, 'Título', 'Título')).includes(tag) ? 'tarefa' : 'email'));
      S.hist.carregando = false;
    } catch (e) {
      if (g !== S.histGer) return;
      S.hist.carregando = false;
      S.hist.erro = e && e.message ? e.message : 'Não foi possível buscar nos fechados.';
    }
    if (ativo()) renderLista();
  }

  function aoEnter() {
    const v = S.el.busca.value.trim();
    if (!v) return;
    if (/^#?\d+$/.test(v)) {
      location.href = '/front/ticket.form.php?id=' + v.replace('#', '');
      return;
    }
    if (letrasDe(v) >= 3 && !(S.hist && S.hist.q === v && !S.hist.erro)) buscarHistorico(v);
  }

  // ---------- carga ----------
  // Se o mundo escolhido está vazio e o outro não, abre o outro (só até a pessoa escolher).
  function escolherMundoInicial() {
    if (S.mundoManual) return;
    const n = (m) => S.itens.filter((i) => i.tipo === MUNDOS[m].tipo).length;
    const outro = S.mundo === 'chamados' ? 'tarefas' : 'chamados';
    if (!n(S.mundo) && n(outro)) {
      S.mundo = outro;
      construirChips();
    }
  }

  // Ordem das buscas da fila: mais recentemente modificados primeiro.
  const ORD_FILA = { sort: 19, order: 'DESC' };

  // ---------- elenco (quem é "a gente" e quem é "N2") ----------
  // Guardado só com nomes de colegas da equipe (nunca texto de chamado), válido por 24 h.
  const ELENCO = 'cg.elenco';
  const elencoVale = (e) =>
    !!e && typeof e.em === 'number' && Array.isArray(e.nos) && Array.isArray(e.n2) && e.em <= Date.now() + 60000 && Date.now() - e.em < 24 * CG.H;

  // Elenco válido (em memória ou guardado), ou null se precisa ler a equipe de novo.
  function elencoAtual() {
    if (elencoVale(S.elenco)) return S.elenco;
    let g = null;
    try {
      g = CG.store.get(ELENCO, null);
    } catch (e) {
      g = null;
    }
    if (!elencoVale(g)) return null;
    S.elenco = { nos: g.nos.map(String), n2: g.n2.map(String), em: g.em };
    return S.elenco;
  }

  function guardarElenco(e) {
    try {
      CG.store.set(ELENCO, { nos: e.nos, n2: e.n2, em: e.em });
    } catch (x) {
      /* sem cache: só perde a economia */
    }
  }

  // Assinatura do contexto (o que decide o lado de cada mensagem); '' se não der para calcular.
  function sigDe(ctx) {
    try {
      return CG.glpi._assinatura(ctx);
    } catch (e) {
      return '';
    }
  }
  const sigDoItem = (it) => sigDe(CG.radar.contexto(it, S.elenco));

  // Ainda faltam chegar listas que decidem o que mostrar no mundo atual?
  function aguardandoLista(tipo) {
    if (!S.carregando) return false;
    const c = S.chegou;
    if (!S.mundoManual) return !(c.email && c.tarefa);
    return !c[tipo];
  }

  // Ordem da carga (uma leitura só da busca do usuário): e-mails, tarefas e, só se o elenco não está
  // guardado (ou venceu), a equipe por último. Cada lista é desenhada assim que chega; as linhas do
  // tempo começam a ser lidas por lista (as das tarefas esperam a equipe só quando o elenco falta).
  async function carregar() {
    if (!ativo()) return;
    const ger = ++S.geracao;
    const refresh = !S.primeira;
    S.carregando = true;
    S.prog = null;
    S.erro = null;
    S.chegou = { email: refresh, tarefa: refresh };
    atualizarRotulo();
    if (S.primeira) renderLista();

    const velhos = new Map(S.itens.map((i) => [i.id, i]));
    const t0 = new Date();
    const cons = CG.radar.consultas(t0);
    const comEquipe = !elencoAtual();
    const pedidos = [
      { criterios: cons.emails, opcoes: ORD_FILA },
      { criterios: cons.tarefas, opcoes: ORD_FILA },
    ];
    if (comEquipe) pedidos.push({ criterios: CG.radar.consultaEquipe(t0), opcoes: ORD_FILA, opcional: true });

    // entidade em paralelo: aparece quando chegar, sem segurar a lista (o rótulo vem da própria página)
    Promise.resolve()
      .then(() => CG.glpi.entidade.ler({ doc: document }))
      .then(
        (e) => e,
        () => null
      )
      .then((e) => {
        if (ger !== S.geracao || !ativo()) return;
        S.entidade = e;
        renderEntidade();
      });

    let esperaElenco = comEquipe; // tarefas novas só leem o histórico depois da equipe (ou da falha dela)
    let espera = []; // tarefas que esperam o elenco
    let tarefasNovas = [];
    const chegaram = new Set();
    const entregues = new Set();
    let cadeia = Promise.resolve(); // leituras de histórico, uma lista por vez (mesma pressão de hoje)

    const agendar = (lista) => {
      if (!lista.length) return;
      if (S.prog) S.prog.total += lista.length;
      else S.prog = { feitos: 0, total: lista.length };
      cadeia = cadeia.then(() =>
        CG.pool(
          lista,
          CG.cfg.POOL,
          async (it) => {
            if (ger !== S.geracao) return;
            try {
              const ctx = CG.radar.contexto(it, S.elenco);
              it.tl = await CG.glpi.timelineCache(it.id, it.mod, ctx);
              it.tlSig = sigDe(ctx);
              avaliarItem(it, new Date());
            } catch (e) {
              it.tl = null;
              it.aval = null;
              it.erroTl = e && e.message ? e.message : 'erro';
            }
            if (ger !== S.geracao) return;
            if (S.prog) S.prog.feitos++;
            atualizarLinha(it);
            atualizarChips();
            if (!S.hover && S.prog && S.prog.feitos % CG.cfg.POOL === 0) renderLista();
          },
          CG.cfg.PAUSA_MS
        )
      );
    };

    const lerCache = () => {
      try {
        return CG.glpi.cacheTodos();
      } catch (e) {
        return null;
      }
    };
    // Aproveita o cache cg.tl2 (lido uma vez por lote) para o item; true se usou.
    const doCache = (it, cache, agora) => {
      let g = null;
      try {
        const ctx = CG.radar.contexto(it, S.elenco);
        g = cache ? CG.glpi.cacheLer(it.id, it.mod, ctx, cache) : null;
        if (g) it.tlSig = sigDe(ctx);
      } catch (e) {
        g = null;
      }
      if (!g) return false;
      it.tl = g;
      it.erroTl = null;
      avaliarItem(it, agora);
      return true;
    };

    // Itens novos de uma lista: reaproveita avaliações que não mudaram (memória ou cache); os que
    // mudaram mantêm a leitura antiga até a nova chegar. Devolve os que precisam de leitura.
    const classificar = (novos) => {
      const agora = new Date();
      const cache = lerCache();
      const pend = [];
      for (const it of novos) {
        const v = velhos.get(it.id);
        const esperando = it.tipo === 'tarefa' && esperaElenco;
        if (v && v.mod === it.mod && v.tl && !v.erroTl && (esperando || v.tlSig === sigDoItem(it))) {
          it.tl = v.tl;
          it.tlSig = v.tlSig;
          avaliarItem(it, agora);
          continue;
        }
        if (!esperando && doCache(it, cache, agora)) continue;
        it.aval = v && !v.erroTl ? v.aval || null : null;
        it.tl = v && !v.erroTl ? v.tl : null;
        it.tlSig = v && !v.erroTl ? v.tlSig : undefined;
        it.erroTl = null;
        (esperando ? espera : pend).push(it);
      }
      return pend;
    };

    const listaChegou = (tipo, r) => {
      const linhas = r && Array.isArray(r.linhas) ? r.linhas : [];
      const novos = linhas.map((l) => CG.radar.normalizar(l, tipo));
      if (tipo === 'tarefa') tarefasNovas = novos;
      const pend = classificar(novos);
      S.itens = [...S.itens.filter((i) => i.tipo !== tipo), ...novos];
      S.chegou[tipo] = true;
      S.primeira = false;
      chegaram.add(tipo);
      agendar(pend);
      if (chegaram.size === 2) escolherMundoInicial();
      atualizarRotulo();
      renderTudo();
    };

    // Equipe chegou (ou falhou): fecha o elenco, guarda e reavalia as tarefas que já estão na tela.
    const equipeChegou = (r) => {
      if (r && Array.isArray(r.linhas)) {
        try {
          const fechadas = r.linhas.map((l) => CG.radar.normalizar(l, 'tarefa'));
          S.elenco = Object.assign(CG.radar.elenco([...tarefasNovas, ...fechadas]), { em: Date.now() });
          guardarElenco(S.elenco);
        } catch (e) {
          /* segue com o elenco que tinha (ou sem) */
        }
      }
      esperaElenco = false;
      const agora = new Date();
      const cache = lerCache();
      const aguardavam = new Set(espera);
      espera = [];
      const pend = [];
      for (const it of S.itens) {
        if (it.tipo !== 'tarefa') continue;
        // já lida com o mesmo elenco: o lado de cada mensagem não muda, nada a refazer
        if (!aguardavam.has(it) && it.tl && !it.erroTl && it.tlSig === sigDoItem(it)) continue;
        if (!doCache(it, cache, agora)) pend.push(it);
      }
      agendar(pend);
      atualizarSuave();
    };

    const receber = (i, r) => {
      if (entregues.has(i) || ger !== S.geracao) return;
      if (i === 0) listaChegou('email', r);
      else if (i === 1) listaChegou('tarefa', r);
      else equipeChegou(r);
      entregues.add(i);
    };

    try {
      const res = await CG.glpi.buscarVarias(pedidos, receber);
      if (ger !== S.geracao) return;
      res.forEach((r, i) => receber(i, r)); // garante a entrega de qualquer lista que ainda não veio
    } catch (e) {
      if (ger !== S.geracao) return;
      S.geracao++; // cancela leituras de histórico em andamento
      S.carregando = false;
      S.prog = null;
      S.erro = e && e.message ? e.message : 'O GLPI não devolveu a lista. Tente de novo.';
      if (!refresh) {
        S.itens = [];
        S.primeira = true;
      }
      atualizarRotulo();
      renderTudo();
      return;
    }

    await cadeia;
    if (ger !== S.geracao) return;
    S.atualizadoEm = new Date();
    S.carregando = false;
    S.prog = null;
    atualizarRotulo();
    atualizarSuave();
    try {
      CG.glpi.podarCache(S.itens.map((i) => i.id));
    } catch (e) {
      /* poda é opcional */
    }
  }

  function recalcularLegendas() {
    if (!ativo() || S.primeira) return;
    const agora = new Date();
    for (const it of S.itens) if (it.tl && !it.erroTl) avaliarItem(it, agora);
    atualizarSuave();
  }

  // ---------- visibilidade e teclado ----------
  const ativo = () => !!(S.el && S.el.raiz && S.el.raiz.isConnected);
  // Nosso painel é a aba aberta da página inicial.
  const painelVisivel = () => ativo() && S.el.painel.classList.contains('active');
  const abaDoNavegadorVisivel = () => document.visibilityState !== 'hidden';

  // Voltou para a nossa aba (ou para a aba do navegador): atualiza se está velho.
  function aoMostrar() {
    if (!painelVisivel() || !abaDoNavegadorVisivel() || S.carregando) return;
    if (!S.atualizadoEm || Date.now() - S.atualizadoEm.getTime() > CG.cfg.AUTO_MS) carregar();
    else recalcularLegendas();
  }

  function emCampo(ev) {
    const t = ev.target;
    if (!t || !t.tagName) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable === true;
  }

  // Atalhos só valem com o nosso painel visível e o foco fora de campos (Esc também limpa a nossa busca).
  function aoTecla(ev) {
    if (!painelVisivel()) return;
    if (ev.key === 'Escape') {
      if (S.popAberto) {
        ev.preventDefault();
        definirPopover(false);
        S.el.btAjuda.focus();
      } else if ((S.q.trim() || S.el.busca.value) && (ev.target === S.el.busca || !emCampo(ev))) {
        ev.preventDefault();
        limparBusca(ev.target === S.el.busca);
      }
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey || emCampo(ev)) return;
    const naFila = S.vista === 'fila';
    if (ev.key === '/' && !naFila) return;
    if (ev.key === '/') {
      ev.preventDefault();
      S.el.busca.focus();
    } else if (ev.key >= '1' && ev.key <= '9') {
      if (!naFila) return;
      const a = MUNDOS[S.mundo].abas[Number(ev.key) - 1];
      if (a) {
        ev.preventDefault();
        trocarAba(a.k);
      }
    } else if (ev.key === '[') {
      ev.preventDefault();
      trocarMundo(ORDEM_MUNDOS[0]);
    } else if (ev.key === ']') {
      ev.preventDefault();
      trocarMundo(ORDEM_MUNDOS[1]);
    }
  }

  // Clique fora do popover fecha.
  function aoClicar(ev) {
    if (!S.popAberto || !S.el) return;
    if (S.el.pop.contains(ev.target) || S.el.btAjuda.contains(ev.target)) return;
    definirPopover(false);
  }

  // ---------- montagem do conteúdo ----------
  function montar() {
    const busca = CG.h('input', {
      type: 'text',
      class: 'cg-busca',
      placeholder: 'Buscar número, unidade ou assunto',
      'aria-label': 'Buscar na fila',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const buscaX = CG.h(
      'button',
      { type: 'button', class: 'cg-busca-x', title: 'Limpar busca', 'aria-label': 'Limpar busca', hidden: true, onclick: () => limparBusca() },
      icone('x')
    );
    busca.addEventListener('input', () => {
      buscaX.hidden = !busca.value.length;
      clearTimeout(S.debounce);
      S.debounce = setTimeout(() => definirBusca(busca.value), 120);
      agendarHistorico(busca.value);
    });
    busca.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        aoEnter();
      }
    });
    const buscaBox = CG.h('div', { class: 'cg-busca-box' }, icone('search', 'cg-busca-ic'), busca, buscaX);

    const btAtualizar = CG.h(
      'button',
      { type: 'button', class: 'cg-bt cg-bt-ic', title: 'Atualizar', 'aria-label': 'Atualizar', onclick: () => carregar() },
      icone('refresh')
    );
    const ponto = CG.h('span', { class: 'cg-ponto', title: 'Atualizando', hidden: true });
    const atualizado = CG.h('span');
    const entidade = CG.h('div');
    const lista = CG.h('div', { class: 'cg-lista' });
    const hist = CG.h('div');
    const resp = CG.h('div', { class: 'cg-resp', hidden: true });
    const novo = CG.h('div', { class: 'cg-novo', hidden: true });

    const mundos = {};
    const segEls = ORDEM_MUNDOS.map((m) => {
      const bol = CG.h('span', { class: 'cg-bol' }, '0');
      const bt = CG.h('button', { type: 'button', class: 'cg-seg-bt', 'aria-pressed': 'false', onclick: () => trocarMundo(m) }, icone(MUNDOS[m].ic), MUNDOS[m].tit, bol);
      mundos[m] = { bt, bol };
      return bt;
    });
    const respBt = CG.h('button', { type: 'button', class: 'cg-seg-bt', 'aria-pressed': 'false', onclick: () => trocarVista('respostas') }, icone('messages'), 'Respostas');
    segEls.push(respBt);
    const criarBt = CG.h('button', { type: 'button', class: 'cg-seg-bt', 'aria-pressed': 'false', onclick: () => trocarVista('criar') }, icone('plus'), 'Criar');
    segEls.push(criarBt);

    const chipsBox = CG.h('div', { class: 'cg-chips' });
    const btAjuda = CG.h(
      'button',
      {
        type: 'button',
        class: 'cg-ajuda-bt',
        title: 'Como funciona',
        'aria-label': 'Como funciona',
        'aria-expanded': 'false',
        onclick: () => definirPopover(!S.popAberto),
      },
      icone('help')
    );
    const filtros = CG.h('div', { class: 'cg-filtros' }, chipsBox, btAjuda);
    const cab = cabecalho(colunasFila(S.mundo));
    const card = CG.h('div', { class: 'cg-card' }, cab, lista);
    card.addEventListener('mouseenter', () => (S.hover = true));
    card.addEventListener('mouseleave', () => (S.hover = false));

    const pop = montarPopover();
    const dica = CG.h('div', { class: 'cg-dica', hidden: true });
    dica.addEventListener('mouseenter', () => clearTimeout(S.dicaT));
    dica.addEventListener('mouseleave', () => esconderDica(0));
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !S.dicaScroll) {
      S.dicaScroll = true;
      window.addEventListener('scroll', () => esconderDica(0), true);
    }

    const raiz = CG.h(
      'div',
      { class: 'cg-raiz' },
      CG.h(
        'div',
        { class: 'cg-topo' },
        CG.h('div', { class: 'cg-seg', role: 'group', 'aria-label': 'Chamados, tarefas ou respostas' }, segEls),
        buscaBox,
        CG.h('div', { class: 'cg-acoes' }, CG.h('span', { class: 'cg-sub' }, ponto, atualizado), btAtualizar)
      ),
      entidade,
      filtros,
      card,
      hist,
      resp,
      novo,
      pop,
      dica
    );
    S.el = { raiz, painel: null, busca, buscaBox, buscaX, btAtualizar, btAjuda, atualizado, ponto, entidade, filtros, card, cab, lista, hist, resp, mundos, respBt, criarBt, novo, chipsBox, chips: {}, pop, dica };
    return raiz;
  }

  // ---------- aba "Fila Guarujá" na página inicial ----------
  const ID_PAINEL = 'cg-tab-fila';

  // `.tab-content` do mesmo cartão das abas nativas (irmão do ul, ou o 1º acima dele).
  function acharConteudo(ul) {
    for (let p = ul.parentNode, n = 0; p && n < 4; p = p.parentNode, n++) {
      const c = p.querySelector && p.querySelector('.tab-content');
      if (c) return c;
    }
    return null;
  }

  const filhosComClasse = (pai, cls) => Array.from(pai.children).filter((e) => e.classList && e.classList.contains(cls));

  // Liga a nossa aba e desliga as nativas (só classes; não chama nada do GLPI, que gravaria a aba atual).
  function ativarNossa() {
    const n = S.nav;
    if (!n) return;
    for (const a of Array.from(n.ul.querySelectorAll('.nav-link'))) {
      if (a === n.link) continue;
      a.classList.remove('active');
      if (a.getAttribute('aria-selected') !== null) a.setAttribute('aria-selected', 'false');
    }
    for (const p of filhosComClasse(n.conteudo, 'tab-pane')) {
      if (p !== n.painel) p.classList.remove('active', 'show');
    }
    n.link.classList.add('active');
    n.link.setAttribute('aria-selected', 'true');
    n.link.removeAttribute('tabindex');
    n.painel.classList.add('active', 'show');
    aoMostrar();
  }

  const nossaAtiva = () => !!(S.nav && S.nav.link.classList.contains('active') && S.nav.painel.classList.contains('active'));

  CG.central.iniciarNaHome = function () {
    const ul = document.getElementById('tabspanel');
    if (!ul || S.el || document.getElementById(ID_PAINEL)) return false; // outra tela, ou já montado
    const conteudo = acharConteudo(ul);
    if (!conteudo) return false;

    // o CSS vem do main.js; se não veio, entra aqui (uma vez só)
    const st = document.getElementById('cg-style');
    if (!st || String(st.textContent).indexOf('.cg-raiz') === -1) CG.css(CG.central.estilos);

    lerPref();
    S.q = '';
    S.forcaTodos = false;
    S.mundoManual = false;
    S.popAberto = false;
    S.vista = 'fila';
    S.euLido = false;
    S.hist = null;
    S.hover = false;

    const raiz = montar();
    const painel = CG.h('div', { id: ID_PAINEL, class: 'tab-pane fade', role: 'tabpanel', 'aria-labelledby': 'cg-link-fila' }, raiz);
    const link = CG.h(
      'a',
      {
        id: 'cg-link-fila',
        class: 'nav-link',
        href: '#' + ID_PAINEL,
        role: 'tab',
        'data-bs-toggle': 'tab',
        'data-bs-target': '#' + ID_PAINEL,
        'aria-controls': ID_PAINEL,
        'aria-selected': 'false',
      },
      icone('list-check', 'cg-nav-ic'),
      'Fila Guarujá'
    );
    const li = CG.h('li', { class: 'nav-item', role: 'presentation' }, link);
    ul.insertBefore(li, ul.firstChild);
    conteudo.insertBefore(painel, conteudo.firstChild);
    S.el.painel = painel;
    S.nav = { ul, conteudo, link, painel };

    // Clique na nossa aba: trocamos nós mesmos (o GLPI não conhece este link e tentaria carregá-lo por ajax).
    link.addEventListener(
      'click',
      (ev) => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        ativarNossa();
      },
      true
    );
    // Se alguém voltar para a nossa aba pelo Bootstrap, atualiza se estiver velho.
    ul.addEventListener('shown.bs.tab', (ev) => {
      if (ev.target === link) aoMostrar();
    });

    document.addEventListener('keydown', aoTecla, true);
    document.addEventListener('click', aoClicar, true);
    document.addEventListener('visibilitychange', aoMostrar);
    S.timerAuto = setInterval(() => {
      if (painelVisivel() && abaDoNavegadorVisivel() && !S.carregando) carregar();
    }, CG.cfg.AUTO_MS);
    S.timerPilula = setInterval(() => {
      if (painelVisivel() && abaDoNavegadorVisivel()) recalcularLegendas();
    }, CG.cfg.PILULA_MS);

    construirChips();
    renderTudo();
    atualizarRotulo();
    ativarNossa(); // já chama carregar() via aoMostrar (nada carregado ainda)
    vigiarAbaInicial(ul, conteudo);
    return true;
  };

  // O GLPI pode marcar a aba nativa como ativa um pouco depois de a página carregar. Até a pessoa mexer
  // nas abas (ou até 8 s), se isso acontecer a nossa volta a ser a ativa.
  function vigiarAbaInicial(ul, conteudo) {
    if (typeof MutationObserver !== 'function') return;
    let mexeu = false;
    const mo = new MutationObserver(() => {
      if (!mexeu && !nossaAtiva()) ativarNossa();
    });
    const parar = () => {
      mexeu = true;
      mo.disconnect();
    };
    mo.observe(ul, { attributes: true, attributeFilter: ['class'], subtree: true });
    mo.observe(conteudo, { attributes: true, attributeFilter: ['class'], subtree: true });
    ul.addEventListener('click', parar, true);
    ul.addEventListener('keydown', parar, true);
    setTimeout(parar, 8000);
  }

  // Compatibilidade (botão do topo e Alt+G, enquanto o main.js não os troca): vai para a Fila na página inicial.
  CG.central.abrir = function () {
    if (S.el && S.nav) ativarNossa();
    else if (document.getElementById('tabspanel')) CG.central.iniciarNaHome();
    else location.href = '/front/central.php';
  };
  CG.central.alternar = CG.central.abrir;

  // Conta que abre num perfil sem a Fila (ex. "Abertura de Chamado") mas tem "TI | Atendimento":
  // mostra um botão para trocar. Só troca no clique da pessoa (é o próprio link do menu do GLPI).
  CG.central.PERFIL_FILA = 'TI | Atendimento';
  CG.central.avisarPerfil = function (doc) {
    const d = doc || document;
    if (d.querySelector('.cg-perfil')) return null;
    const alvo = Array.from(d.querySelectorAll('a[href*="newprofile="]')).find((a) => (a.textContent || '').trim() === CG.central.PERFIL_FILA);
    if (!alvo) return null;
    const tog = d.querySelector('header.navbar .user-menu-dropdown-toggle') || d.querySelector('.user-menu-dropdown-toggle');
    const atual = tog ? String(tog.innerText || tog.textContent || '').split('\n').map((s) => s.trim()).filter(Boolean)[0] || '' : '';
    if (!atual || atual === CG.central.PERFIL_FILA) return null;
    if (!d.getElementById('cg-perfil-css')) {
      const st = d.createElement('style');
      st.id = 'cg-perfil-css';
      st.textContent =
        '.cg-perfil{position:fixed;right:20px;bottom:20px;z-index:1060;display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;background:#fff;border:1px solid #e6e7e9;border-radius:10px;box-shadow:0 6px 20px rgba(29,39,59,.12);font-size:13px;color:#1d273b}' +
        '.cg-perfil a{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:8px;background:#206bc4;color:#fff !important;font-weight:600;text-decoration:none}' +
        '.cg-perfil a:hover{background:#1a5aa6}';
      d.head.appendChild(st);
    }
    const caixa = d.createElement('div');
    caixa.className = 'cg-perfil';
    const txt = d.createElement('span');
    txt.textContent = 'Perfil: ' + atual;
    const bt = d.createElement('a');
    bt.href = alvo.getAttribute('href');
    bt.textContent = 'Usar ' + CG.central.PERFIL_FILA;
    caixa.append(txt, bt);
    d.body.appendChild(caixa);
    return caixa;
  };
})();

// ===== lista.js =====
// lista.js — lista de chamados nativa do GLPI (/front/ticket.php) já modificada (ver docs/SPEC.md, "lista.js").
// Só define; quem liga é main.js (CG.lista.iniciar()). Nada daqui grava no GLPI, nem clica em nada dele.
// Texto de chamado fica só na memória da página. Nada vai para o storage.

CG.lista = {};

CG.lista.estilos = `
.cg-col-espera{white-space:nowrap}
.cg-cel-espera{white-space:nowrap;vertical-align:middle}
.cg-esp{display:inline-flex;align-items:center;flex-wrap:nowrap;gap:8px;font-size:12px;line-height:20px}
.cg-esp-t{display:inline-block;min-width:36px;padding:0 8px;border-radius:6px;font-size:12px;font-weight:600;line-height:20px;text-align:center;font-variant-numeric:tabular-nums}
.cg-esp-r{font-size:12px;font-weight:500}
.cg-esp-vermelho .cg-esp-t{background:#fbe9e9;color:#d63939}
.cg-esp-vermelho .cg-esp-r{color:#d63939}
.cg-esp-ambar .cg-esp-t{background:#fef4e0;color:#b45309}
.cg-esp-ambar .cg-esp-r{color:#b45309}
.cg-esp-verde .cg-esp-t{background:#e6f6e9;color:#2fb344}
.cg-esp-verde .cg-esp-r{color:#2fb344}
.cg-esp-neutro .cg-esp-t{background:#edeef0;color:#667382}
.cg-esp-neutro .cg-esp-r{color:#667382}
.cg-lin-vermelho{box-shadow:inset 3px 0 0 #d63939}
.cg-lin-ambar{box-shadow:inset 3px 0 0 #f59f00}
.cg-esp-bts{display:inline-flex;align-items:center;gap:2px}
.cg-esp-bt{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:4px;background:transparent;font-size:16px;line-height:1;cursor:pointer}
.cg-esp-bt:hover{background:rgba(102,115,130,.12)}
.cg-esp-wa{color:#2fb344}
.cg-esp-tm{color:#5b5fc7}
`;

(function () {
  const DEBOUNCE_MS = 60;
  const NIVEIS = ['vermelho', 'ambar', 'verde', 'neutro'];

  const S = {
    ativo: false,
    css: false,
    ger: 0, // sobe quando a tabela é trocada (AJAX do GLPI): leituras antigas se cancelam
    tabela: null,
    regs: [], // {tr, td, primeira, it, tipo} das linhas da tabela atual
    lidos: new Map(), // 'id|mod' -> {tl, em}: linhas do tempo já lidas nesta página (só memória)
    leituras: new Set(),
    obs: null,
    timer: null,
    debounce: null,
  };

  // ---------- util ----------
  const tagDe = (el) => String((el && el.tagName) || '').toLowerCase();
  const ehCelula = (el) => {
    const t = tagDe(el);
    return t === 'td' || t === 'th';
  };
  const propria = (el) => !!(el && el.classList && (el.classList.contains('cg-cel-espera') || el.classList.contains('cg-col-espera')));

  function celulas(tr) {
    return Array.from(tr.children).filter((c) => ehCelula(c) && !propria(c));
  }

  // Texto de um nó: <br> vira quebra de linha; script, style e dicas escondidas ficam de fora.
  function textoNo(no) {
    if (!no) return '';
    if (no.nodeType === 3) return String(no.textContent == null ? '' : no.textContent);
    if (no.nodeType !== 1) return '';
    const t = tagDe(no);
    if (t === 'script' || t === 'style') return '';
    if (t === 'br') return '\n';
    if (no.classList && no.classList.contains('tooltip-invisible')) return '';
    return Array.from(no.childNodes).map(textoNo).join('');
  }

  function textoCelula(el) {
    return textoNo(el)
      .split('\n')
      .map((l) => l.replace(/[\s ]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  }

  const setClasse = (el, nome, ligado) => {
    if (!el) return;
    if (ligado) el.classList.add(nome);
    else el.classList.remove(nome);
  };

  function limpar(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  const ehTarefaPorTitulo = (titulo) => CG.norm(titulo).includes(CG.norm(CG.cfg.TAG_TAREFA));

  function avaliarItem(it, agora) {
    try {
      const r = CG.radar.avaliar(it, it.tl, agora);
      it.aval = r || null;
      it.erroTl = r ? null : 'erro';
    } catch (e) {
      it.aval = null;
      it.erroTl = 'erro';
    }
  }

  // ---------- tabela ----------
  // Cabeçalhos da 1ª linha do thead: {nomes (sem a coluna Espera), idxTit} ou null se não há coluna Título.
  function cabecalhos(tabela) {
    const tr = tabela.querySelector('thead tr');
    if (!tr) return null;
    const ths = celulas(tr);
    const nomes = ths.map((th) => textoCelula(th).replace(/\s+/g, ' ').trim());
    const idxTit = nomes.findIndex((n) => CG.norm(n) === 'titulo');
    return idxTit < 0 ? null : { nomes, idxTit };
  }

  // Coluna "Espera" logo depois do Título, no thead e (se houver) no tfoot. Idempotente.
  function garantirCabecalho(tabela) {
    for (const tr of Array.from(tabela.querySelectorAll('thead tr, tfoot tr'))) {
      if (Array.from(tr.children).some(propria)) continue;
      const ths = celulas(tr);
      const i = ths.findIndex((th) => CG.norm(textoCelula(th)) === 'titulo');
      if (i < 0) continue;
      tr.insertBefore(CG.h('th', { class: 'cg-col-espera' }, 'Espera'), ths[i].nextSibling);
    }
  }

  function idDoLink(a) {
    const m1 = /(\d+)/.exec(a.getAttribute('id') || '');
    if (m1) return Number(m1[1]);
    const m2 = /[?&]id=(\d+)/.exec(a.getAttribute('href') || '');
    return m2 ? Number(m2[1]) : null;
  }

  // Lê uma linha da tabela: devolve {tr, td, primeira, it, tipo} ou null se não for um chamado.
  function lerLinha(tr, cab) {
    const cels = celulas(tr);
    if (cels.length <= cab.idxTit) return null;
    const celTit = cels[cab.idxTit];
    const a = celTit.querySelector('a[id^="Ticket"]') || celTit.querySelector('a[href]');
    if (!a) return null;
    const id = idDoLink(a);
    if (!id) return null;
    const titulo = textoCelula(a);
    const obj = {};
    cab.nomes.forEach((nome, i) => {
      if (!nome || i >= cels.length || Object.prototype.hasOwnProperty.call(obj, nome)) return;
      obj[nome] = i === cab.idxTit ? titulo : textoCelula(cels[i]);
    });
    obj.ID = String(id);
    const tipo = ehTarefaPorTitulo(titulo) ? 'tarefa' : 'email';
    const it = CG.radar.normalizar(obj, tipo);
    const td = CG.h('td', { class: 'cg-cel-espera' });
    tr.insertBefore(td, celTit.nextSibling);
    return { tr, td, primeira: cels[0], it, tipo };
  }

  // ---------- célula "Espera" ----------
  function rotuloDe(it) {
    const k = CG.radar.aba(it);
    if (it.tipo === 'tarefa') {
      if (k === 'testar') return 'Testar';
      if (k === 'responder') return 'Responder';
      if (k === 'cobrar') return 'N2';
      return '—';
    }
    if (k === 'responder') return 'Responder';
    if (k === 'unidade') return 'Unidade';
    return '—';
  }

  function botaoCompartilhar(reg, qual) {
    const wa = qual === 'whatsapp';
    const titulo = wa ? 'Mandar no WhatsApp' : 'Mandar no Teams';
    return CG.h(
      'button',
      {
        type: 'button',
        class: 'cg-esp-bt ' + (wa ? 'cg-esp-wa' : 'cg-esp-tm'),
        title: titulo,
        'aria-label': titulo,
        onclick: (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const c = CG.central && CG.central.compartilhar;
          if (!c) return;
          window.open(wa ? c.whatsapp(reg.it, new Date()) : c.teams(reg.it, new Date()), '_blank', 'noopener');
        },
      },
      CG.h('i', { class: 'ti ti-' + (wa ? 'brand-whatsapp' : 'brand-teams'), 'aria-hidden': 'true' })
    );
  }

  function temCompartilhar() {
    const c = CG.central && CG.central.compartilhar;
    return !!(c && typeof c.whatsapp === 'function' && typeof c.teams === 'function');
  }

  function renderCelula(reg, agora) {
    const it = reg.it;
    const td = reg.td;
    limpar(td);
    let nivel = 'neutro';
    let tempo;
    let rotulo = '';
    let title;
    if (it.erroTl) {
      tempo = '—';
      title = 'Não deu para ler';
    } else {
      let lg;
      try {
        lg = CG.radar.legenda(it, agora);
        title = CG.radar.porque(it, agora);
      } catch (e) {
        lg = { tempo: '—' };
        title = 'Não deu para ler';
      }
      tempo = lg.tempo;
      const sem = tempo === '…' || tempo === '—' || !it.aval;
      if (!sem) {
        nivel = NIVEIS.includes(it.aval.nivel) ? it.aval.nivel : 'neutro';
        rotulo = rotuloDe(it);
      }
    }
    const filhos = [CG.h('span', { class: 'cg-esp-t' }, tempo)];
    if (rotulo) filhos.push(CG.h('span', { class: 'cg-esp-r' }, rotulo));
    if (reg.tipo === 'tarefa' && temCompartilhar()) {
      filhos.push(CG.h('span', { class: 'cg-esp-bts' }, botaoCompartilhar(reg, 'whatsapp'), botaoCompartilhar(reg, 'teams')));
    }
    td.appendChild(CG.h('div', { class: 'cg-esp cg-esp-' + nivel }, filhos));
    td.setAttribute('title', title);
    td.setAttribute('data-cg-nivel', nivel);
    setClasse(reg.primeira, 'cg-lin-vermelho', nivel === 'vermelho');
    setClasse(reg.primeira, 'cg-lin-ambar', nivel === 'ambar');
  }

  // ---------- leitura ----------
  const chaveLida = (it) => it.id + '|' + (it.mod || '');
  const lidoFresco = (e, it) => !!e && (it.mod ? true : Date.now() - e.em < CG.cfg.AUTO_MS);

  async function lerReg(reg, ger) {
    if (ger !== S.ger || !reg.tr.isConnected) return;
    const it = reg.it;
    try {
      const tl = await CG.glpi.timelineCache(it.id, it.mod, CG.radar.contexto(it));
      S.lidos.set(chaveLida(it), { tl, em: Date.now() });
      it.tl = tl;
      avaliarItem(it, new Date());
    } catch (e) {
      it.tl = null;
      it.aval = null;
      it.erroTl = 'erro';
    }
    if (ger !== S.ger || !reg.tr.isConnected) return;
    renderCelula(reg, new Date());
  }

  // ---------- varredura ----------
  function achaTabela() {
    for (const t of Array.from(document.querySelectorAll('table.search-results'))) {
      if (cabecalhos(t)) return t;
    }
    return null;
  }

  // Prepara a tabela (coluna e células) e dispara as leituras que faltam.
  // Idempotente. Devolve uma promessa que termina quando as leituras em andamento terminam.
  function aplicar() {
    const tabela = achaTabela();
    if (!tabela) {
      S.regs = S.regs.filter((r) => r.tr.isConnected);
      return Promise.all(Array.from(S.leituras)).then(() => {});
    }
    if (tabela !== S.tabela) {
      S.tabela = tabela;
      S.ger++;
      S.regs = [];
    }
    if (!S.css) {
      S.css = true;
      CG.css(CG.lista.estilos);
    }
    tabela.setAttribute('data-cg-lista', '1');
    garantirCabecalho(tabela);
    const cab = cabecalhos(tabela);
    S.regs = S.regs.filter((r) => r.tr.isConnected);

    const agora = new Date();
    const novos = [];
    for (const tr of Array.from(tabela.querySelectorAll('tbody tr'))) {
      if (tr.getAttribute('data-cg-lin')) continue;
      let reg = null;
      try {
        reg = lerLinha(tr, cab);
      } catch (e) {
        reg = null;
      }
      tr.setAttribute('data-cg-lin', reg ? '1' : '0');
      if (!reg) continue;
      S.regs.push(reg);
      const lido = S.lidos.get(chaveLida(reg.it));
      if (lidoFresco(lido, reg.it)) {
        reg.it.tl = lido.tl;
        avaliarItem(reg.it, agora);
      } else {
        novos.push(reg);
      }
      renderCelula(reg, agora);
    }


    if (novos.length) {
      const ger = S.ger;
      const p = CG.pool(novos, CG.cfg.POOL, (reg) => lerReg(reg, ger), CG.cfg.PAUSA_MS).then(() => {
        S.leituras.delete(p);
      });
      S.leituras.add(p);
    }
    return Promise.all(Array.from(S.leituras)).then(() => {});
  }

  // Refaz os tempos sem ler a rede.
  function recalcular(agora) {
    const ag = agora instanceof Date ? agora : new Date();
    S.regs = S.regs.filter((r) => r.tr.isConnected);
    for (const r of S.regs) {
      if (r.it.tl && !r.it.erroTl) {
        avaliarItem(r.it, ag);
        renderCelula(r, ag);
      }
    }
  }

  function aoMudar(registros) {
    const lista = Array.from(registros || []);
    if (lista.length && lista.every((r) => r && r.target && r.target.closest && r.target.closest('.cg-cel-espera'))) return;
    clearTimeout(S.debounce);
    S.debounce = setTimeout(() => {
      S.debounce = null;
      if (S.ativo) aplicar();
    }, DEBOUNCE_MS);
  }

  // ---------- ligar / desligar ----------
  CG.lista.iniciar = function () {
    if (!/\/front\/ticket\.php\/?$/.test(String(location.pathname))) return false;
    if (S.ativo) return !!S.tabela;
    S.ativo = true;
    // O GLPI troca a tabela por AJAX (paginar, ordenar, filtrar): observa a página e reaplica.
    if (typeof MutationObserver === 'function' && document.body) {
      S.obs = new MutationObserver(aoMudar);
      S.obs.observe(document.body, { childList: true, subtree: true });
    }
    S.timer = setInterval(() => {
      if (S.ativo && document.visibilityState !== 'hidden') recalcular();
    }, CG.cfg.PILULA_MS);
    aplicar();
    return !!S.tabela;
  };

  CG.lista.parar = function () {
    S.ativo = false;
    S.ger++;
    if (S.obs) S.obs.disconnect();
    S.obs = null;
    clearInterval(S.timer);
    clearTimeout(S.debounce);
    S.timer = S.debounce = null;
  };

  CG.lista.aplicar = aplicar;
  CG.lista.recalcular = recalcular;
})();

// ===== regras.js =====
// regras.js — filtros rápidos da lista de chamados (/front/ticket.php): Mostrar, Status, Pessoa (ver docs/SPEC.md, "regras.js").
// Só define; quem liga é main.js (CG.regras.iniciar()). Um clique monta a busca do GLPI e abre a lista com ela,
// como se a pessoa tivesse mexido nas regras na mão. Critérios que a barra não conhece ficam como estão.
// Nada grava em chamado, nada vai para o storage.

CG.regras = {};

CG.regras.STATUS = [
  { v: 'notold', rot: 'Não solucionado' },
  { v: '2', rot: 'Em atendimento' },
  { v: '4', rot: 'Pendente' },
  { v: '1', rot: 'Novo' },
  { v: '5', rot: 'Solucionado' },
  { v: 'all', rot: 'Todos' },
];
CG.regras.VER = [
  { v: 'tudo', rot: 'Tudo' },
  { v: 'chamados', rot: 'Chamados Guarujá' },
  { v: 'tarefas', rot: 'Tarefas Guarujá' },
];
CG.regras.PESSOA = [
  { v: 'tecnico', rot: 'Técnico', campo: '5' },
  { v: 'requerente', rot: 'Requerente', campo: '4' },
];

CG.regras.estilos = `
.cg-regras{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;margin:0 0 12px;padding:10px 14px;background:#fff;border:1px solid var(--tblr-border-color,#e6e7e9);border-radius:8px}
.cg-rg{display:inline-flex;align-items:center;gap:8px}
.cg-rg-rot{font-size:11px;font-weight:600;color:#667382;text-transform:uppercase;letter-spacing:.03em}
.cg-rg-seg{display:inline-flex;align-items:center;border:1px solid var(--tblr-border-color,#dadfe5);border-radius:4px;overflow:hidden}
.cg-rg-bt{display:inline-flex;align-items:center;height:28px;padding:0 10px;border:0;border-right:1px solid var(--tblr-border-color,#dadfe5);background:transparent;color:#667382;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}
.cg-rg-bt:last-child{border-right:0}
.cg-rg-bt:hover{background:rgba(102,115,130,.08)}
.cg-rg-bt.cg-ativa{background:rgba(32,107,196,.1);color:var(--tblr-primary,#206bc4);font-weight:600}
.cg-rg-sel,.cg-rg-nome{height:28px;border:1px solid var(--tblr-border-color,#dadfe5);border-radius:4px;background:#fff;color:#1d273b;font-size:12px}
.cg-rg-sel{padding:0 6px}
.cg-rg-nome{width:170px;padding:0 8px}
.cg-rg-nome.cg-ativa{border-color:var(--tblr-primary,#206bc4);background:rgba(32,107,196,.06)}
.cg-rg-limpar{height:28px;margin-left:auto;padding:0 6px;border:0;background:transparent;color:#667382;font-size:12px;cursor:pointer}
.cg-rg-limpar:hover{color:var(--tblr-primary,#206bc4);text-decoration:underline}
`;

(function () {
  const R = CG.regras;
  const CHAVE = /^criteria\[(\d+)\](.*)$/;
  const igual = (a, b) => CG.norm(a) === CG.norm(b);

  // Pares [nome, valor] da busca → {grupos: [{rest: [[sufixo, valor]], c: {link, field, searchtype, value}}], outros}.
  R.separar = function (pares) {
    const grupos = new Map();
    const outros = [];
    for (const [k, v] of pares || []) {
      const m = CHAVE.exec(k);
      if (!m) {
        outros.push([k, v]);
        continue;
      }
      if (!grupos.has(m[1])) grupos.set(m[1], { rest: [], c: {} });
      const g = grupos.get(m[1]);
      g.rest.push([m[2], v]);
      const s = /^\[(link|field|searchtype|value)\]$/.exec(m[2]);
      if (s) g.c[s[1]] = String(v);
      else g.complexo = true; // grupo aninhado, meta-critério etc.: nunca é da barra
    }
    const lista = Array.from(grupos.entries())
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, g]) => g);
    return { grupos: lista, outros };
  };

  // Que regra da barra este critério é (ou null se não for nenhuma).
  R.tipoDe = function (g, i) {
    if (g.complexo) return null;
    const c = g.c;
    const f = String(c.field || '');
    const st = c.searchtype || '';
    const link = (c.link || 'AND').toUpperCase();
    if (f === '12' && st === 'equals' && link !== 'AND NOT') return 'status'; // todo status (E/OU) é trocado por um só
    if (i > 0 && link !== 'AND') return null;
    if (f === '80' && st === 'equals' && String(c.value) === String(CG.cfg.ENT_GUARUJA)) return 'chamados';
    if (f === '80' && st === 'under' && String(c.value) === String(CG.cfg.ENT_PRODUTOS)) return 'tarefas-ent';
    if (f === '1' && st === 'contains' && igual(c.value, CG.cfg.TAG_TAREFA)) return 'tarefas';
    const p = R.PESSOA.find((x) => x.campo === f);
    if (p && (st === 'contains' || (st === 'equals' && c.value === 'myself'))) return 'pessoa';
    return null;
  };

  // Estado da barra a partir dos pares da busca atual.
  R.estado = function (pares) {
    const { grupos } = R.separar(pares);
    const e = { ver: 'tudo', status: null, pessoa: null };
    let nStatus = 0;
    grupos.forEach((g, i) => {
      const t = R.tipoDe(g, i);
      if (t === 'status') {
        nStatus++;
        e.status = g.c.value;
      } else if (t === 'chamados') e.ver = 'chamados';
      else if (t === 'tarefas') e.ver = 'tarefas';
      else if (t === 'pessoa' && !e.pessoa) {
        const p = R.PESSOA.find((x) => x.campo === String(g.c.field));
        e.pessoa = { quem: p.v, valor: g.c.value };
      }
    });
    if (nStatus !== 1 || !R.STATUS.some((s) => s.v === e.status)) e.status = null;
    if (e.status == null && nStatus === 0) e.status = 'all'; // sem critério de status o GLPI mostra todos
    return e;
  };

  // Nova lista de pares: tira as regras da barra, põe as do estado `e`, mantém o resto e renumera.
  R.montar = function (pares, e) {
    const { grupos, outros } = R.separar(pares);
    const ficam = grupos.filter((g, i) => R.tipoDe(g, i) == null).map((g) => g.rest);
    const novos = [];
    const crit = (field, searchtype, value) => [
      ['[link]', 'AND'],
      ['[field]', String(field)],
      ['[searchtype]', searchtype],
      ['[value]', String(value)],
    ];
    if (e.ver === 'chamados') novos.push(crit(80, 'equals', CG.cfg.ENT_GUARUJA));
    if (e.ver === 'tarefas') {
      novos.push(crit(80, 'under', CG.cfg.ENT_PRODUTOS));
      novos.push(crit(1, 'contains', CG.cfg.TAG_TAREFA));
    }
    if (e.status && e.status !== 'all') novos.push(crit(12, 'equals', e.status));
    if (e.pessoa && String(e.pessoa.valor || '').trim()) {
      const p = R.PESSOA.find((x) => x.v === e.pessoa.quem) || R.PESSOA[0];
      const valor = String(e.pessoa.valor).trim();
      novos.push(valor === 'myself' ? crit(p.campo, 'equals', 'myself') : crit(p.campo, 'contains', valor));
    }
    const saida = [];
    ficam.concat(novos).forEach((rest, i) => rest.forEach(([suf, v]) => saida.push([`criteria[${i}]${suf}`, v])));
    return saida.concat(outros);
  };

  R.url = function (pares) {
    const q = new URLSearchParams();
    for (const [k, v] of pares) q.append(k, v);
    q.append('reset', 'reset');
    return '/front/ticket.php?' + q.toString();
  };

  // ---------- página ----------
  // Pares do formulário de busca da página (+ ordenação da tabela), sem token, página e reset.
  function lerPares(form) {
    let campos = [];
    if (typeof FormData === 'function' && typeof HTMLFormElement === 'function' && form instanceof HTMLFormElement) {
      campos = Array.from(new FormData(form).entries());
    } else {
      for (const el of Array.from(form.querySelectorAll('input[name], select[name]'))) {
        const tipo = (el.getAttribute('type') || '').toLowerCase();
        if (['button', 'submit', 'reset', 'file'].includes(tipo)) continue;
        if ((tipo === 'checkbox' || tipo === 'radio') && !el.hasAttribute('checked')) continue;
        const v = el.value != null ? el.value : el.getAttribute('value');
        campos.push([el.getAttribute('name'), String(v == null ? '' : v)]);
      }
    }
    const ordens = [];
    document.querySelectorAll('th[data-searchopt-id][data-sort-order]').forEach((th) => {
      const v = (th.getAttribute('data-sort-order') || '').toUpperCase();
      if (v === 'ASC' || v === 'DESC') ordens.push([th.getAttribute('data-searchopt-id'), v]);
    });
    return CG.glpi._montarEstado(campos, ordens);
  }

  R._ir = function (url) {
    location.href = url;
  };

  function segmento(opcoes, ativo, aoEscolher) {
    return CG.h(
      'div',
      { class: 'cg-rg-seg', role: 'group' },
      opcoes.map((o) =>
        CG.h(
          'button',
          { type: 'button', class: 'cg-rg-bt' + (o.v === ativo ? ' cg-ativa' : ''), 'aria-pressed': o.v === ativo ? 'true' : 'false', onclick: () => aoEscolher(o.v) },
          o.rot
        )
      )
    );
  }

  const grupo = (rot, ...filhos) => CG.h('div', { class: 'cg-rg' }, CG.h('span', { class: 'cg-rg-rot' }, rot), filhos);

  R.montarBarra = function (form) {
    const pares = lerPares(form);
    const e = R.estado(pares);
    const ir = (mud) => R._ir(R.url(R.montar(pares, Object.assign({}, e, mud))));

    const pessoaQuem = (e.pessoa && e.pessoa.quem) || 'tecnico';
    const valorNome = e.pessoa && e.pessoa.valor !== 'myself' ? e.pessoa.valor : '';
    const sel = CG.h(
      'select',
      { class: 'cg-rg-sel', 'aria-label': 'Quem' },
      R.PESSOA.map((p) => CG.h('option', { value: p.v, selected: p.v === pessoaQuem }, p.rot))
    );
    const nome = CG.h('input', {
      type: 'search',
      class: 'cg-rg-nome' + (valorNome ? ' cg-ativa' : ''),
      placeholder: 'Nome',
      value: valorNome,
      'aria-label': 'Nome',
    });
    const aplicarNome = () => {
      const v = String(nome.value || '').trim();
      ir({ pessoa: v ? { quem: sel.value || 'tecnico', valor: v } : null });
    };
    nome.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        aplicarNome();
      }
    });
    sel.addEventListener('change', () => {
      if (String(nome.value || '').trim()) aplicarNome();
    });
    const meus = e.pessoa && e.pessoa.valor === 'myself' && e.pessoa.quem === 'tecnico';

    const barra = CG.h(
      'div',
      { class: 'cg-regras', role: 'toolbar', 'aria-label': 'Filtros' },
      grupo('Mostrar', segmento(R.VER, e.ver, (v) => ir({ ver: v }))),
      grupo('Status', segmento(R.STATUS, e.status, (v) => ir({ status: v }))),
      grupo(
        'Pessoa',
        sel,
        nome,
        segmento([{ v: 'meus', rot: 'Meus' }], meus ? 'meus' : null, () => ir({ pessoa: meus ? null : { quem: 'tecnico', valor: 'myself' } }))
      ),
      CG.h('button', { type: 'button', class: 'cg-rg-limpar', onclick: () => ir({ ver: 'tudo', status: 'notold', pessoa: null }) }, 'Limpar')
    );
    return barra;
  };

  R.iniciar = function () {
    if (!/\/front\/ticket\.php\/?$/.test(String(location.pathname))) return false;
    if (document.querySelector('.cg-regras')) return true;
    const form = document.querySelector('form[name="searchformticket"]');
    if (!form || !form.parentNode) return false;
    CG.css(R.estilos);
    form.parentNode.insertBefore(R.montarBarra(form), form);
    return true;
  };
})();

// ===== chamado.js =====
// chamado.js — faixa de situação no topo da tela do chamado (ver docs/SPEC.md, "chamado.js").
// Só em /front/ticket.form.php?id=N. Lê a própria página (sem rede): a linha do tempo já está nela.
// Mostra há quanto tempo o chamado está parado e quem tem que agir. Nada é clicado nem enviado no GLPI.
// Nada de texto de chamado vai para storage ou log.
// Também: ao enviar o formulário de criar, guarda só o horário em sessionStorage (cg:criado); na tela
// do chamado novo, mostra a barra "Chamado #N criado" com WhatsApp e Teams (nada é enviado sozinho).
CG.chamado = CG.chamado || {};

(function (C) {
  const h = (...a) => CG.h(...a);
  const icone = (nome) => h('i', { class: 'ti ti-' + nome, 'aria-hidden': 'true' });

  // Mesmas cores da Fila.
  C.CORES = { vermelho: '#d63939', ambar: '#f59f00', verde: '#2fb344', neutro: '#667382' };

  C.estilos = [
    '.cg-faixa{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0 0 8px;padding:8px 12px;background:#fff;border:1px solid #e6e7e9;border-radius:8px;font-size:13px;color:#1d273b}',
    '.cg-faixa.cg-oculta{display:none}',
    '.cg-fx-tempo{flex:none;padding:2px 9px;border-radius:6px;font-size:13px;font-weight:600;line-height:1.5;white-space:nowrap;cursor:help;background:#eceef0;color:' + C.CORES.neutro + '}',
    '.cg-fx-vermelho{background:#fbe9e9;color:' + C.CORES.vermelho + '}',
    '.cg-fx-ambar{background:#fff3d9;color:#b36b00}',
    '.cg-fx-verde{background:#e6f6e9;color:#1f8a33}',
    '.cg-fx-acao{font-weight:600}',
    '.cg-fx-leg{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:' + C.CORES.neutro + '}',
    '.cg-fx-dir{display:flex;gap:6px;margin-left:auto}',
    '.cg-fx-btn{display:inline-flex;align-items:center;gap:4px}',
    '.cg-fx-wa i{color:#16a34a}',
    '.cg-fx-tm i{color:#5b5fc7}',
    '.cg-criado{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0 0 8px;padding:8px 12px;background:#e6f6e9;border:1px solid #b9e2c1;border-radius:8px;font-size:13px;color:#1d273b}',
    '.cg-cr-ok{display:inline-flex;align-items:center;gap:6px;font-weight:600;color:#1f8a33}',
    '.cg-cr-ok i{font-size:18px}',
    '.cg-cr-x{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:6px;background:none;font-size:18px;line-height:1;color:#667382;cursor:pointer;transition:all 120ms}',
    '.cg-cr-x:hover{background:rgba(0,0,0,.06);color:#1d273b}',
  ].join('\n');

  // ---------- leitura da página ----------

  const ROTA = /\/front\/ticket\.form\.php\/?$/;

  // Número do chamado na URL (?id=N), ou '' se não for numérico.
  C.idAtual = function () {
    const id = new URLSearchParams(location.search).get('id');
    return id && /^\d+$/.test(id) && Number(id) > 0 ? id : '';
  };

  // Tela de criar chamado: a mesma rota, sem ?id= numérico.
  function naRotaCriar() {
    return ROTA.test(location.pathname) && !C.idAtual();
  }

  function naRota() {
    return ROTA.test(location.pathname) && !!C.idAtual();
  }

  // Campo do título (se a tela o tem); senão o título da aba: "Chamado (#N) - <título> - GLPI".
  C.lerTitulo = function () {
    const campo = document.querySelector('input[name="name"]');
    const v = campo ? String(campo.value || '').trim() : '';
    if (v) return v;
    const t = String(document.title || '').trim();
    const m = /^[^(]*\(#\d+\)\s*-\s*(.*?)\s*-\s*GLPI\s*$/i.exec(t);
    return m ? m[1].trim() : t;
  };

  // Nomes marcados no ator ("requester" = requerente, "assign" = técnico), um por linha.
  function lerAtores(tipo) {
    const sel = document.querySelector('select[data-actor-type="' + tipo + '"]');
    if (!sel) return '';
    const marcadas = sel.selectedOptions && sel.selectedOptions.length !== undefined ? Array.from(sel.selectedOptions) : Array.from(sel.querySelectorAll('option[selected]'));
    return marcadas
      .map((o) => String(o.textContent || '').trim())
      .filter(Boolean)
      .join('\n');
  }

  // Status do GLPI (1 Novo ... 6 Fechado) pelo select do formulário do chamado.
  function lerStatus() {
    const sel = document.querySelector('select[name="status"]');
    if (!sel) return { num: 0, txt: '' };
    const op = (sel.selectedOptions && sel.selectedOptions[0]) || sel.querySelector('option[selected]');
    const bruto = op ? op.getAttribute('value') : sel.value;
    const n = parseInt(bruto == null ? sel.value : bruto, 10);
    return { num: n >= 1 && n <= 6 ? n : 0, txt: op ? String(op.textContent || '').trim() : '' };
  }

  // Item no formato da Fila, só com o que a página tem.
  C.lerItem = function () {
    const titulo = C.lerTitulo();
    const st = lerStatus();
    return {
      tipo: titulo.toLowerCase().includes(CG.cfg.TAG_TAREFA.toLowerCase()) ? 'tarefa' : 'email',
      id: Number(C.idAtual()),
      titulo,
      status: st.num,
      statusTxt: st.txt,
      statusOm30: '',
      requerente: lerAtores('requester'),
      tecnico: lerAtores('assign'),
    };
  };

  C.avaliar = function (item, agora) {
    try {
      const tl = CG.glpi.parseTimeline(document, CG.radar.contexto(item));
      item.aval = CG.radar.avaliar(item, tl, agora);
      item.erroTl = null;
    } catch (e) {
      item.aval = null;
      item.erroTl = 'erro';
    }
    return item;
  };

  // ---------- textos ----------

  const ACOES = {
    email: { responder: 'Responder', unidade: 'Esperando unidade' },
    tarefa: { testar: 'Testar', responder: 'Responder', cobrar: 'Esperando N2' },
  };

  C.acao = function (item) {
    const por = ACOES[item.tipo] || {};
    return por[CG.radar.aba(item)] || '';
  };

  // Chamado já resolvido ou fechado não tem quem aja: sem faixa.
  C.semPendencia = function (item) {
    return item.status === 6 || (item.status === 5 && item.tipo !== 'tarefa');
  };

  // '12 dias' -> ['12', 'dias']; 'agora', '…', '—' ficam como estão.
  const partesTempo = (t) => {
    const m = /^(\d+)\s+(\S+)$/.exec(String(t == null ? '' : t));
    return m ? m[1] + ' ' + m[2] : String(t == null ? '' : t);
  };

  // ---------- chamado recém-criado ----------

  C.CHAVE_CRIADO = 'cg:criado';
  C.JANELA_CRIADO = 2 * 60 * 1000;

  function sessao() {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch (e) {
      return null;
    }
  }

  // Anota (só o horário) que o formulário de criar foi enviado.
  C.marcarCriado = function () {
    const s = sessao();
    if (!s) return;
    try {
      s.setItem(C.CHAVE_CRIADO, String(new Date().getTime()));
    } catch (e) {
      /* sem storage: só não mostra a barra */
    }
  };

  // Lê e apaga a anotação. true se foi feita há no máximo 2 minutos.
  C.lerCriado = function (agora) {
    const s = sessao();
    if (!s) return false;
    let bruto = null;
    try {
      bruto = s.getItem(C.CHAVE_CRIADO);
      if (bruto == null) return false;
      s.removeItem(C.CHAVE_CRIADO);
    } catch (e) {
      return false;
    }
    const t = Number(bruto);
    const agoraMs = agora instanceof Date ? agora.getTime() : agora == null ? new Date().getTime() : Number(agora);
    return Number.isFinite(t) && agoraMs - t <= C.JANELA_CRIADO;
  };

  // Escuta o envio do formulário de criar. Só observa: não cancela nem envia nada. Fica na fase de
  // subida do documento para ver se alguém do GLPI cancelou o envio (nesse caso não anota).
  C.ouvirCriar = function () {
    if (C._ouvindo) return;
    C._ouvindo = true;
    document.addEventListener('submit', (ev) => {
      const f = ev.target;
      if (!f || f.id !== 'itil-form' || ev.defaultPrevented) return;
      if (!naRotaCriar()) return;
      C.marcarCriado();
    });
  };

  // ---------- desenho ----------

  function botaoCriado(id, qual, titulo) {
    const wa = qual === 'whatsapp';
    return h(
      'button',
      {
        type: 'button',
        class: 'btn btn-sm btn-outline-secondary cg-fx-btn ' + (wa ? 'cg-fx-wa' : 'cg-fx-tm'),
        title: wa ? 'Mandar no WhatsApp' : 'Mandar no Teams',
        onclick: () => {
          const R = CG.respostas;
          const texto = R.textoCompartilhar({ tipo: 'chamado', id, titulo: titulo != null ? titulo : C.lerTitulo() });
          window.open(wa ? R.urlWhatsApp(texto) : R.urlTeams({ id, texto }), '_blank', 'noopener');
        },
      },
      icone(wa ? 'brand-whatsapp' : 'brand-teams'),
      wa ? 'WhatsApp' : 'Teams'
    );
  }

  // Barra "Chamado #N criado" no topo da coluna da esquerda, acima da faixa. Só se a anotação de
  // criado foi lida (C._criado) e a pessoa ainda não fechou. Idempotente.
  C.montarCriado = function () {
    const st = C._criado;
    if (!st || st.fechado || !naRota()) return null;
    const esq = document.querySelector('.itil-left-side');
    if (!esq) return null;
    const ja = esq.querySelector('.cg-criado');
    if (ja) return ja;
    const faixa = esq.querySelector('.cg-faixa');
    const tl = esq.querySelector('.itil-timeline');
    const ref = faixa && faixa.parentNode ? faixa : tl;
    if (!ref || !ref.parentNode) return null;
    if (!C._cssOk) {
      CG.css(C.estilos);
      C._cssOk = true;
    }
    const barra = C.barraCriado(C.idAtual(), null, st);
    ref.parentNode.insertBefore(barra, ref);
    try {
      const dir = getComputedStyle(ref.parentNode).flexDirection;
      barra.style.order = dir === 'column-reverse' ? '100' : '-100';
    } catch (e) {
      /* sem estilo calculado (testes): fica antes da faixa */
    }
    return barra;
  };

  // A barra em si: "Chamado #N criado", WhatsApp, Teams e ×. titulo null = lê da página.
  C.barraCriado = function (id, titulo, st) {
    const barra = h(
      'div',
      { class: 'cg-criado', role: 'status' },
      h('span', { class: 'cg-cr-ok' }, icone('circle-check'), 'Chamado #' + id + ' criado'),
      h('div', { class: 'cg-fx-dir' }, botaoCriado(id, 'whatsapp', titulo), botaoCriado(id, 'teams', titulo)),
      h(
        'button',
        {
          type: 'button',
          class: 'cg-cr-x',
          title: 'Fechar',
          'aria-label': 'Fechar',
          onclick: () => {
            st.fechado = true;
            barra.remove();
          },
        },
        '×'
      )
    );
    return barra;
  };

  // Depois de Adicionar, o GLPI pode voltar para o formulário vazio (em vez de abrir o chamado novo)
  // com a mensagem "Item adicionado com sucesso" e um link para o chamado. Acha esse link.
  C.criadoNaMensagem = function (doc) {
    const d = doc || document;
    for (const a of d.querySelectorAll('a')) {
      const m = /ticket\.form\.php\?id=(\d+)/.exec(a.getAttribute('href') || '');
      if (!m) continue;
      let p = a.parentNode;
      let naMensagem = false;
      while (p && p !== d) {
        const cls = typeof p.className === 'string' ? p.className : '';
        if (p.id === 'messages_after_redirect' || /(^|\s)toast(-body)?(\s|$)/.test(cls) || /(^|\s)alert(\s|$)/.test(cls)) {
          naMensagem = true;
          break;
        }
        p = p.parentNode;
      }
      if (!naMensagem) continue;
      const titulo = String(a.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(new RegExp('\\s*\\(' + m[1] + '\\)$'), '');
      return { id: m[1], titulo };
    }
    return null;
  };

  // Na tela de criar: põe a barra acima do formulário, se a mensagem de sucesso trouxer o chamado.
  C.montarCriadoNaCriar = function () {
    const st = C._criado;
    if (!st || st.fechado || !naRotaCriar()) return null;
    const ja = document.querySelector('.cg-criado');
    if (ja) return ja;
    const novo = C.criadoNaMensagem(document);
    if (!novo) return null;
    const ref = document.querySelector('.itil-left-side') || document.querySelector('form[id="itil-form"]');
    if (!ref || !ref.parentNode) return null;
    if (!C._cssOk) {
      CG.css(C.estilos);
      C._cssOk = true;
    }
    const barra = C.barraCriado(novo.id, novo.titulo, st);
    if (ref.classList && ref.classList.contains('itil-left-side')) ref.insertBefore(barra, ref.firstChild || null);
    else ref.parentNode.insertBefore(barra, ref);
    return barra;
  };

  function botaoCompartilhar(item, qual) {
    const wa = qual === 'whatsapp';
    return h(
      'button',
      {
        type: 'button',
        class: 'btn btn-sm btn-outline-secondary cg-fx-btn ' + (wa ? 'cg-fx-wa' : 'cg-fx-tm'),
        title: wa ? 'Mandar no WhatsApp' : 'Mandar no Teams',
        onclick: () => {
          const c = CG.central.compartilhar;
          window.open(wa ? c.whatsapp(item, new Date()) : c.teams(item, new Date()), '_blank', 'noopener');
        },
      },
      icone(wa ? 'brand-whatsapp' : 'brand-teams'),
      wa ? 'WhatsApp' : 'Teams'
    );
  }

  C.desenhar = function (faixa, item, agora) {
    faixa.textContent = '';
    faixa.classList.toggle('cg-oculta', C.semPendencia(item));
    faixa.setAttribute('title', CG.radar.porque(item, agora));
    const lg = CG.radar.legenda(item, agora);
    const semNivel = lg.tempo === '…' || lg.tempo === '—' || !item.aval;
    const nivel = semNivel ? 'neutro' : item.aval.nivel || 'neutro';
    const acao = C.acao(item);
    faixa.appendChild(h('span', { class: 'cg-fx-tempo cg-fx-' + nivel }, partesTempo(lg.tempo)));
    if (acao) faixa.appendChild(h('span', { class: 'cg-fx-acao' }, acao));
    faixa.appendChild(h('span', { class: 'cg-fx-leg' }, lg.texto));
    if (item.tipo === 'tarefa' && CG.central && CG.central.compartilhar) {
      faixa.appendChild(h('div', { class: 'cg-fx-dir' }, botaoCompartilhar(item, 'whatsapp'), botaoCompartilhar(item, 'teams')));
    }
  };

  // Lê a página de novo e redesenha a faixa (o tempo anda; a linha do tempo pode ter mudado).
  C.atualizar = function () {
    const st = C._st;
    if (!st) return;
    const agora = new Date();
    C.desenhar(st.faixa, C.avaliar(C.lerItem(), agora), agora);
    st.t = agora.getTime();
  };

  // Põe a faixa antes da linha do tempo. Idempotente (marca data-cg-chamado). Sem a estrutura, não faz nada.
  C.montar = function () {
    if (!naRota()) return false;
    const esq = document.querySelector('.itil-left-side');
    if (!esq) return false;
    if (esq.getAttribute('data-cg-chamado') && esq.querySelector('.cg-faixa')) return true;
    const tl = esq.querySelector('.itil-timeline');
    if (!tl || !tl.parentNode) return false;
    if (!C._cssOk) {
      CG.css(C.estilos);
      C._cssOk = true;
    }
    const faixa = h('div', { class: 'cg-faixa', role: 'status' });
    esq.setAttribute('data-cg-chamado', '1');
    tl.parentNode.insertBefore(faixa, tl);
    // A coluna do GLPI costuma ser flex column-reverse (o primeiro filho fica embaixo, perto do
    // "Responder"). A ordem põe a faixa no topo nos dois sentidos.
    try {
      const dir = getComputedStyle(tl.parentNode).flexDirection;
      faixa.style.order = dir === 'column-reverse' ? '99' : '-99';
    } catch (e) {
      /* sem estilo calculado (testes): fica antes da linha do tempo */
    }
    C._st = { faixa, t: 0 };
    C.atualizar();
    return true;
  };

  // O conteúdo do chamado chega por ajax e é trocado ao mudar de aba: vigia, monta de novo se sumir
  // e atualiza o tempo a cada CG.cfg.PILULA_MS.
  C.iniciar = function () {
    if (C._ativo) return;
    if (naRotaCriar()) {
      // Tela de criar: escuta o envio. Se a pessoa voltou para cá, a criação anterior não deu certo.
      C.ouvirCriar();
      // Anotação recente: ou a criação falhou (sem mensagem de sucesso, nada aparece) ou o GLPI
      // voltou para cá com o link do chamado novo (a barra aparece acima do formulário).
      C._criado = C.lerCriado() ? { fechado: false } : null;
      if (C._criado) {
        let n = 0;
        const tentar = () => {
          try {
            if (C.montarCriadoNaCriar()) return;
          } catch (e) {
            /* tela diferente do esperado */
          }
          if (++n < 20) C._timerCriar = setTimeout(tentar, 500);
        };
        tentar();
      }
      return;
    }
    if (!naRota()) return;
    C._ativo = true;
    C._criado = C.lerCriado() ? { fechado: false } : null;
    const volta = () => {
      try {
        const ok = C.montar();
        if (ok) C.montarCriado();
        if (ok && C._st && new Date().getTime() - C._st.t >= CG.cfg.PILULA_MS) C.atualizar();
      } catch (e) {
        /* tela diferente do esperado: tenta de novo no próximo ciclo */
      }
      C._timer = setTimeout(volta, 1500);
    };
    volta();
  };

  C.parar = function () {
    clearTimeout(C._timer);
    clearTimeout(C._timerCriar);
    C._timer = null;
    C._ativo = false;
  };
})(CG.chamado);

// ===== main.js =====
// main.js — inicialização (ver docs/SPEC.md). Único módulo que executa algo no carregamento.
// O GLPI já abre modificado: cada tela liga a sua parte, sem botão para abrir painel.
(function iniciar() {
  if (!document.querySelector('.user-menu-dropdown-toggle')) return; // tela de login: não monta nada
  if (document.documentElement.hasAttribute('data-cg')) return; // já montado
  document.documentElement.setAttribute('data-cg', '1');

  // Uma parte com erro não derruba as outras.
  const ligar = (fn) => {
    try {
      fn();
    } catch (e) {
      /* segue sem essa parte */
    }
  };

  // Dentro do quadro da aba Criar (Fila): sem menu/topo do GLPI e sem o aviso de perfil.
  let embutido = false;
  ligar(() => (embutido = CG.central.modoEmbutido()));
  if (!embutido) ligar(() => CG.central.avisarPerfil());

  const p = location.pathname;
  if (/\/front\/central\.php$/.test(p)) ligar(() => CG.central.iniciarNaHome());
  if (/\/front\/ticket\.php$/.test(p)) {
    ligar(() => CG.regras.iniciar());
    ligar(() => CG.lista.iniciar());
  }
  if (/\/front\/ticket\.form\.php$/.test(p)) {
    ligar(() => CG.chamado.iniciar());
    ligar(() => CG.respostas.iniciar());
  }

  // Alt+G: volta para a Fila (página inicial).
  document.addEventListener('keydown', (ev) => {
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && (ev.key === 'g' || ev.key === 'G' || ev.code === 'KeyG')) {
      ev.preventDefault();
      if (/\/front\/central\.php$/.test(location.pathname)) {
        const aba = document.querySelector('[data-bs-target="#cg-tab-fila"]');
        if (aba) aba.click();
      } else location.href = '/front/central.php';
    }
  });
})();
})();
