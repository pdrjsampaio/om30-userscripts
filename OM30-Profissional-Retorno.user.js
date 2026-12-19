// ==UserScript==
// @name         OM30 - Profissional do Retorno
// @namespace    https://om30.com.br/
// @version      1.0.4
// @description  Exibe o profissional do primeiro atendimento nas linhas marcadas como RETORNO na fila médica.
// @author       Pedro Sampaio - Samp
// @match        https://guaruja.saudesimples.net/prontuarios*
// @match        https://guarujahomolog.saudesimples.net/prontuarios*
// @match        https://guaruja.saudesimples.net/atendimentos/prontuario*
// @match        https://guarujahomolog.saudesimples.net/atendimentos/prontuario*
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Profissional-Retorno.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Profissional-Retorno.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==
;(function () { try { var v = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?'; document.documentElement.setAttribute('data-om30-v-profret', v); } catch (_) {} })(); // versão deste script para o Rastro de Senhas

(() => {
  'use strict';

  if (window.__OM30_PROFISSIONAL_RETORNO_V103__) return;
  window.__OM30_PROFISSIONAL_RETORNO_V103__ = true;

  const clean = v =>
    String(v ?? '').replace(/\s+/g, ' ').trim();

  const norm = v =>
    clean(v)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

  const cache = new Map();

  function acharVueFila() {
    return [...document.querySelectorAll('*')]
      .map(el => el.__vue__)
      .find(vm =>
        vm?.$options?.name === 'collection-with-search-atendimento' &&
        Array.isArray(vm?.$data?.items)
      ) || null;
  }

  function itemDaLinha(row, vm) {
    const cns = clean(row.cells?.[1]?.innerText);

    const nome = clean(
      row.cells?.[2]
        ?.querySelector('span:not(.badge)')
        ?.innerText ||
      row.cells?.[2]?.innerText.replace(/retorno/ig, '')
    );

    return vm.$data.items.find(item =>
      item &&
      String(item.prontuario_com_retorno) === 'true' &&
      (
        (cns && clean(item.codigo_cns) === cns) ||
        (nome && norm(item.nome_municipe) === norm(nome))
      )
    ) || null;
  }

  function parseAtendimento(str) {
    const m = clean(str).match(
      /^(AtendimentoPa|AtendimentoAmbulatorial)#(\d+)$/
    );

    if (!m) return null;

    return {
      tipo: m[1],
      id: m[2]
    };
  }

  function textoHtml(valor) {
    const div = document.createElement('div');
    div.innerHTML = valor || '';
    return clean(div.textContent);
  }

  function extrairNomeProfissional(doc) {
    // Fonte principal: Faturamento BPA -> Profissional/Especialidade.
    // Aqui conseguimos distinguir o médico do atendimento de profissionais
    // de enfermagem que podem aparecer em medicamentos/aplicações.
    const candidatosMedicos = [];

    for (const table of doc.querySelectorAll('table')) {
      const headers = [
        ...table.querySelectorAll('th')
      ].map(th => norm(th.textContent));

      const indiceProfissional =
        headers.findIndex(h =>
          h.includes('PROFISSIONAL/ESPECIALIDADE')
        );

      if (indiceProfissional === -1) {
        continue;
      }

      const indiceProcedimento =
        headers.findIndex(h =>
          h.includes('PROCEDIMENTO')
        );

      for (const tr of table.querySelectorAll('tbody tr')) {
        const cells = [...tr.cells];

        const profissional = clean(
          cells[indiceProfissional]?.textContent
        );

        if (!profissional) continue;

        const procedimento =
          indiceProcedimento >= 0
            ? clean(
                cells[indiceProcedimento]?.textContent
              )
            : '';

        if (
          !/\bM[EÉ]DIC[OA]\b/i.test(profissional)
        ) {
          continue;
        }

        const nome = clean(
          profissional.replace(
            /\s+-\s+M[eé]dic[oa].*$/i,
            ''
          )
        );

        if (!nome) continue;

        candidatosMedicos.push({
          nome,
          profissional,
          procedimento,
          atendimentoMedicoPA:
            /\b0301060096\b/.test(procedimento)
        });
      }
    }

    if (candidatosMedicos.length) {
      const principal =
        candidatosMedicos.find(
          item => item.atendimentoMedicoPA
        ) ||
        candidatosMedicos[0];

      console.log(
        '[OM30 Retorno] Médico localizado pelo faturamento:',
        principal
      );

      return principal.nome;
    }

    // Fallback: atributos data-profissional-* somente quando
    // o próprio CBO identificar que o profissional é médico.
    for (
      const el of doc.querySelectorAll(
        '[data-profissional-nome]'
      )
    ) {
      const nomeRaw = textoHtml(
        el.getAttribute('data-profissional-nome')
      );

      const cboRaw = textoHtml(
        el.getAttribute('data-profissional-cbo')
      );

      if (
        !/\bM[EÉ]DIC[OA]\b/i.test(cboRaw)
      ) {
        continue;
      }

      const nome = clean(
        nomeRaw.replace(
          /^PROFISSIONAL\s*:\s*/i,
          ''
        )
      );

      if (nome) {
        console.log(
          '[OM30 Retorno] Médico localizado pelo atributo:',
          {
            nome,
            cbo: cboRaw
          }
        );

        return nome;
      }
    }

    return '';
  }

  async function buscarProfissional(atendimentoStr) {
    if (cache.has(atendimentoStr)) {
      return cache.get(atendimentoStr);
    }

    const atendimento =
      parseAtendimento(atendimentoStr);

    if (!atendimento) return '';

    const promessa = (async () => {
      const url =
        '/prontuarios/new' +
        '?prontuariavel_id=' +
        encodeURIComponent(atendimento.id) +
        '&prontuariavel_type=' +
        encodeURIComponent(atendimento.tipo);

      try {
        const resp = await fetch(url, {
          credentials: 'same-origin',
          redirect: 'follow'
        });

        if (!resp.ok) {
          console.error(
            '[OM30 Retorno] HTTP',
            resp.status
          );
          return '';
        }

        const html = await resp.text();

        const doc =
          new DOMParser().parseFromString(
            html,
            'text/html'
          );

        const nome =
          extrairNomeProfissional(doc);

        console.log(
          '[OM30 Retorno]',
          atendimentoStr,
          '=>',
          nome || 'NÃO LOCALIZADO'
        );

        return nome;

      } catch (e) {
        console.error(
          '[OM30 Retorno]',
          e
        );

        return '';
      }
    })();

    cache.set(atendimentoStr, promessa);

    return promessa;
  }

  function criarInfo(row) {
    const celula = row.cells?.[2];

    if (!celula) return null;

    let info =
      celula.querySelector(
        '.om30-profissional-retorno'
      );

    if (!info) {
      info =
        document.createElement('div');

      info.className =
        'om30-profissional-retorno';

      Object.assign(info.style, {
        marginTop: '3px',
        fontSize: '11px',
        fontWeight: '700',
        color: '#4f6657'
      });

      celula.appendChild(info);
    }

    return info;
  }

  async function processar() {
    const vm = acharVueFila();

    if (!vm) return;

    const rows = [
      ...document.querySelectorAll(
        'table tbody tr.collection-row'
      )
    ];

    for (const row of rows) {
      if (
        !/\bRETORNO\b/.test(
          norm(row.innerText)
        )
      ) {
        continue;
      }

      if (
        row.dataset.om30ProfissionalCarregado === '1'
      ) {
        continue;
      }

      const item =
        itemDaLinha(row, vm);

      if (!item?.atendimento_str) {
        continue;
      }

      row.dataset.om30ProfissionalCarregado = '1';

      const info =
        criarInfo(row);

      if (!info) continue;

      info.textContent =
        '1º atendimento: consultando...';

      const nome =
        await buscarProfissional(
          item.atendimento_str
        );

      if (nome) {
        info.textContent =
          '1º atendimento: ' + nome;
      } else {
        info.textContent =
          'Profissional não localizado';

        info.style.color = '#8a5555';
      }
    }
  }

  let timer;

  new MutationObserver(() => {
    clearTimeout(timer);

    timer = setTimeout(
      processar,
      250
    );
  }).observe(
    document.documentElement,
    {
      childList: true,
      subtree: true
    }
  );

  setTimeout(processar, 500);
  setTimeout(processar, 1500);
  setTimeout(processar, 3000);

  console.info(
    '[OM30] Profissional do Retorno v1.0.3'
  );
})();
