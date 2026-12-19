// ==UserScript==
// @name         OM30 - Filtro de Dia Controle de Salas
// @namespace    https://om30.com.br/
// @version      1.6.1
// @description  Substitui o filtro visual nativo por um filtro OM30 compacto de data, mantendo a escolha e o estado “Aplicado” persistente até a data ser alterada.
// @author       OM30
// @match        https://guaruja.saudesimples.net/aplicacoes_medicamentos*
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Filtro-Dia-Controle-Salas.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Filtro-Dia-Controle-Salas.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==
;(function () { try { var v = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?'; document.documentElement.setAttribute('data-om30-v-filtrodia', v); } catch (_) {} })(); // versão deste script para o Rastro de Senhas

(function () {
  'use strict';

  const KEY = 'om30_controle_salas_filtro_dia_v3';
  const LEGACY = ['om30_controle_salas_filtro_dia_v2', 'om30_controle_salas_filtro_dia_v1'];
  const state = { applying: false, control: null, fetchVM: null };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function log(...a) { console.log('[OM30 FILTRO DIA]', ...a); }
  function pageOk() { return /^\/aplicacoes_medicamentos(?:\/\d+)?\/?$/.test(location.pathname); }
  function norm(v) { return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase(); }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  function validISO(v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
    const [y,m,d] = v.split('-').map(Number), x = new Date(y,m-1,d);
    return x.getFullYear() === y && x.getMonth() === m-1 && x.getDate() === d;
  }

  function toISO(v) {
    if (!v) return '';
    if (v instanceof Date && !Number.isNaN(v.getTime())) {
      return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;
    }
    const s = String(v).trim();
    if (validISO(s)) return s;
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m && validISO(`${m[3]}-${m[2]}-${m[1]}`) ? `${m[3]}-${m[2]}-${m[1]}` : '';
  }

  function br(iso) { return validISO(iso) ? `${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}` : ''; }
  function sameType(old, iso) { return old instanceof Date ? new Date(`${iso}T00:00:00`) : iso; }

  function readObj(k) {
    try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; }
  }

  function getSaved() {
    let o = readObj(KEY), d = toISO(o?.data || o?.dataInicial);
    if (d) return d;
    for (const k of LEGACY) {
      o = readObj(k); d = toISO(o?.data || o?.dataInicial);
      if (d) { save(d); return d; }
    }
    return '';
  }

  function save(d) {
    if (!validISO(d)) return false;
    localStorage.setItem(KEY, JSON.stringify({ data:d, dataInicial:d, dataFinal:d, salvoEm:new Date().toISOString() }));
    return true;
  }

  function clearSaved() {
    localStorage.removeItem(KEY); LEGACY.forEach(k => localStorage.removeItem(k));
  }

  function roots(vm) {
    const out=[], seen=new Set();
    while (vm && !seen.has(vm)) { seen.add(vm); out.push(vm); vm=vm.$parent; }
    return out;
  }

  function tree(root, limit=180) {
    const out=[], q=[root], seen=new Set();
    while (q.length && out.length < limit) {
      const vm=q.shift(); if (!vm || seen.has(vm)) continue;
      seen.add(vm); out.push(vm); if (Array.isArray(vm.$children)) q.push(...vm.$children);
    }
    return out;
  }

  function findControl() {
    const candidates=[], seen=new Set();
    const test = vm => {
      if (!vm || seen.has(vm)) return; seen.add(vm);
      if (vm.$refs?.filtroMunicipe && vm.$refs?.listagemFila && typeof vm.atualizarListagemFila === 'function') candidates.push(vm);
    };
    for (const seed of document.querySelectorAll('.atualizar-listagem,#btn_filtro_modal,.botao-chamar,.botao-atender')) {
      let n=seed;
      for (let i=0; n && i<15; i++, n=n.parentElement) if (n.__vue__) roots(n.__vue__).forEach(test);
    }
    if (!candidates.length) {
      for (const el of document.querySelectorAll('body *')) if (el.__vue__) roots(el.__vue__).forEach(test);
    }
    return candidates.find(vm => String(vm.salaValorSelecionado||'').includes('medicacao') || String(vm.dataSource||'').includes('/aplicacoes_medicamentos')) || candidates[0] || null;
  }

  async function waitControl() {
    const start=Date.now();
    while (Date.now()-start < 30000 && pageOk()) {
      const c=findControl(); if (c?.$refs?.filtroMunicipe) return c;
      await sleep(250);
    }
    return null;
  }

  function conditionObject(filter) {
    const list=[];
    for (const vm of tree(filter,120)) {
      for (const obj of [vm.conditions, vm.$data?.conditions, vm.$props?.conditions]) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
        const ks=Object.keys(obj).map(norm);
        const score=(ks.some(k=>k.includes('datainicial')||k.includes('datainicio'))?10:0)+(ks.some(k=>k.includes('datafinal')||k.includes('datafim'))?10:0);
        list.push({obj,score});
      }
    }
    return list.sort((a,b)=>b.score-a.score)[0] || null;
  }

  function dateKey(obj, initial) {
    return Object.keys(obj||{}).find(k => {
      const n=norm(k); return initial ? (n.includes('datainicial')||n.includes('datainicio')) : (n.includes('datafinal')||n.includes('datafim'));
    });
  }

  function setDates(filter, iso) {
    let changed=0;
    for (const vm of tree(filter,140)) {
      for (const box of [vm.$data, vm.$props]) {
        if (!box || typeof box !== 'object') continue;
        for (const k of Object.keys(box)) {
          const n=norm(k);
          if (!(n.includes('datainicial')||n.includes('datainicio')||n.includes('datafinal')||n.includes('datafim'))) continue;
          try {
            const v=sameType(box[k], iso);
            if (box === vm.$data && typeof vm.$set === 'function') vm.$set(box,k,v); else box[k]=v;
            changed++;
          } catch {}
        }
      }
    }
    const c=conditionObject(filter);
    if (c?.score >= 20) {
      const a=dateKey(c.obj,true), b=dateKey(c.obj,false);
      if (a) { c.obj[a]=sameType(c.obj[a],iso); changed++; }
      if (b) { c.obj[b]=sameType(c.obj[b],iso); changed++; }
    }
    return changed;
  }

  function currentDates(filter) {
    const c=conditionObject(filter); let a='',b='';
    if (c?.score >= 20) { const ka=dateKey(c.obj,true), kb=dateKey(c.obj,false); if (ka) a=toISO(c.obj[ka]); if (kb) b=toISO(c.obj[kb]); }
    if (a && b) return [a,b];
    for (const vm of tree(filter,120)) {
      for (const box of [vm.$data, vm.$props]) {
        if (!box) continue;
        for (const [k,v] of Object.entries(box)) {
          const n=norm(k); if (!a && (n.includes('datainicial')||n.includes('datainicio'))) a=toISO(v); if (!b && (n.includes('datafinal')||n.includes('datafim'))) b=toISO(v);
        }
      }
      if (a&&b) break;
    }
    return [a,b];
  }

  function findFetch(filter) { return tree(filter,120).find(vm => typeof vm.fetchFilter === 'function') || null; }

  function installHooks(control) {
    const filter=control?.$refs?.filtroMunicipe; if (!filter) return;
    const f=findFetch(filter); state.fetchVM=f;

    if (f && !f.__om30Dia150) {
      const original=f.fetchFilter;
      f.fetchFilter=function(...args) {
        const d=getSaved();
        if (d && !state.applying) setDates(filter,d);
        return original.apply(this,args);
      };
      f.__om30Dia150=true;
    }

    if (!control.__om30Dia150) {
      const original=control.atualizarListagemFila;
      control.atualizarListagemFila=function(...args) {
        const d=getSaved(); if (d) setDates(this.$refs?.filtroMunicipe,d);
        return original.apply(this,args);
      };
      control.__om30Dia150=true;
    }
  }

  async function applySaved(manual=false) {
    if (state.applying) return;
    const d=getSaved(); if (!d) return;
    let c=findControl(); if (!c) c=await waitControl();
    if (!c) throw new Error('Controle de Salas não encontrado.');
    state.control=c; installHooks(c);

    const filter=c.$refs.filtroMunicipe, f=findFetch(filter);
    const [antesInicial, antesFinal]=currentDates(filter);
    const jaEstaAplicado=antesInicial===d && antesFinal===d;

    state.applying=true;
    if (manual) setStatus('', 'loading', d);

    try {
      if (!jaEstaAplicado && !setDates(filter,d)) {
        throw new Error('Campos de Data Inicial/Data Final não encontrados.');
      }

      if (!manual && jaEstaAplicado) {
        setStatus('', 'ok', d);
        log('Data já estava aplicada:', d);
        return;
      }

      for (const vm of tree(filter,120)) {
        if (typeof vm.$nextTick==='function') await new Promise(r=>vm.$nextTick(r));
      }

      await sleep(250);
      let r=f?.fetchFilter ? f.fetchFilter() : c.atualizarListagemFila();
      if (r?.then) await r;

      setStatus('', 'ok', d);
      log(manual ? 'Data aplicada manualmente:' : 'Data restaurada automaticamente:', d);
    } finally {
      state.applying=false;
    }
  }

  function nativeFilterButton(control) {
    return control?.$el?.querySelector?.('#btn_filtro_modal') || document.querySelector('#btn_filtro_modal');
  }

  function hideNativeFilter(control) {
    const btn=nativeFilterButton(control);
    if (!btn) return;
    btn.classList.add('om30fd-native-hidden');
    btn.setAttribute('aria-hidden','true');
    btn.tabIndex=-1;
  }

  function style() {
    if (document.querySelector('#om30fd-style')) return;
    const s=document.createElement('style'); s.id='om30fd-style'; s.textContent=`
#btn_filtro_modal.om30fd-native-hidden{display:none!important}
#om30-filtro-dia{display:block;width:100%;box-sizing:border-box;margin:7px 0 9px;padding:9px 11px;background:#fff;border:1px solid #d5dee8;border-left:3px solid #203a5f;border-radius:5px;font-family:Arial,sans-serif;color:#172033}
#om30-filtro-dia .om30fd-row{display:flex;align-items:flex-end;gap:7px;flex-wrap:wrap}
#om30-filtro-dia .om30fd-field{flex:0 0 178px;min-width:160px}
#om30-filtro-dia label{display:block;margin:0 0 4px;font-size:10px;line-height:1.1;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.25px}
#om30-filtro-dia input{width:100%;height:32px;box-sizing:border-box;border:1px solid #bcc8d6;border-radius:4px;background:#fff;padding:4px 8px;font-size:12px;color:#172033;outline:none}
#om30-filtro-dia input:focus{border-color:#48658a;box-shadow:0 0 0 2px rgba(32,58,95,.08)}
#om30-filtro-dia button{height:32px;border:1px solid #bcc8d6;border-radius:4px;background:#fff;color:#26364b;font-size:10px;font-weight:700;cursor:pointer;padding:0 12px;transition:background .12s,border-color .12s}
#om30-filtro-dia button:hover{background:#f4f7fa;border-color:#9eacbd}
#om30-filtro-dia #om30fd-aplicar{min-width:76px;background:#203a5f;color:#fff;border-color:#203a5f}
#om30-filtro-dia #om30fd-aplicar:hover{background:#192f4d;border-color:#192f4d}
#om30-filtro-dia #om30fd-aplicar:disabled{opacity:.65;cursor:default}
#om30fd-status{display:none;width:100%;margin-top:6px;padding:6px 8px;border-radius:4px;font-size:10px;line-height:1.25}
#om30fd-status.err{display:block;background:#fff4f2;border:1px solid #f1c4be;color:#a53125}
@media(max-width:700px){#om30-filtro-dia .om30fd-field{flex:1 1 170px}#om30-filtro-dia #om30fd-aplicar{flex:1 0 auto}}
`; document.head.appendChild(s);
  }

  function setStatus(msg, cls='', date='') {
    const box=document.querySelector('#om30-filtro-dia'); if (!box) return;
    const st=box.querySelector('#om30fd-status');
    const input=box.querySelector('#om30fd-data');
    const aplicar=box.querySelector('#om30fd-aplicar');
    if (date && input) input.value=date;

    if (aplicar) {
      aplicar.disabled = cls === 'loading';
      aplicar.textContent = cls === 'loading' ? 'Aplicando...' : (cls === 'ok' ? 'Aplicado ✓' : 'Aplicar');
    }

    if (st) {
      st.className = cls === 'err' ? 'err' : '';
      st.textContent = cls === 'err' ? msg : '';
    }
  }

  function mountPanel(control, p) {
    if (!p || !control) return false;

    const nomeLocal=control?.$refs?.selecaoGuiche?.$el;
    if (nomeLocal?.parentNode) {
      if (nomeLocal.nextSibling !== p) nomeLocal.parentNode.insertBefore(p, nomeLocal.nextSibling);
      return true;
    }

    const native=nativeFilterButton(control);
    if (native?.parentNode) {
      if (native.previousSibling !== p) native.parentNode.insertBefore(p,native);
      return true;
    }

    const list=control?.$refs?.listagemFila?.$el;
    if (list?.parentNode) {
      if (list.previousSibling !== p) list.parentNode.insertBefore(p,list);
      return true;
    }
    return false;
  }

  function panel(control) {
    if (!pageOk()) return null;
    style();
    hideNativeFilter(control);

    let p=document.querySelector('#om30-filtro-dia');
    if (!p) {
      const saved=getSaved();
      p=document.createElement('div');
      p.id='om30-filtro-dia';
      p.innerHTML=`<div class="om30fd-row"><div class="om30fd-field"><label>Data da fila</label><input id="om30fd-data" type="date" value="${saved||today()}"></div><button id="om30fd-aplicar" type="button">${saved?'Aplicado ✓':'Aplicar'}</button><button id="om30fd-hoje" type="button">Hoje</button><span id="om30fd-status"></span></div>`;

      const input=p.querySelector('#om30fd-data');
      p.querySelector('#om30fd-aplicar').onclick=async()=>{
        if(!validISO(input.value)) return setStatus('Selecione uma data válida.','err');
        save(input.value);
        try{await applySaved(true);}catch(e){setStatus('Falha: '+e.message,'err',input.value);}
      };
      p.querySelector('#om30fd-hoje').onclick=async()=>{
        input.value=today(); save(input.value);
        try{await applySaved(true);}catch(e){setStatus('Falha: '+e.message,'err',input.value);}
      };
      input.addEventListener('change', ()=>{
        if (input.value !== getSaved()) setStatus('', '', input.value);
        else setStatus('', 'ok', input.value);
      });
      input.addEventListener('keydown', e=>{ if(e.key==='Enter') p.querySelector('#om30fd-aplicar').click(); });
    }

    mountPanel(control,p);

    const saved=getSaved();
    const input=p.querySelector('#om30fd-data');
    if (saved && input && document.activeElement !== input) input.value=saved;

    return p;
  }

  async function init() {
    if (!pageOk()) return;
    style();

    const c=await waitControl();
    if (!c) return;

    state.control=c;
    installHooks(c);
    panel(c);

    if (getSaved()) {
      try { await applySaved(false); } catch(e) { setStatus('Falha: '+e.message,'err',getSaved()); }
    }

    setInterval(()=>{
      if (!pageOk() || state.applying) return;
      const now=findControl(); if (!now) return;

      hideNativeFilter(now);
      panel(now);

      const f=findFetch(now.$refs?.filtroMunicipe);
      if (now!==state.control || f!==state.fetchVM) {
        state.control=now;
        state.fetchVM=f;
        installHooks(now);

        const d=getSaved();
        if (d) setDates(now.$refs?.filtroMunicipe,d);
      }
    },1500);
  }

  window.OM30FiltroDia={ get salvo(){return getSaved();}, aplicar:async d=>{if(d)save(d);return applySaved(true);}, limpar:clearSaved };
  init();
})();