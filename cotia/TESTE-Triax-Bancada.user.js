// ==UserScript==
// @name         TESTE Triax Bancada (Cotia)
// @namespace    https://om30.com.br/
// @version      1.0.0-teste.1
// @description  Selo de teste da atualizacao automatica do Triax. Nao altera o sistema.
// @match        https://cotiahomolog.saudesimples.net/*
// @match        https://guarujahomolog.saudesimples.net/*
// @match        https://v3guarujahomolog.saudesimples.net/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  if (window.top !== window.self || document.getElementById('triax-teste-selo')) return;
  const d = document.createElement('div');
  d.id = 'triax-teste-selo';
  d.dataset.versao = '1.0.0-teste.1';
  d.textContent = 'TESTE TRIAX 1.0.0-teste.1';
  d.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#0f766e;color:#fff;font:600 14px Arial,sans-serif;padding:6px 10px;border-radius:6px;pointer-events:none';
  (document.body || document.documentElement).appendChild(d);
  document.title = 'TESTE 1.0.0-teste.1 | ' + document.title;
})();