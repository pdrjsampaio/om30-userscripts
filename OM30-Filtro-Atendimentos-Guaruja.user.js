// ==UserScript==
// @name         OM30 - Filtro de Atendimentos - Guarujá
// @namespace    https://om30.com.br/
// @version      1.4.2
// @description  Mostra somente os setores e salas escolhidos, em ordem, na lista de Atendimentos e na hora de encaminhar.
// @author       Pedro Sampaio / OM30
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Filtro-Atendimentos-Guaruja.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Filtro-Atendimentos-Guaruja.user.js
// @match        https://senhaguaruja.saudesimples.net/atendimentos*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    const APP_ID = 'om30-filtro-atendimentos';
    const BARRA_ID = `${APP_ID}-barra`;
    const ENC_ID = `${APP_ID}-encaminhar`;

    const CORTINA_ID = `${APP_ID}-cortina`;

    if (document.getElementById(CORTINA_ID) || document.getElementById(`${APP_ID}-style`)) return;

    /*
     * Esconde o visual original desde o começo, para ele não piscar antes do novo.
     * Se algo falhar, a própria animação revela a tela em 4 s: ninguém fica sem ela.
     */
    const cortina = document.createElement('style');
    cortina.id = CORTINA_ID;
    cortina.textContent = `
        @keyframes ${APP_ID}-revelar{to{opacity:1;pointer-events:auto}}
        #painel-atendimentos-container,
        #app.proximo_atendimento #painel-atendimento-senhas-container .panel-body{opacity:0;pointer-events:none;animation:${APP_ID}-revelar 0s linear 4s forwards}
    `;
    (document.head || document.documentElement).appendChild(cortina);
    const abrirCortina = () => cortina.remove();

    const comparar = (a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' });

    const texto = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();

    const normalizar = s =>
        s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

    function criar(tag, classe, conteudo) {
        const el = document.createElement(tag);
        if (classe) el.className = classe;
        if (conteudo !== undefined) el.textContent = conteudo;
        if (tag === 'button') el.type = 'button';
        return el;
    }

    /* ---------- Preferências (por pessoa e por unidade, neste navegador) ---------- */

    function resumo(valor) {
        let h = 5381;
        for (const c of valor) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
        return h.toString(36);
    }

    function chavePreferencias() {
        const pessoa = texto(document.querySelector('.site-navbar .dropdown-header'));
        const unidade = texto(document.querySelector('.site-navbar a.nav-link[href="/trocar_unidade_saude"]'));
        return `${APP_ID}:${resumo(`${pessoa}|${unidade}`)}`;
    }

    /* ---------- Estilo ---------- */

    // Fonte à parte: dentro do <style>, o visual só valeria depois de ela baixar.
    const fonte = document.createElement('link');
    fonte.rel = 'stylesheet';
    fonte.href = 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap';
    (document.head || document.documentElement).appendChild(fonte);

    const estilo = document.createElement('style');
    estilo.id = `${APP_ID}-style`;
    estilo.textContent = `
        .${APP_ID}-oculto{display:none!important}

        #${BARRA_ID}{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:0 20px 20px 20px;padding:11px 14px;border-radius:14px;background:linear-gradient(135deg,#172033,#111827);color:#cbd5e1;font-family:'Outfit','Segoe UI',Arial,sans-serif;font-size:14px}
        #${BARRA_ID} img{width:22px;height:27px;object-fit:contain}
        #${BARRA_ID} .om-info{flex:1;min-width:180px;line-height:1.35}
        #${BARRA_ID} .om-info strong{color:#fff;font-weight:600}
        #${BARRA_ID} button{height:36px;padding:0 15px;border:0;border-radius:10px;background:#2563eb;color:#fff;font:600 13px 'Outfit','Segoe UI',Arial,sans-serif;cursor:pointer}
        #${BARRA_ID} button.om-sec{background:rgba(255,255,255,.09);color:#e2e8f0}
        #${BARRA_ID} button:hover{filter:brightness(1.12)}

        #painel-atendimentos-container .categoria-atendimento .card{border:1px solid #dbe3ec!important;border-radius:14px;overflow:hidden;box-shadow:0 3px 12px rgba(15,23,42,.07)}
        #painel-atendimentos-container .categoria-atendimento .card-header{background:#f8fafc!important;border-bottom:1px solid #e2e8f0!important}
        #painel-atendimentos-container .categoria-atendimento .card-body{border:0!important}
        #painel-atendimentos-container .categoria-atendimento h5.om-titulo{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;text-align:left;font-weight:600;color:#1e293b}
        #painel-atendimentos-container .categoria-atendimento h5.om-titulo>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
        #painel-atendimentos-container .categoria-atendimento h5 .senhas-pendentes{flex:none;min-width:30px;padding:4px 9px;border-radius:999px;background:#e2e8f0;color:#64748b!important;text-align:center;font-size:13px;line-height:1.3}
        #painel-atendimentos-container .categoria-atendimento h5 .senhas-pendentes.om-tem{background:#dc2626;color:#fff!important}
        #painel-atendimentos-container .categoria-atendimento .card-text{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
        #painel-atendimentos-container .categoria-atendimento a.btn{border-radius:10px;margin:0}

        #${APP_ID}{position:fixed;top:18px;right:18px;width:430px;max-width:calc(100vw - 36px);max-height:calc(100vh - 36px);z-index:2147483647;display:flex;flex-direction:column;font-family:'Outfit','Segoe UI',Arial,sans-serif;color:#e5e7eb;background:linear-gradient(180deg,#111827 0%,#0b1220 100%);border:1px solid rgba(255,255,255,.10);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.52);overflow:hidden}
        #${APP_ID}[hidden]{display:none}
        #${APP_ID} *{box-sizing:border-box}
        #${APP_ID} .om-head{flex:none;height:70px;padding:0 58px;background:linear-gradient(135deg,#172033,#111827);border-bottom:1px solid rgba(255,255,255,.08);position:relative;display:flex;align-items:center;justify-content:center}
        #${APP_ID} .om-head img{position:absolute;left:20px;width:31px;height:38px;object-fit:contain}
        #${APP_ID} .om-title{font-size:21px;font-weight:700;color:#fff;letter-spacing:-.015em}
        #${APP_ID} .om-close{position:absolute;right:12px;top:19px;width:32px;height:32px;border:0;border-radius:9px;background:rgba(255,255,255,.06);color:#94a3b8;font-size:18px;cursor:pointer}
        #${APP_ID} .om-close:hover{background:rgba(255,255,255,.11);color:#fff}
        #${APP_ID} .om-topo{flex:none;padding:16px 18px 10px}
        #${APP_ID} .om-label{display:block;margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.055em;color:#94a3b8}
        #${APP_ID} select,#${APP_ID} input[type=search]{width:100%;height:42px;border:1px solid #334155;border-radius:10px;background:#0f172a;color:#f8fafc;padding:0 11px;outline:none;font:500 13px 'Outfit','Segoe UI',Arial,sans-serif}
        #${APP_ID} select:focus,#${APP_ID} input[type=search]:focus{border-color:#60a5fa;box-shadow:0 0 0 3px rgba(96,165,250,.12)}
        #${APP_ID} .om-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        #${APP_ID} .om-links{display:flex;align-items:center;gap:14px;margin-top:11px;font-size:12px;color:#94a3b8}
        #${APP_ID} .om-links span{margin-left:auto}
        #${APP_ID} .om-links button{padding:0;border:0;background:none;color:#60a5fa;font:600 12px 'Outfit','Segoe UI',Arial,sans-serif;cursor:pointer}
        #${APP_ID} .om-lista{flex:1;min-height:0;overflow:auto;padding:4px 18px;scrollbar-width:thin;scrollbar-color:#334155 transparent}
        #${APP_ID} .om-setor{margin-bottom:9px;border:1px solid #263449;border-radius:11px;background:#0f172a}
        #${APP_ID} .om-linha{display:flex;align-items:center;gap:6px;padding:9px 10px}
        #${APP_ID} label{display:flex;align-items:center;gap:9px;flex:1;min-width:0;margin:0;cursor:pointer;font-size:13px;line-height:1.3;color:#cbd5e1}
        #${APP_ID} .om-linha label{font-weight:600;color:#fff}
        #${APP_ID} input[type=checkbox]{flex:none;width:17px;height:17px;margin:0;accent-color:#2563eb;cursor:pointer}
        #${APP_ID} .om-mover{flex:none;width:28px;height:28px;border:0;border-radius:8px;background:rgba(255,255,255,.07);color:#cbd5e1;font-size:13px;cursor:pointer}
        #${APP_ID} .om-mover:hover{background:rgba(255,255,255,.14)}
        #${APP_ID} .om-mover:disabled{opacity:.3;cursor:not-allowed}
        #${APP_ID} .om-salas{display:grid;gap:9px;padding:10px 10px 11px 36px;border-top:1px solid rgba(255,255,255,.05)}
        #${APP_ID} .om-vazio{padding:12px;text-align:center;font-size:12px;color:#94a3b8}
        #${APP_ID} .om-pe{flex:none;padding:12px 18px 18px}
        #${APP_ID} .om-status{min-height:18px;margin-bottom:9px;font-size:12px;color:#fbbf24}
        #${APP_ID} .om-actions{display:grid;grid-template-columns:1fr 118px;gap:9px}
        #${APP_ID} .om-actions button{height:43px;border:0;border-radius:10px;background:#2563eb;color:#fff;font:700 12px 'Outfit','Segoe UI',Arial,sans-serif;cursor:pointer}
        #${APP_ID} .om-actions .om-sec{background:#1e293b;color:#cbd5e1}
        #${APP_ID} button:focus-visible,#${BARRA_ID} button:focus-visible,#${APP_ID} input[type=checkbox]:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}

        .${APP_ID}-largo .panel-body{display:grid;grid-template-columns:1fr minmax(0,330px) minmax(0,330px) 1fr;gap:12px}
        .${APP_ID}-largo .panel-body::before,.${APP_ID}-largo .panel-body::after{display:none}
        .${APP_ID}-largo .panel-body>*{grid-column:1/-1}
        .${APP_ID}-largo .panel-body>h1{margin:0 0 8px;font:700 54px/1.1 'Outfit','Segoe UI',Arial,sans-serif;letter-spacing:-.02em;color:#0f172a}
        .${APP_ID}-largo .panel-body>.col-5{max-width:none;width:100%;padding:0;margin:0!important;grid-column:2/4}
        .${APP_ID}-largo .panel-body>.col-5 .btn-block{border-radius:12px;font:600 15px/1.5 'Outfit','Segoe UI',Arial,sans-serif}
        .${APP_ID}-largo .panel-body>.om-metade-1{grid-column:2/3}
        .${APP_ID}-largo .panel-body>.om-metade-2{grid-column:3/4}
        .${APP_ID}-largo .card{margin:0;border:1px solid rgba(255,255,255,.1)!important;border-radius:18px;overflow:hidden;background:linear-gradient(180deg,#111827 0%,#0b1220 100%);box-shadow:0 18px 44px rgba(15,23,42,.28)}
        .${APP_ID}-largo .card-body{padding:0}
        .${APP_ID}-largo .card .form-group{margin:0}
        .${APP_ID}-largo .login-actions{padding:0 20px 20px}
        .${APP_ID}-largo .login-actions .btn{height:50px;border:0;border-radius:12px;background:#2563eb!important;color:#fff;font:700 15px 'Outfit','Segoe UI',Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;box-shadow:none}
        .${APP_ID}-largo .login-actions .btn:hover{filter:brightness(1.1)}
        .${APP_ID}-largo .login-actions .btn:disabled{background:#1e293b!important;color:#64748b;opacity:1;filter:none;cursor:not-allowed}
        #${ENC_ID}{padding:0 20px 14px;font-family:'Outfit','Segoe UI',Arial,sans-serif;color:#e5e7eb}
        #${ENC_ID} [hidden]{display:none!important}
        #${ENC_ID} .om-cabeca{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:0 -20px 16px;padding:14px 20px;background:linear-gradient(135deg,#172033,#111827);border-bottom:1px solid rgba(255,255,255,.08)}
        #${ENC_ID} .om-cabeca img{width:27px;height:33px;object-fit:contain}
        #${ENC_ID} .om-cabeca strong{display:block;color:#fff;font-size:19px;font-weight:700;line-height:1.2}
        #${ENC_ID} .om-cabeca small{color:#94a3b8;font-size:12px}
        #${ENC_ID} .om-cabeca div{flex:1;min-width:170px}
        #${ENC_ID} .om-cabeca button{height:34px;padding:0 13px;border:0;border-radius:10px;background:rgba(255,255,255,.08);color:#e2e8f0;font:600 12px 'Outfit','Segoe UI',Arial,sans-serif;cursor:pointer}
        #${ENC_ID} .om-cabeca button:hover{background:rgba(255,255,255,.15)}
        #${ENC_ID} .om-rotulo{display:block;margin:0 0 8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.055em;color:#94a3b8}
        #${ENC_ID} input{width:100%;height:42px;margin-bottom:10px;padding:0 12px;border:1px solid #334155;border-radius:10px;outline:none;background:#0f172a;color:#f8fafc;font:500 14px 'Outfit','Segoe UI',Arial,sans-serif}
        #${ENC_ID} input:focus{border-color:#60a5fa;box-shadow:0 0 0 3px rgba(96,165,250,.12)}
        #${ENC_ID} .om-setores{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;max-height:244px;margin:0 -6px 16px;padding:3px 6px;overflow:auto;scrollbar-width:thin;scrollbar-color:#334155 transparent}
        #${ENC_ID} .om-setores button{min-height:54px;padding:8px 13px;border:1px solid #263449;border-radius:12px;background:#0f172a;color:#e2e8f0;font:600 14px/1.25 'Outfit','Segoe UI',Arial,sans-serif;text-align:left;cursor:pointer;transition:background .15s,border-color .15s}
        #${ENC_ID} .om-setores small{display:block;margin-top:2px;color:#7c8ba1;font-size:11px;font-weight:500}
        #${ENC_ID} .om-setores button:hover,#${ENC_ID} .om-tipos button:hover{border-color:#60a5fa;background:#15213a}
        #${ENC_ID} .om-tipos{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
        #${ENC_ID} .om-tipos button{flex:1 1 auto;min-height:44px;padding:6px 16px;border:1px solid #263449;border-radius:12px;background:#0f172a;color:#e2e8f0;font:600 14px 'Outfit','Segoe UI',Arial,sans-serif;cursor:pointer}
        #${ENC_ID} .om-setores button[aria-pressed=true],#${ENC_ID} .om-tipos button[aria-pressed=true]{border-color:#3b82f6;background:#2563eb;color:#fff}
        #${ENC_ID} .om-setores button[aria-pressed=true] small{color:#dbeafe}
        #${ENC_ID} .om-vazio{grid-column:1/-1;padding:14px;text-align:center;font-size:13px;color:#94a3b8}
        #${ENC_ID} .om-destino{padding:11px 13px;border:1px solid #263449;border-radius:12px;background:#0f172a;color:#94a3b8;font-size:13px;line-height:1.4}
        #${ENC_ID} .om-destino strong{color:#4ade80;font-weight:600}
        #${ENC_ID} button:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
        @media (max-width:760px){.${APP_ID}-largo .panel-body>.col-5{grid-column:1/-1!important}}
        #${BARRA_ID} .om-busca{display:flex;gap:7px;margin:0}
        #${BARRA_ID} .om-busca input{width:150px;height:36px;padding:0 12px;border:1px solid #334155;border-radius:10px;outline:none;background:#0f172a;color:#f8fafc;font:500 13px 'Outfit','Segoe UI',Arial,sans-serif}
        #${BARRA_ID} .om-busca input:focus{border-color:#60a5fa;box-shadow:0 0 0 3px rgba(96,165,250,.12)}
        #${BARRA_ID} .om-resultado{flex-basis:100%;display:grid;gap:8px;padding-top:11px;border-top:1px solid rgba(255,255,255,.09)}
        #${BARRA_ID} .om-resultado[hidden]{display:none}
        #${BARRA_ID} .om-situacao{display:flex;align-items:center;gap:12px;color:#94a3b8;font-size:13px}
        #${BARRA_ID} .om-situacao span{flex:1}
        #${BARRA_ID} .om-situacao.om-falhou{color:#fbbf24}
        #${BARRA_ID} .om-situacao button{height:28px;padding:0 11px;background:rgba(255,255,255,.08);color:#cbd5e1;font-size:12px}
        #${BARRA_ID} .om-achada{display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;padding:11px 14px;border:1px solid #263449;border-radius:12px;background:#0f172a}
        #${BARRA_ID} .om-achada>b{color:#4ade80;font-size:20px;font-weight:700}
        #${BARRA_ID} .om-achada>div{flex:1;min-width:180px;line-height:1.35}
        #${BARRA_ID} .om-achada strong{display:block;color:#fff;font-weight:600}
        #${BARRA_ID} .om-achada small{color:#94a3b8;font-size:12px}
        #${BARRA_ID} .om-achada a{padding:7px 12px;border-radius:9px;background:rgba(255,255,255,.09);color:#e2e8f0;font-size:12px;font-weight:600;text-decoration:none}
        #${BARRA_ID} .om-achada a:hover{background:#2563eb;color:#fff}

        /* Tela da sala: senhas esperando para chamar */
        /* O sistema só pede a fila depois que o efeito de 0,5 s termina; sem efeito, pede na hora. */
        #app.atendimento-nao-sequencial .fade-enter-active,#app.atendimento-nao-sequencial .fade-leave-active,#app.atendimento-nao-sequencial .list-item{transition:none!important}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-body{padding:0 24px 24px;border:1px solid rgba(255,255,255,.1);border-radius:18px;overflow:hidden;background:linear-gradient(180deg,#111827 0%,#0b1220 100%);box-shadow:0 18px 44px rgba(15,23,42,.28);color:#e5e7eb;font-family:'Outfit','Segoe UI',Arial,sans-serif}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .container-fluid{padding:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title{margin:0 -24px 20px;padding:15px 24px;background:linear-gradient(135deg,#172033,#111827);border-bottom:1px solid rgba(255,255,255,.08)}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title .row{display:flex;flex-wrap:nowrap;align-items:center;gap:12px;margin:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title .row::before{content:"";flex:none;width:27px;height:33px;background:var(--om30-logo) center/contain no-repeat}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title .row::after{display:none}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title .col-6{flex:0 1 auto;width:auto;max-width:none;margin:0!important;padding:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title .col-6:last-child{flex:none;margin-left:auto!important}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title h4{margin:0;color:#fff;font:700 19px/1.25 'Outfit','Segoe UI',Arial,sans-serif}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-title .col-6:last-child h4{padding:7px 13px;border-radius:10px;background:rgba(255,255,255,.08);color:#e2e8f0;font-size:13px;font-weight:600}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app>.container-fluid>br,#painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app>.container-fluid>.row+br{display:none}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .form-icons{margin-bottom:16px}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .form-control{height:44px;border:1px solid #334155;border-radius:10px;background:#0f172a;color:#f8fafc;font:500 14px 'Outfit','Segoe UI',Arial,sans-serif}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .form-control::placeholder{color:#7c8ba1}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .form-control:focus{border-color:#60a5fa;box-shadow:0 0 0 3px rgba(96,165,250,.12)}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .row:has(>.col-12>h3){margin:0 0 12px;padding:14px 16px 16px;border:1px solid #263449;border-radius:14px;background:#0f172a}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .col-12{padding:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .col-12 br{display:none}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app h3{display:flex;align-items:center;gap:9px;margin:0 0 12px;color:#cbd5e1;font:700 13px/1.3 'Outfit','Segoe UI',Arial,sans-serif;letter-spacing:.05em}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app h3[data-om-total]::after{content:attr(data-om-total);min-width:26px;padding:2px 8px;border-radius:999px;background:#1e293b;color:#94a3b8;font-size:12px;letter-spacing:0;text-align:center}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app h3[data-om-total]:not([data-om-total="0"])::after{background:#dc2626;color:#fff}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .row:has(>.list-item){display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .row:has(>.list-item)::before,#painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .row:has(>.list-item)::after{display:none}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item{width:auto;max-width:none;margin:0!important;padding:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn{display:flex;align-items:center;justify-content:center;min-height:54px;padding:8px 14px;border:0;border-radius:12px;background:#2563eb;color:#fff;font:700 19px 'Outfit','Segoe UI',Arial,sans-serif}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn-warning{background:#fbbf24;color:#1f1300}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn:hover{filter:brightness(1.12)}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn[data-om-senha]{justify-content:space-between}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn[data-om-senha]>span{display:none}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn[data-om-senha]::before{content:attr(data-om-senha)}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn[data-om-senha]::after{content:"espera " attr(data-om-espera);position:static;padding:4px 9px;border-radius:8px;background:rgba(0,0,0,.2);font-size:12px;font-weight:600}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .list-item .btn-warning[data-om-senha]::after{background:rgba(0,0,0,.12)}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .placeholder-empty img{display:none}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .row:has(>.col>.placeholder-empty){margin:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .col:has(>.placeholder-empty){padding:0}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) #app .placeholder-empty p{margin:0;padding:0!important;color:#7c8ba1;font:500 13px 'Outfit','Segoe UI',Arial,sans-serif}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .btn-default{margin-top:4px;padding:10px 20px;border:0;border-radius:10px;background:#1e293b;color:#cbd5e1;font:600 13px 'Outfit','Segoe UI',Arial,sans-serif}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .btn-default:hover{background:#2b3a52;color:#fff}
        #painel-atendimento-senhas-container:has(.atendimento-nao-sequencial) .panel-body .container-fluid>.col{padding:0}
    `;
    // Já no começo, para a tela da sala nascer com o visual novo.
    (document.head || document.documentElement).appendChild(estilo);

    const LOGO = 'data:image/png;base64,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';

    document.documentElement.style.setProperty('--om30-logo', `url(${LOGO})`);

    function criarLogo() {
        const img = criar('img');
        img.src = LOGO;
        img.alt = 'OM30';
        return img;
    }

    /* ---------- Filtro: preferências + painel de escolha, comum às duas telas ---------- */

    // setores: [{ id, nome, salas: [{ id, nome }] }]
    function criarFiltro({ chave, tituloPainel, dicaBusca, setores, aplicar }) {
        const todasSalas = setores.flatMap(s => s.salas);

        // Guarda o que foi OCULTADO: sala nova criada no sistema aparece sozinha.
        function carregar() {
            let salvo = {};
            try {
                salvo = JSON.parse(localStorage.getItem(chave)) || {};
            } catch (erro) {
                console.warn('[OM30] Preferências ilegíveis; usando o padrão.', erro);
            }
            return {
                ocultas: new Set(Array.isArray(salvo.ocultas) ? salvo.ocultas : []),
                ordem: ['az', 'original', 'manual'].includes(salvo.ordem) ? salvo.ordem : 'az',
                manual: Array.isArray(salvo.manual) ? salvo.manual : []
            };
        }

        function salvar(p) {
            try {
                localStorage.setItem(chave, JSON.stringify({
                    ocultas: [...p.ocultas],
                    ordem: p.ordem,
                    manual: p.manual
                }));
                return true;
            } catch (erro) {
                console.error('[OM30] Não foi possível salvar as preferências.', erro);
                return false;
            }
        }

        let prefs = carregar();
        let mostrarTudo = false;

        function ordenar(p) {
            if (p.ordem === 'original') return [...setores];

            const az = [...setores].sort(comparar);
            if (p.ordem === 'az') return az;

            const posicao = s => {
                const i = p.manual.indexOf(s.id);
                return i < 0 ? Infinity : i;
            };
            return az
                .map((s, i) => ({ s, i, pos: posicao(s) }))
                .sort((a, b) => (a.pos === b.pos ? a.i - b.i : a.pos - b.pos))
                .map(x => x.s);
        }

        /* ---------- Painel de escolha ---------- */

        const painel = criar('div');
        painel.id = APP_ID;
        painel.hidden = true;
        painel.setAttribute('role', 'dialog');
        painel.setAttribute('aria-label', 'Escolher opções');

        const cabeca = criar('div', 'om-head');
        const btFechar = criar('button', 'om-close', '×');
        btFechar.title = 'Fechar sem salvar';
        btFechar.setAttribute('aria-label', 'Fechar sem salvar');
        cabeca.append(criarLogo(), criar('div', 'om-title', tituloPainel), btFechar);

        const busca = criar('input');
        busca.type = 'search';
        busca.placeholder = dicaBusca;
        const ordemEl = criar('select');
        [['az', 'A a Z'], ['original', 'Original da página'], ['manual', 'Minha ordem']].forEach(([v, t]) => {
            const op = criar('option', '', t);
            op.value = v;
            ordemEl.appendChild(op);
        });

        function campo(rotulo, controle) {
            const div = criar('div');
            const label = criar('span', 'om-label', rotulo);
            controle.setAttribute('aria-label', rotulo);
            div.append(label, controle);
            return div;
        }

        const grade = criar('div', 'om-grid');
        grade.append(campo('Buscar', busca), campo('Ordem', ordemEl));

        const btMarcar = criar('button', '', 'Marcar todas');
        const btDesmarcar = criar('button', '', 'Desmarcar todas');
        const contagem = criar('span');
        const links = criar('div', 'om-links');
        links.append(btMarcar, btDesmarcar, contagem);

        const topo = criar('div', 'om-topo');
        topo.append(grade, links);

        const lista = criar('div', 'om-lista');
        const status = criar('div', 'om-status');
        status.setAttribute('role', 'status');
        const btSalvar = criar('button', '', 'SALVAR');
        const btCancelar = criar('button', 'om-sec', 'CANCELAR');
        const acoes = criar('div', 'om-actions');
        acoes.append(btSalvar, btCancelar);
        const pe = criar('div', 'om-pe');
        pe.append(status, acoes);

        painel.append(cabeca, topo, lista, pe);
        document.body.appendChild(painel);

        let rascunho = null;
        let origem = null;

        function caixa(nome, marcada, aoMudar) {
            const label = criar('label');
            const input = criar('input');
            input.type = 'checkbox';
            input.checked = marcada;
            input.addEventListener('change', () => aoMudar(input.checked));
            label.append(input, criar('span', '', nome));
            return { label, input };
        }

        function marcar(salas, visivel) {
            salas.forEach(s => rascunho.ocultas[visivel ? 'delete' : 'add'](s.id));
            status.textContent = '';
        }

        function atualizarContagem() {
            const n = todasSalas.filter(s => !rascunho.ocultas.has(s.id)).length;
            contagem.textContent = `${n} de ${todasSalas.length} marcadas`;
        }

        function mover(setor, passo) {
            const ids = ordenar(rascunho).map(s => s.id);
            const de = ids.indexOf(setor.id);
            [ids[de], ids[de + passo]] = [ids[de + passo], ids[de]];
            rascunho.manual = ids;
            rascunho.ordem = ordemEl.value = 'manual';
            desenhar();

            const botoes = lista.querySelectorAll(`[data-setor="${CSS.escape(setor.id)}"] .om-mover`);
            const alvo = botoes[passo < 0 ? 0 : 1];
            (alvo?.disabled ? botoes[passo < 0 ? 1 : 0] : alvo)?.focus();
        }

        function desenhar() {
            const termo = normalizar(busca.value);
            const ordenados = ordenar(rascunho);
            const rolagem = lista.scrollTop;
            lista.replaceChildren();

            ordenados.forEach((setor, i) => {
                const setorBate = normalizar(setor.nome).includes(termo);
                const base = rascunho.ordem === 'original' ? setor.salas : [...setor.salas].sort(comparar);
                const salas = base.filter(s => setorBate || normalizar(s.nome).includes(termo));
                if (!salas.length) return;

                const bloco = criar('div', 'om-setor');
                bloco.dataset.setor = setor.id;
                const linha = criar('div', 'om-linha');
                const caixas = [];

                const mestre = caixa(setor.nome, false, ligado => {
                    marcar(salas, ligado);
                    caixas.forEach(c => { c.checked = ligado; });
                    atualizarMestre();
                });

                const atualizarMestre = () => {
                    const n = setor.salas.filter(s => !rascunho.ocultas.has(s.id)).length;
                    mestre.input.checked = n === setor.salas.length;
                    mestre.input.indeterminate = n > 0 && n < setor.salas.length;
                    atualizarContagem();
                };

                linha.append(mestre.label);

                // Durante a busca a lista está incompleta, então mover confundiria.
                if (!termo) {
                    [[-1, '▲', 'Subir'], [1, '▼', 'Descer']].forEach(([passo, seta, nome]) => {
                        const bt = criar('button', 'om-mover', seta);
                        bt.title = nome;
                        bt.setAttribute('aria-label', `${nome} ${setor.nome}`);
                        bt.disabled = !ordenados[i + passo];
                        bt.addEventListener('click', () => mover(setor, passo));
                        linha.append(bt);
                    });
                }

                const divSalas = criar('div', 'om-salas');
                salas.forEach(sala => {
                    const c = caixa(sala.nome, !rascunho.ocultas.has(sala.id), ligado => {
                        marcar([sala], ligado);
                        atualizarMestre();
                    });
                    caixas.push(c.input);
                    divSalas.append(c.label);
                });

                atualizarMestre();
                bloco.append(linha, divSalas);
                lista.append(bloco);
            });

            if (!lista.children.length) lista.append(criar('div', 'om-vazio', 'Nada encontrado.'));
            lista.scrollTop = rolagem;
            atualizarContagem();
        }

        function abrir() {
            origem = document.activeElement;
            rascunho = { ...prefs, ocultas: new Set(prefs.ocultas), manual: [...prefs.manual] };
            busca.value = '';
            ordemEl.value = rascunho.ordem;
            status.textContent = '';
            painel.hidden = false;
            desenhar();
            lista.scrollTop = 0;
            busca.focus();
        }

        function fechar() {
            painel.hidden = true;
            origem?.focus();
        }

        btFechar.addEventListener('click', fechar);
        btCancelar.addEventListener('click', fechar);
        busca.addEventListener('input', desenhar);
        btMarcar.addEventListener('click', () => { marcar(todasSalas, true); desenhar(); });
        btDesmarcar.addEventListener('click', () => { marcar(todasSalas, false); desenhar(); });

        ordemEl.addEventListener('change', () => {
            // Ao escolher "Minha ordem" pela primeira vez, parte do que está na tela.
            if (ordemEl.value === 'manual' && !rascunho.manual.length) {
                rascunho.manual = ordenar(rascunho).map(s => s.id);
            }
            rascunho.ordem = ordemEl.value;
            desenhar();
        });

        btSalvar.addEventListener('click', () => {
            if (todasSalas.every(s => rascunho.ocultas.has(s.id))) {
                status.textContent = 'Marque pelo menos uma opção.';
                return;
            }
            prefs = rascunho;
            mostrarTudo = false;
            const salvou = salvar(prefs);
            aplicar();
            if (salvou) {
                fechar();
            } else {
                rascunho = { ...prefs, ocultas: new Set(prefs.ocultas), manual: [...prefs.manual] };
                status.textContent = 'Aplicado, mas o navegador não deixou salvar. Vale só até recarregar.';
            }
        });

        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && !painel.hidden) fechar();
        });

        const visivel = sala => mostrarTudo || !prefs.ocultas.has(sala.id);

        return {
            abrir,
            visivel,
            total: todasSalas.length,
            totalOcultas: () => todasSalas.filter(s => prefs.ocultas.has(s.id)).length,
            mostrandoTudo: () => mostrarTudo,
            alternarTudo() {
                mostrarTudo = !mostrarTudo;
                aplicar();
            },
            // Setores já em ordem, cada um com as salas em ordem.
            ordenados: () => ordenar(prefs).map(setor => ({
                setor,
                salas: prefs.ordem === 'original' ? setor.salas : [...setor.salas].sort(comparar)
            }))
        };
    }

    /* ---------- Tela 1: lista de Atendimentos ---------- */

    function lerSetor(cartao) {
        const titulo = cartao.querySelector('h5');
        const contador = cartao.querySelector('.senhas-pendentes');

        // "RECEPÇÃO PS (UNIDADE TESTE) ( 2 )" -> "RECEPÇÃO PS (UNIDADE TESTE)"
        const copia = titulo?.cloneNode(true);
        copia?.querySelector('.senhas-pendentes')?.remove();
        const nome = texto(copia).replace(/\(\s*\)\s*$/, '').trim() || 'SEM NOME';

        const salas = [...cartao.querySelectorAll('a[href*="/atendimentos/local/"]')].map(link => ({
            id: link.getAttribute('href').split(/[?#]/)[0].split('/').filter(Boolean).pop(),
            nome: texto(link),
            link
        }));

        return { id: contador?.dataset.id || nome, nome, titulo, contador, cartao, salas };
    }

    /* ---------- Busca: em que setor está a senha ---------- */

    // "rc 1", "RC-0001" e "RC0001" são a mesma senha; só "1" vale para qualquer sigla.
    function partesSenha(valor) {
        const m = normalizar(valor).replace(/[\s-]/g, '').match(/^(\D*)(\d+)$/);
        return m ? { sigla: m[1], numero: Number(m[2]) } : null;
    }

    function tempoEspera(criadaEm) {
        const min = Math.floor((Date.now() - new Date(criadaEm)) / 60000);
        if (!Number.isFinite(min) || min < 0) return '';
        return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    }

    /*
     * Usa as mesmas consultas da tela da sala (só leitura: não chama nem
     * altera nenhuma senha). Uma consulta por tipo, no máximo 4 ao mesmo tempo.
     */
    function criarBuscaSenha(setores, estaOculto) {
        const formulario = criar('form', 'om-busca');
        const campo = criar('input');
        campo.type = 'search';
        campo.placeholder = 'Ex.: RC0001';
        campo.setAttribute('aria-label', 'Localizar senha');
        const btBuscar = criar('button', '', 'Localizar senha');
        btBuscar.type = 'submit';
        formulario.append(campo, btBuscar);

        const resultado = criar('div', 'om-resultado');
        resultado.hidden = true;
        const situacao = criar('div', 'om-situacao');
        const mensagem = criar('span');
        mensagem.setAttribute('role', 'status');
        const btFechar = criar('button', '', 'Fechar');
        situacao.append(mensagem, btFechar);
        const achadas = criar('div');
        achadas.style.cssText = 'display:grid;gap:8px';
        resultado.append(situacao, achadas);

        const tiposPorSetor = new Map();
        let atual = null;

        async function ler(url, sinal) {
            const limite = new AbortController();
            const parar = () => limite.abort();
            const relogio = setTimeout(parar, 15000);
            sinal.addEventListener('abort', parar);
            try {
                const resposta = await fetch(url, {
                    credentials: 'same-origin',
                    cache: 'no-store',
                    signal: limite.signal,
                    headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
                });
                if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
                const dados = await resposta.json();
                if (!Array.isArray(dados)) throw new Error('Resposta inesperada');
                return dados;
            } finally {
                clearTimeout(relogio);
                sinal.removeEventListener('abort', parar);
            }
        }

        async function procurarNoSetor(setor, alvo, sinal) {
            const sala = setor.salas[0].id;
            if (!tiposPorSetor.has(setor.id)) {
                tiposPorSetor.set(setor.id, await ler(`/atendimentos/local/tipos_atendimento_nao_sequencial/${sala}`, sinal));
            }
            for (const tipo of tiposPorSetor.get(setor.id)) {
                const fila = await ler(`/atendimentos/fila_nao_sequencial/${sala}/${tipo.id}`, sinal);
                if (sinal.aborted) return;
                fila.forEach(item => {
                    const p = partesSenha(item.senha);
                    if (p && p.numero === alvo.numero && (!alvo.sigla || p.sigla === alvo.sigla)) {
                        mostrarAchada(setor, tipo, item);
                    }
                });
            }
        }

        function mostrarAchada(setor, tipo, item) {
            const linha = criar('div', 'om-achada');
            const espera = tempoEspera(item.created_at);
            const onde = criar('div');
            onde.append(
                criar('strong', '', setor.nome),
                criar('small', '', [
                    tipo.nome,
                    espera && `espera ${espera}`,
                    estaOculto(setor) && 'setor oculto na sua lista'
                ].filter(Boolean).join(' • '))
            );
            linha.append(criar('b', '', item.senha), onde);
            [...setor.salas].sort(comparar).forEach(sala => {
                const link = criar('a', '', sala.nome);
                link.href = sala.link.href;
                link.title = `Abrir ${sala.nome}`;
                linha.append(link);
            });
            achadas.append(linha);
        }

        function avisar(textoAviso, falhou = false) {
            resultado.hidden = false;
            mensagem.textContent = textoAviso;
            situacao.classList.toggle('om-falhou', falhou);
        }

        async function buscar() {
            atual?.abort();
            achadas.replaceChildren();

            const alvo = partesSenha(campo.value);
            if (!alvo) {
                avisar('Digite a senha com o número, por exemplo RC0001 ou só 1.', true);
                campo.focus();
                return;
            }

            const controle = atual = new AbortController();
            const nome = campo.value.trim().toUpperCase();
            // Setores com gente esperando primeiro: é onde a senha costuma estar.
            const fila = setores.filter(s => s.salas.length)
                .sort((a, b) => (parseInt(texto(b.contador), 10) || 0) - (parseInt(texto(a.contador), 10) || 0));
            const total = fila.length;
            const falhas = [];
            let feitos = 0;

            const progresso = () => avisar(`Procurando ${nome}... ${feitos} de ${total} setores`);
            progresso();

            await Promise.all(Array.from({ length: 4 }, async () => {
                while (fila.length && !controle.signal.aborted) {
                    const setor = fila.shift();
                    try {
                        await procurarNoSetor(setor, alvo, controle.signal);
                    } catch (erro) {
                        if (controle.signal.aborted) return;
                        console.warn('[OM30] Setor não respondeu à busca:', setor.nome, erro);
                        falhas.push(setor.nome);
                    }
                    if (controle.signal.aborted) return;
                    feitos++;
                    progresso();
                }
            }));
            if (controle.signal.aborted) return;

            const n = achadas.children.length;
            const aviso = falhas.length
                ? ` Não foi possível consultar: ${falhas.join(', ')}. Tente de novo.`
                : '';
            if (n) {
                avisar(`${n === 1 ? '1 senha encontrada' : `${n} senhas encontradas`} para "${nome}".${aviso}`, !!aviso);
            } else if (aviso) {
                avisar(`${nome} não apareceu nos setores consultados.${aviso}`, true);
            } else {
                avisar(`${nome} não está em nenhuma fila desta unidade. Pode já ter sido concluída.`, true);
            }
        }

        formulario.addEventListener('submit', e => {
            e.preventDefault();
            buscar();
        });
        btFechar.addEventListener('click', () => {
            atual?.abort();
            resultado.hidden = true;
            campo.value = '';
            campo.focus();
        });

        return { formulario, resultado };
    }

    function iniciarLista(cartoes) {
        const container = cartoes[0].parentElement;
        const setores = cartoes.map(lerSetor);

        // Tira os parênteses soltos do título. O <span> do contador é mantido,
        // porque a própria página o atualiza a cada 5 segundos.
        setores.forEach(({ titulo, contador, nome }) => {
            if (!titulo || !contador) return;
            titulo.classList.add('om-titulo');
            titulo.replaceChildren(criar('span', '', nome), contador);
        });

        /* ---------- Barra acima dos cartões ---------- */

        const barra = criar('div');
        barra.id = BARRA_ID;
        const info = criar('div', 'om-info');
        const btTudo = criar('button', 'om-sec');
        const btEscolher = criar('button', '', 'Escolher opções');
        const busca = criarBuscaSenha(setores, setor => setorOculto(setor));
        barra.append(criarLogo(), info, busca.formulario, btTudo, btEscolher, busca.resultado);
        container.parentElement.insertBefore(barra, container);

        const pendentes = setor => parseInt(texto(setor.contador), 10) || 0;
        const setorOculto = setor =>
            setor.salas.length > 0 && setor.salas.every(s => !filtro.visivel(s));

        function atualizarBarra() {
            setores.forEach(s => s.contador?.classList.toggle('om-tem', pendentes(s) > 0));

            const ocultas = filtro.totalOcultas();
            btTudo.hidden = !ocultas;
            btTudo.textContent = filtro.mostrandoTudo() ? 'Só as minhas' : 'Mostrar todas';

            info.replaceChildren();
            if (!ocultas) {
                info.append('Mostrando ', criar('strong', '', 'todas as opções'));
                return;
            }

            info.append(
                filtro.mostrandoTudo() ? 'Mostrando todas. Sua seleção: ' : 'Mostrando ',
                criar('strong', '', `${filtro.total - ocultas} de ${filtro.total} opções`)
            );
        }

        function aplicar() {
            filtro.ordenados().forEach(({ setor, salas }) => {
                container.appendChild(setor.cartao);
                setor.cartao.classList.toggle(`${APP_ID}-oculto`, setorOculto(setor));
                salas.forEach(sala => {
                    sala.link.parentElement.appendChild(sala.link);
                    sala.link.classList.toggle(`${APP_ID}-oculto`, !filtro.visivel(sala));
                });
            });
            atualizarBarra();
        }

        const filtro = criarFiltro({
            chave: chavePreferencias(),
            tituloPainel: 'Minhas Opções',
            dicaBusca: 'Setor ou sala',
            setores,
            aplicar
        });

        btEscolher.addEventListener('click', filtro.abrir);
        btTudo.addEventListener('click', filtro.alternarTudo);

        // A página troca o número de cada contador a cada 5 segundos.
        const observador = new MutationObserver(atualizarBarra);
        setores.forEach(s => s.contador && observador.observe(s.contador, { childList: true }));

        aplicar();
    }

    /* ---------- Tela 2: encaminhar a senha chamada ---------- */

    // "FARMACIA - COMUM" -> setor "FARMACIA", tipo "COMUM"
    function lerDestinos(select) {
        const grupos = new Map();

        [...select.options].filter(op => op.value).forEach(op => {
            const completo = texto(op);
            const corte = completo.lastIndexOf(' - ');
            const setor = corte > 0 ? completo.slice(0, corte).trim() : completo;
            const tipo = corte > 0 ? completo.slice(corte + 3).trim() : completo;

            if (!grupos.has(setor)) grupos.set(setor, { id: setor, nome: setor, salas: [] });
            grupos.get(setor).salas.push({ id: op.value, nome: tipo });
        });

        return [...grupos.values()];
    }

    function iniciarEncaminhar(select) {
        const setores = lerDestinos(select);
        const enviar = select.form?.querySelector('[type=submit]');
        if (!setores.length || !enviar) return;

        document.getElementById(ENC_ID)?.remove();
        document.getElementById(APP_ID)?.remove();

        // A lista original continua na página, só escondida: é ela que o
        // botão "Encaminhar" do sistema envia.
        const campoOriginal = select.closest('.fila_tipo_atendimento_id') || select;
        campoOriginal.classList.add(`${APP_ID}-oculto`);
        const area = select.closest('#painel-atendimento-senhas-container');
        area?.classList.add(`${APP_ID}-largo`);
        // "Concluir Atendimento" e "Chamar Novamente" lado a lado.
        const extras = area ? [...area.querySelectorAll('.panel-body > .col-5')].filter(c => !c.contains(select)) : [];
        if (extras.length === 2) extras.forEach((c, i) => c.classList.add(`om-metade-${i + 1}`));

        const caixa = criar('div');
        caixa.id = ENC_ID;

        const contagem = criar('small');
        const titulos = criar('div');
        titulos.append(criar('strong', '', 'Encaminhar senha'), contagem);
        const btTudo = criar('button');
        const btEscolher = criar('button', '', 'Escolher opções');
        const cabeca = criar('div', 'om-cabeca');
        cabeca.append(criarLogo(), titulos, btTudo, btEscolher);

        const busca = criar('input');
        busca.type = 'search';
        busca.placeholder = 'Buscar setor';
        busca.setAttribute('aria-label', 'Buscar setor');
        // Enter na busca não pode enviar o formulário.
        busca.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });

        const setoresEl = criar('div', 'om-setores');
        setoresEl.setAttribute('role', 'group');
        setoresEl.setAttribute('aria-label', 'Setor');
        const rotuloTipo = criar('span', 'om-rotulo', 'Tipo');
        const tiposEl = criar('div', 'om-tipos');
        tiposEl.setAttribute('role', 'group');
        tiposEl.setAttribute('aria-label', 'Tipo');
        const destino = criar('div', 'om-destino');
        destino.setAttribute('role', 'status');

        caixa.append(
            cabeca,
            criar('span', 'om-rotulo', 'Setor'), busca, setoresEl,
            rotuloTipo, tiposEl,
            destino
        );
        campoOriginal.parentElement.insertBefore(caixa, campoOriginal);

        const setorDe = id => setores.find(s => s.salas.some(t => t.id === id));
        let setorAtual = null;

        function definir(id) {
            select.value = id;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }

        function mostrar() {
            const visiveis = filtro.ordenados()
                .map(({ setor, salas }) => ({ setor, tipos: salas.filter(filtro.visivel) }))
                .filter(x => x.tipos.length);

            const atual = visiveis.find(x => x.setor === setorAtual);
            if (!atual) setorAtual = null;
            if (select.value && !atual?.tipos.some(t => t.id === select.value)) definir('');

            // Com poucos setores a busca só ocuparia espaço.
            busca.hidden = visiveis.length <= 8;
            if (busca.hidden) busca.value = '';
            const termo = normalizar(busca.value);

            const rolagem = setoresEl.scrollTop;
            setoresEl.replaceChildren();
            visiveis.filter(x => normalizar(x.setor.nome).includes(termo)).forEach(({ setor }) => {
                // "EXAMES (UNIDADE TESTE)" -> nome em destaque, complemento menor embaixo
                const partes = setor.nome.match(/^(.+?)\s*\(([^()]*)\)$/);
                const bt = criar('button', '', partes ? partes[1] : setor.nome);
                if (partes) bt.append(criar('small', '', partes[2]));
                bt.setAttribute('aria-pressed', String(setor === setorAtual));
                bt.addEventListener('click', () => {
                    escolherSetor(setor);
                    setoresEl.querySelector('[aria-pressed=true]')?.focus();
                });
                setoresEl.append(bt);
            });
            if (!setoresEl.children.length) setoresEl.append(criar('div', 'om-vazio', 'Nenhum setor encontrado.'));
            setoresEl.scrollTop = rolagem;

            tiposEl.replaceChildren();
            rotuloTipo.hidden = tiposEl.hidden = !atual;
            (atual?.tipos || []).forEach(tipo => {
                const bt = criar('button', '', tipo.nome);
                bt.setAttribute('aria-pressed', String(tipo.id === select.value));
                bt.addEventListener('click', () => {
                    definir(tipo.id);
                    mostrar();
                    tiposEl.querySelector('[aria-pressed=true]')?.focus();
                });
                tiposEl.append(bt);
            });

            destino.replaceChildren();
            if (select.value) {
                destino.append('Vai para: ', criar('strong', '', texto(select.selectedOptions[0])));
            } else {
                destino.append(setorAtual ? 'Escolha o tipo.' : 'Escolha o setor.');
            }
            enviar.disabled = !select.value;

            const ocultas = filtro.totalOcultas();
            contagem.textContent = ocultas && !filtro.mostrandoTudo()
                ? `${filtro.total - ocultas} de ${filtro.total} opções`
                : `${filtro.total} opções`;
            btTudo.hidden = !ocultas;
            btTudo.textContent = filtro.mostrandoTudo() ? 'Só as minhas' : 'Mostrar todas';
        }

        const filtro = criarFiltro({
            chave: `${chavePreferencias()}:encaminhar`,
            tituloPainel: 'Encaminhar Para',
            dicaBusca: 'Setor ou tipo',
            setores,
            aplicar: mostrar
        });

        function escolherSetor(setor) {
            // Mantém o tipo da senha (ex.: PREFERENCIAL) se o novo setor também tiver.
            const tipoAntes = setorAtual?.salas.find(t => t.id === select.value)?.nome || ultimoTipo;
            if (tipoAntes) ultimoTipo = tipoAntes;

            setorAtual = setor;
            const tipos = setor.salas.filter(filtro.visivel);
            const igual = tipos.find(t => normalizar(t.nome) === normalizar(ultimoTipo));
            // Só escolhe sozinho se o setor tiver um único tipo de verdade; se os outros
            // estiverem ocultos, quem está atendendo decide (não troca prioridade calado).
            const unico = setor.salas.length === 1 ? tipos[0] : null;
            definir((igual || unico)?.id || '');
            mostrar();
        }

        busca.addEventListener('input', mostrar);

        btEscolher.addEventListener('click', filtro.abrir);
        btTudo.addEventListener('click', filtro.alternarTudo);

        setorAtual = setorDe(select.value) || null;
        let ultimoTipo = setorAtual?.salas.find(t => t.id === select.value)?.nome || '';
        mostrar();
        // Deixa à vista o setor que já vem marcado.
        const marcado = setoresEl.querySelector('[aria-pressed=true]');
        if (marcado) setoresEl.scrollTop = marcado.offsetTop - setoresEl.offsetTop - 60;
    }

    /* ---------- Tela 3: sala, com as senhas para chamar ---------- */

    /*
     * O sistema redesenha esta tela sozinho. Aqui só entram estilo e atributos
     * extras: os botões, os links e a ordem da fila continuam os dele.
     */
    function iniciarSala(area) {
        function definir(el, nome, valor) {
            if (valor === null) el.removeAttribute(nome);
            else if (el.getAttribute(nome) !== valor) el.setAttribute(nome, valor);
        }

        function decorar() {
            area.querySelectorAll('.list-item a.btn').forEach(bt => {
                // "RC0001 - 00:22" -> senha e tempo. Outro texto (ex.: "Aguarde...") fica como está.
                const partes = texto(bt).match(/^(.+) - (\d{2,}:\d{2})$/);
                definir(bt, 'data-om-senha', partes ? partes[1] : null);
                definir(bt, 'data-om-espera', partes ? partes[2] : null);
            });

            area.querySelectorAll('.atendimento-nao-sequencial h3').forEach(h3 => {
                const bloco = h3.closest('.row');
                const carregou = bloco.querySelector('.list-item, .placeholder-empty');
                definir(h3, 'data-om-total', carregou ? String(bloco.querySelectorAll('.list-item').length) : null);
            });
        }

        new MutationObserver(decorar).observe(area, { childList: true, characterData: true, subtree: true });
        decorar();
    }

    /* ---------- Início ---------- */

    function iniciar() {
        document.head.appendChild(estilo);

        const cartoes = [...document.querySelectorAll('#painel-atendimentos-container .categoria-atendimento')];
        if (cartoes.length) {
            try {
                iniciarLista(cartoes);
            } finally {
                abrirCortina();
            }
            return;
        }

        /*
         * Na tela de encaminhar, a página recria todo o conteúdo um instante
         * depois de carregar. Montar antes disso deixaria os botões sem ação,
         * então espera a recriação (ou 8 s, se ela não acontecer).
         */
        const buscarSelect = () => document.querySelector('#app.proximo_atendimento #fila_tipo_atendimento_id');
        if (!buscarSelect()) {
            abrirCortina();
            const area = document.querySelector('#atendimento_container');
            if (area?.querySelector('.atendimento-nao-sequencial')) iniciarSala(area);
            return;
        }

        const inicio = Date.now();
        let montado = null;

        const espera = setInterval(() => {
            const pronta = !!document.querySelector('#app.proximo_atendimento')?.__vue__;
            const select = buscarSelect();
            const limite = Date.now() - inicio;

            if (pronta || limite > 60000) clearInterval(espera);

            if (select && select !== montado && (pronta || limite > 8000)) {
                montado = select;
                try {
                    iniciarEncaminhar(select);
                } finally {
                    abrirCortina();
                }
            }
        }, 30);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    } else {
        iniciar();
    }
})();
