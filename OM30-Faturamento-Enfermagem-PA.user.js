// ==UserScript==
// @name         OM30 - Faturamento Enfermagem PA
// @namespace    om30-guaruja
// @version      1.0.1
// @description  Prontuário do Pronto Atendimento: quando quem atende NÃO é médico, tira o 0301060096 (atendimento médico) que o sistema coloca sozinho no Faturamento BPA e inclui o 0301040079 (escuta inicial / acolhimento à demanda espontânea).
// @match        https://guaruja.saudesimples.net/prontuarios*
// @match        https://v3guaruja.saudesimples.net/prontuarios*
// @match        https://guarujahomolog.saudesimples.net/prontuarios*
// @match        https://v3guarujahomolog.saudesimples.net/prontuarios*
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Faturamento-Enfermagem-PA.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Faturamento-Enfermagem-PA.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==
;(function () { try { var v = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?'; document.documentElement.setAttribute('data-om30-v-fatenf', v); } catch (_) {} })(); // versão deste script para o Rastro de Senhas

/*
 * Testado no homolog em 18/12/2026 (feito à mão, mesmo caminho do script):
 *  - linha automática do 0301060096 tirada antes de salvar → o sistema NÃO coloca de volta (salvar e finalizar);
 *  - 0301040079 incluído pelo "+ Incluir procedimento" → gravado no Faturamento BPA;
 *  - finalizar continua encaminhando para o Controle de Salas (Medicação).
 * Só age quando sabe que quem atende não é médico; na dúvida não mexe em nada.
 */
(function () {
  'use strict';
  if (window.__OM30_FAT_ENF_PA__) return;
  window.__OM30_FAT_ENF_PA__ = '1.0.0';

  const COD_MEDICO = '0301060096';
  const COD_ESCUTA = '0301040079';
  const LOG = (...a) => console.log('[OM30 Faturamento Enfermagem]', ...a);

  const ehPa = () => {
    const tipo = document.querySelector('input[name="prontuariavel_type_atual"]');
    if (tipo) return tipo.value === 'AtendimentoPa';
    return /prontuariavel_type=AtendimentoPa/.test(location.search);
  };
  const sem = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

  // Especialidade de quem está atendendo. Vazio = não sei (aí não mexe).
  function especialidade() {
    const sel = document.querySelector('select[name="prontuario[ocupacao_id]"]');
    if (sel && sel.selectedIndex >= 0) {
      const t = sem(sel.options[sel.selectedIndex].text);
      if (t) return t;
    }
    // Campo "Profissional/Especialidade" do Faturamento BPA já vem com "NOME - ESPECIALIDADE".
    const sec = secaoBpa();
    if (sec) {
      for (const p of sec.querySelectorAll('.token-input-list li p, li[class*="token-input-token"] p')) {
        const t = sem(p.textContent);
        const i = t.lastIndexOf(' - ');
        if (i > 0) return t.slice(i + 3);
      }
    }
    return '';
  }
  const naoMedico = esp => !!esp && !/MEDIC/.test(esp);

  function secaoBpa() {
    const campo = document.getElementById('prontuario_procedimento_faturamento');
    return campo ? (campo.closest('.portlet') || campo.closest('form')) : null;
  }
  const linhas = () => [...document.querySelectorAll('input[name*="procedimentos_lancamentos_bpa"][name$="[procedimento_token]"]')]
    .map(i => ({ tr: i.closest('tr'), cod: String(i.value || '').slice(0, 10), auto: (i.closest('tr').querySelector('input[name$="[automatico]"]') || {}).value === 'true' }));

  function tirarMedico() {
    let n = 0;
    for (const l of linhas()) if (l.auto && l.cod === COD_MEDICO && l.tr) { l.tr.remove(); n++; }
    if (n) LOG('tirado', COD_MEDICO, '(automático) x' + n);
    return n;
  }

  let incluindo = false;
  async function incluirEscuta() {
    if (incluindo || linhas().some(l => l.cod === COD_ESCUTA)) return;
    const $ = window.jQuery;
    const campo = $ && $('#prontuario_procedimento_faturamento');
    const cfg = campo && campo.length && campo.data('settings');
    if (!cfg || typeof campo.tokenInput !== 'function') { LOG('campo de procedimento não encontrado'); return; }
    incluindo = true;
    try {
      let url = typeof cfg.url === 'function' ? cfg.url.call(campo[0]) : cfg.url;
      if (!url) { LOG('sem endereço de busca do procedimento'); return; }
      url += (url.includes('?') ? '&' : '?') + encodeURIComponent(cfg.queryParam || 'q') + '=' + COD_ESCUTA;
      const r = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      let lista = await r.json();
      if (typeof cfg.onResult === 'function') lista = cfg.onResult(lista) || lista;
      const prop = cfg.propertyToSearch || 'name';
      const item = (Array.isArray(lista) ? lista : []).find(x => String(x[prop] || x.name || '').startsWith(COD_ESCUTA));
      if (!item) { LOG('procedimento', COD_ESCUTA, 'não encontrado na busca'); return; }
      campo.tokenInput('clear');
      campo.tokenInput('add', item);
      const sec = secaoBpa();
      const botao = sec && [...sec.querySelectorAll('a,button')].find(a => /Incluir procedimento/i.test(a.textContent));
      if (!botao) { LOG('botão Incluir procedimento não encontrado'); return; }
      botao.click();
      await new Promise(res => setTimeout(res, 300));
      LOG(linhas().some(l => l.cod === COD_ESCUTA) ? 'incluído ' + COD_ESCUTA : 'não consegui incluir ' + COD_ESCUTA);
    } catch (e) {
      LOG('erro ao incluir', COD_ESCUTA, e);
    } finally {
      incluindo = false;
    }
  }

  async function ajustar() {
    if (!ehPa() || !document.getElementById('prontuario_procedimento_faturamento')) return;
    const esp = especialidade();
    if (!naoMedico(esp)) return;
    const tirou = tirarMedico();
    // Só inclui a escuta quando o sistema tinha posto o atendimento médico (atendimento novo),
    // para não duplicar nem mexer no que o profissional já lançou.
    if (tirou) await incluirEscuta();
  }

  let t = null;
  const agendar = () => { clearTimeout(t); t = setTimeout(ajustar, 400); };
  agendar();
  setTimeout(agendar, 2000);
  new MutationObserver(m => {
    if (m.some(x => [...x.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('tr') || n.querySelector?.('input[name$="[automatico]"]'))))) agendar();
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
