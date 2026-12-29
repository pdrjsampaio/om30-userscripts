// ==UserScript==
// @name         OM30 - Gerador de Senhas em Lote - Guarujá
// @namespace    https://om30.com.br/
// @version      5.5.1
// @description  Geração direta pela API sem alterar o seletor da tela, mantendo o design atual.
// @author       Pedro Sampaio / OM30
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Gerador-Senhas-Guaruja.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Gerador-Senhas-Guaruja.user.js
// @match        https://senhaguaruja.saudesimples.net/gerar_senhas*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const APP_ID = 'om30-senhas-v5-5';
    if (document.getElementById(APP_ID)) return;

    document.getElementById('om30-senhas-launcher')?.remove();

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    function normalizar(texto) {
        return String(texto || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toUpperCase();
    }

    function visivel(el) {
        if (!el) return false;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== 'none' &&
               s.visibility !== 'hidden' &&
               r.width > 0 &&
               r.height > 0;
    }

    function splitParts(texto) {
        return String(texto || '')
            .split(/\s+-\s+/)
            .map(s => s.trim())
            .filter(Boolean);
    }

    function prefixoComum(textos) {
        if (!textos.length) return '';

        const partes = textos.map(splitParts);
        const limite = Math.min(...partes.map(p => p.length));
        const comuns = [];

        for (let i = 0; i < limite; i++) {
            const candidato = partes[0][i];

            if (partes.every(p => p[i] === candidato)) {
                comuns.push(candidato);
            } else {
                break;
            }
        }

        // Se houver apenas uma opção, evita usar o texto inteiro como unidade.
        if (textos.length === 1 && comuns.length > 1) {
            comuns.pop();
        }

        return comuns.join(' - ');
    }

    function limparNomeSetor(nome) {
        const original = String(nome || '').trim();

        // Ex.: "RECEPÇÃO (CEO)" -> "RECEPÇÃO"
        const limpo = original.replace(/\s*\([^)]*\)\s*$/, '').trim();

        return limpo || original || 'OUTROS';
    }

    function montarCatalogo(select) {
        /*
         * SEM FILTRO FIXO.
         * Todas as opções com data-unidade + value entram no painel.
         * O último trecho vira "TIPO" e o que vem antes vira "SETOR".
         */
        const itens = [...select.options]
            .map((opt, index) => ({
                unidadeId: opt.dataset.unidade || '',
                value: opt.value || '',
                texto: (opt.textContent || '').trim(),
                indexOriginal: index
            }))
            .filter(item =>
                item.unidadeId &&
                item.value &&
                item.texto
            );

        const grupos = new Map();

        for (const item of itens) {
            if (!grupos.has(item.unidadeId)) {
                grupos.set(item.unidadeId, []);
            }

            grupos.get(item.unidadeId).push(item);
        }

        const unidades = [];

        for (const [unidadeId, lista] of grupos.entries()) {
            const prefixo = prefixoComum(lista.map(x => x.texto));
            const setoresMap = new Map();

            for (const item of lista) {
                let restante = item.texto;

                if (prefixo && restante.startsWith(prefixo)) {
                    const candidato = restante
                        .slice(prefixo.length)
                        .replace(/^\s*-\s*/, '')
                        .trim();

                    if (candidato) {
                        restante = candidato;
                    }
                }

                const partes = splitParts(restante);

                let setorRaw;
                let tipoLabel;

                if (partes.length >= 2) {
                    tipoLabel = partes[partes.length - 1];
                    setorRaw = partes.slice(0, -1).join(' - ');
                } else {
                    // Não perde opções fora do padrão.
                    setorRaw = 'OUTROS';
                    tipoLabel = partes[0] || restante || item.texto;
                }

                const setorLabel = limparNomeSetor(setorRaw);
                const setorKey = normalizar(setorRaw || setorLabel);

                if (!setoresMap.has(setorKey)) {
                    setoresMap.set(setorKey, {
                        key: setorKey,
                        nome: setorLabel,
                        nomeOriginal: setorRaw,
                        tipos: []
                    });
                }

                setoresMap.get(setorKey).tipos.push({
                    ...item,
                    setor: setorLabel,
                    setorOriginal: setorRaw,
                    tipo: tipoLabel
                });
            }

            const setores = [...setoresMap.values()]
                .map(setor => ({
                    ...setor,
                    tipos: setor.tipos.sort((a, b) =>
                        a.tipo.localeCompare(b.tipo, 'pt-BR', {
                            numeric: true,
                            sensitivity: 'base'
                        })
                    )
                }))
                .sort((a, b) =>
                    a.nome.localeCompare(b.nome, 'pt-BR', {
                        sensitivity: 'base'
                    })
                );

            unidades.push({
                id: unidadeId,
                nome: prefixo || splitParts(lista[0].texto)[0] || lista[0].texto,
                setores
            });
        }

        return unidades.sort((a, b) =>
            a.nome.localeCompare(b.nome, 'pt-BR', {
                sensitivity: 'base'
            })
        );
    }

    async function aguardarPagina() {
        const fim = Date.now() + 30000;

        while (Date.now() < fim) {
            const select = document.querySelector('#tipo_atendimento_id');
            const botao = document.querySelector('#botao_gerar');

            if (
                select &&
                botao &&
                select.options.length &&
                [...select.options].some(o => o.dataset.unidade && o.value)
            ) {
                return { select, botao };
            }

            await sleep(300);
        }

        return null;
    }

    function obterCredenciaisApi(botao) {
        const jq = window.jQuery;

        if (!jq || typeof jq.ajax !== 'function') {
            return null;
        }

        try {
            const eventos =
                jq._data?.(botao, 'events') ||
                jq._data?.(botao)?.events;

            const handlers = eventos?.click || [];

            for (const evento of handlers) {
                const codigo = String(evento.handler || '');

                const usuario = codigo.match(
                    /username\s*:\s*(['"`])([^'"`]+)\1/
                );

                const senha = codigo.match(
                    /password\s*:\s*(['"`])([^'"`]+)\1/
                );

                if (usuario?.[2] && senha?.[2]) {
                    return {
                        username: usuario[2],
                        password: senha[2]
                    };
                }
            }
        } catch (erro) {
            console.warn(
                '[OM30] Não foi possível ler a configuração de autenticação da página.',
                erro
            );
        }

        return null;
    }

    /*
     * v5.5.1: a página só liga o clique do botão original (onde está a
     * autenticação) um instante depois de carregar. Ler uma única vez na
     * abertura falhava quando o script rodava antes disso; agora a leitura
     * é feita ao gerar e repetida até o clique estar ligado.
     */
    async function aguardarCredenciaisApi(limiteMs, cancelado) {
        const fim = Date.now() + limiteMs;

        while (!cancelado()) {
            const botao = document.querySelector('#botao_gerar');
            const credenciais = botao && obterCredenciaisApi(botao);

            if (credenciais) return credenciais;
            if (Date.now() >= fim) break;

            await sleep(200);
        }

        return null;
    }

    function motivoSemCredenciais() {
        const botao = document.querySelector('#botao_gerar');
        const cliques = botao && window.jQuery?._data?.(botao, 'events')?.click;

        return cliques?.length
            ? 'O botão original da página mudou e o script não reconhece mais a autenticação. É preciso atualizar o script.'
            : 'A página não terminou de carregar o botão original. Recarregue com F5 e tente de novo.';
    }

    async function gerarUmaSenhaApi(item, autenticacao) {
        const jq = window.jQuery;

        if (!jq || typeof jq.ajax !== 'function') {
            return {
                ok: false,
                erro: 'jQuery da aplicação não está disponível.'
            };
        }

        if (!autenticacao?.username || !autenticacao?.password) {
            return {
                ok: false,
                erro: 'Não foi possível obter a autenticação usada pela própria página.'
            };
        }

        return await new Promise(resolve => {
            jq.ajax({
                url: '/api/v1/senhas',
                type: 'POST',
                dataType: 'json',
                data: {
                    unidade_saude: String(item.unidadeId),
                    tipo_atendimento: String(item.value)
                },

                // Reutiliza em memória a mesma autenticação já configurada
                // no handler original da página. Nada é salvo ou exibido.
                username: autenticacao.username,
                password: autenticacao.password,

                success: function (resultado) {
                    const senha = resultado?.senha;

                    if (!senha) {
                        resolve({
                            ok: false,
                            erro: 'API respondeu sem retornar o número da senha.'
                        });
                        return;
                    }

                    resolve({
                        ok: true,
                        senha: String(senha)
                    });
                },

                error: function (xhr, statusTexto, erroTexto) {
                    let detalhe = '';

                    try {
                        detalhe =
                            xhr.responseJSON?.message ||
                            xhr.responseJSON?.erro ||
                            xhr.responseJSON?.error ||
                            '';
                    } catch {}

                    if (!detalhe) {
                        if (xhr.status === 401) {
                            detalhe = 'API recusou a autenticação da página (401).';
                        } else {
                            detalhe =
                                erroTexto ||
                                statusTexto ||
                                `HTTP ${xhr.status || 'sem status'}`;
                        }
                    }

                    resolve({
                        ok: false,
                        erro: detalhe
                    });
                }
            });
        });
    }

    function criarEstilo() {
        const STYLE_ID = `${APP_ID}-style`;
        if (document.getElementById(STYLE_ID)) return;

        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap');

            #${APP_ID}{position:fixed;top:18px;right:18px;width:430px;max-height:calc(100vh - 36px);z-index:2147483647;font-family:'Outfit','Segoe UI',Arial,sans-serif;color:#e5e7eb;background:linear-gradient(180deg,#111827 0%,#0b1220 100%);border:1px solid rgba(255,255,255,.10);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.52);overflow:hidden}
            #${APP_ID} *{box-sizing:border-box}
            #${APP_ID} .om-head{min-height:70px;padding:0 58px;background:linear-gradient(135deg,#172033,#111827);border-bottom:1px solid rgba(255,255,255,.08);position:relative;display:flex;align-items:center;justify-content:center}
            #${APP_ID} .om-brand{width:100%;display:flex;align-items:center;justify-content:center;position:relative}
            #${APP_ID} .om-logo-official{position:absolute;left:-38px;top:50%;transform:translateY(-50%);display:block;width:31px;height:38px;object-fit:contain}
            #${APP_ID} .om-title{width:100%;text-align:center;font-size:21px;font-weight:700;line-height:1.15;color:#fff;letter-spacing:-.015em;white-space:nowrap}
            #${APP_ID} .om-close{position:absolute;right:12px;top:19px;width:32px;height:32px;border:0;border-radius:9px;background:rgba(255,255,255,.06);color:#94a3b8;font-size:18px;cursor:pointer}
            #${APP_ID} .om-close:hover{background:rgba(255,255,255,.11);color:#fff}
            #${APP_ID} .om-body{padding:16px 18px 18px;overflow:auto;max-height:calc(100vh - 90px)}
            #${APP_ID} .om-label{display:block;margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.055em;color:#94a3b8}
            #${APP_ID} .om-field{margin-bottom:12px}
            #${APP_ID} select,#${APP_ID} input{width:100%;height:42px;border:1px solid #334155;border-radius:10px;background:#0f172a;color:#f8fafc;padding:0 11px;outline:none;font-size:13px;font-weight:500}
            #${APP_ID} select:focus,#${APP_ID} input:focus{border-color:#60a5fa;box-shadow:0 0 0 3px rgba(96,165,250,.12)}
            #${APP_ID} .om-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
            #${APP_ID} .om-selected{padding:10px 11px;margin:2px 0 13px;border-radius:10px;background:#0f172a;border:1px solid #263449;color:#94a3b8;font-size:11px;line-height:1.45;word-break:break-word}
            #${APP_ID} .om-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:14px 0 12px}
            #${APP_ID} .om-card{background:#0f172a;border:1px solid #263449;border-radius:11px;padding:9px 7px;text-align:center}
            #${APP_ID} .om-card strong{display:block;font-size:20px;line-height:1.1;color:#fff;font-weight:700}
            #${APP_ID} .om-card span{display:block;margin-top:4px;font-size:9px;text-transform:uppercase;letter-spacing:.045em;color:#94a3b8;font-weight:500}
            #${APP_ID} .om-card.ok strong{color:#4ade80}
            #${APP_ID} .om-card.fail strong{color:#fb7185}
            #${APP_ID} .om-card.remain strong{color:#fbbf24}
            #${APP_ID} .om-progress{height:9px;border-radius:999px;background:#1e293b;overflow:hidden;margin:3px 0 9px}
            #${APP_ID} .om-progress>div{width:0;height:100%;background:linear-gradient(90deg,#2563eb,#22c55e);transition:width .2s ease}
            #${APP_ID} .om-status{min-height:42px;padding:10px 11px;border:1px solid #263449;border-radius:10px;background:#0f172a;color:#cbd5e1;font-size:11px;line-height:1.45;font-weight:400}
            #${APP_ID} .om-actions{display:grid;grid-template-columns:1fr 118px;gap:9px;margin-top:12px}
            #${APP_ID} button.om-primary,#${APP_ID} button.om-stop{border:0;border-radius:10px;height:43px;font-family:'Outfit','Segoe UI',Arial,sans-serif;font-weight:700;font-size:12px;cursor:pointer}
            #${APP_ID} .om-primary{background:#2563eb;color:#fff}
            #${APP_ID} .om-primary:hover{filter:brightness(1.08)}
            #${APP_ID} .om-stop{background:#7f1d1d;color:#fecaca}
            #${APP_ID} button:disabled,#${APP_ID} select:disabled,#${APP_ID} input:disabled{opacity:.48;cursor:not-allowed}
            #${APP_ID} .om-log{margin-top:10px;max-height:125px;overflow:auto;border-top:1px solid #263449;padding-top:8px}
            #${APP_ID} .om-log-row{display:grid;grid-template-columns:28px 58px 1fr;gap:7px;padding:5px 2px;font-size:10px;color:#94a3b8;border-bottom:1px solid rgba(255,255,255,.04)}
            #${APP_ID} .om-log-row b{font-weight:700}
            #${APP_ID} .om-log-row .ok{color:#4ade80}
            #${APP_ID} .om-log-row .fail{color:#fb7185}
            #${APP_ID} .om-empty{padding:12px;border-radius:10px;background:#3b1d09;border:1px solid #78350f;color:#fde68a;font-size:11px;line-height:1.5}
            #om30-senhas-launcher{position:fixed;right:18px;top:18px;width:54px;height:54px;z-index:2147483646;display:none;place-items:center;border:1px solid rgba(255,255,255,.12);border-radius:15px;background:linear-gradient(135deg,#172033,#111827);box-shadow:0 14px 36px rgba(0,0,0,.38);cursor:pointer;transition:transform .15s ease,box-shadow .15s ease}
            #om30-senhas-launcher:hover{transform:translateY(-1px);box-shadow:0 18px 42px rgba(0,0,0,.46)}
            #om30-senhas-launcher img{display:block;width:27px;height:34px;object-fit:contain;pointer-events:none}
        `;
        document.head.appendChild(style);
    }

    async function iniciar() {
        const pagina = await aguardarPagina();

        if (!pagina) {
            console.error('[OM30] Elementos da página não encontrados.');
            return;
        }

        const { select } = pagina;
        let catalogo = montarCatalogo(select);

        if (!catalogo.length) {
            console.error('[OM30] Nenhuma opção válida foi encontrada no select original.');
            return;
        }

        criarEstilo();

        let executando = false;
        let parar = false;
        let solicitadas = 0;
        let geradas = 0;
        let falhas = 0;
        let tentadas = 0;

        const painel = document.createElement('div');
        painel.id = APP_ID;

        painel.innerHTML = `
            <div class="om-head">
                <button class="om-close" id="om-close" title="Fechar">×</button>
                <div class="om-brand">
                    <img class="om-logo-official" src="data:image/png;base64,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" alt="OM30">
                    <div class="om-title">Gerador de Senhas</div>
                </div>
            </div>
            <div class="om-body">
                <div class="om-field">
                    <label class="om-label">Unidade</label>
                    <select id="om-unit"></select>
                </div>

                <div class="om-grid">
                    <div class="om-field">
                        <label class="om-label">Setor</label>
                        <select id="om-sector"></select>
                    </div>
                    <div class="om-field">
                        <label class="om-label">Tipo</label>
                        <select id="om-type"></select>
                    </div>
                </div>

                <div class="om-selected" id="om-selected">Carregando opções do sistema...</div>

                <div class="om-grid">
                    <div class="om-field">
                        <label class="om-label">Novas senhas</label>
                        <input id="om-quantity" type="number" min="1" max="1000" value="10">
                    </div>
                    <div class="om-field">
                        <label class="om-label">Intervalo</label>
                        <select id="om-delay">
                            <option value="0">Sem espera extra</option>
                            <option value="100">0,1 segundo</option>
                            <option value="150" selected>0,15 segundo</option>
                            <option value="250">0,25 segundo</option>
                            <option value="400">0,4 segundo</option>
                        </select>
                    </div>
                </div>


                <div class="om-stats">
                    <div class="om-card"><strong id="om-requested">0</strong><span>Solicitadas</span></div>
                    <div class="om-card ok"><strong id="om-success">0</strong><span>Geradas</span></div>
                    <div class="om-card fail"><strong id="om-failed">0</strong><span>Não geradas</span></div>
                    <div class="om-card remain"><strong id="om-remaining">0</strong><span>Restantes</span></div>
                </div>

                <div class="om-progress"><div id="om-progress-bar"></div></div>
                <div class="om-status" id="om-status">Aguardando.</div>

                <div class="om-actions">
                    <button class="om-primary" id="om-start">GERAR NOVAS SENHAS</button>
                    <button class="om-stop" id="om-stop" disabled>PARAR</button>
                </div>

                <div class="om-log" id="om-log"></div>
            </div>
        `;

        document.body.appendChild(painel);

        const launcher = document.createElement('button');
        launcher.id = 'om30-senhas-launcher';
        launcher.type = 'button';
        launcher.title = 'Abrir Gerador de Senhas';
        launcher.setAttribute('aria-label', 'Abrir Gerador de Senhas');
        launcher.innerHTML = '<img src="data:image/png;base64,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" alt="OM30">';
        document.body.appendChild(launcher);

        launcher.addEventListener('click', () => {
            painel.style.display = '';
            launcher.style.display = 'none';
        });

        const $ = s => painel.querySelector(s);

        const unidadeEl = $('#om-unit');
        const setorEl = $('#om-sector');
        const tipoEl = $('#om-type');
        const qtdEl = $('#om-quantity');
        const delayEl = $('#om-delay');
        const selectedEl = $('#om-selected');
        const solicitadasEl = $('#om-requested');
        const geradasEl = $('#om-success');
        const falhasEl = $('#om-failed');
        const restantesEl = $('#om-remaining');
        const progressEl = $('#om-progress-bar');
        const statusEl = $('#om-status');
        const startEl = $('#om-start');
        const stopEl = $('#om-stop');
        const logEl = $('#om-log');

        function unidadeAtual() {
            return catalogo.find(u => u.id === unidadeEl.value) || null;
        }

        function setorAtual() {
            const unidade = unidadeAtual();

            if (!unidade) {
                return null;
            }

            return unidade.setores.find(
                setor => setor.key === setorEl.value
            ) || null;
        }

        function itemAtual() {
            const setor = setorAtual();

            if (!setor) {
                return null;
            }

            return setor.tipos.find(
                item => item.value === tipoEl.value
            ) || null;
        }

        function carregarUnidades(preservar = true) {
            const anterior = preservar ? unidadeEl.value : '';
            const unidadeTela =
                select.options[select.selectedIndex]?.dataset?.unidade || '';

            unidadeEl.innerHTML = '';

            catalogo.forEach(u => {
                const opt = document.createElement('option');
                opt.value = u.id;
                opt.textContent = u.nome;
                unidadeEl.appendChild(opt);
            });

            if (anterior && catalogo.some(u => u.id === anterior)) {
                unidadeEl.value = anterior;
            } else if (catalogo.some(u => u.id === unidadeTela)) {
                unidadeEl.value = unidadeTela;
            }

            carregarSetores();
        }

        function carregarSetores() {
            const unidade = unidadeAtual();
            setorEl.innerHTML = '';

            if (!unidade) {
                carregarTipos();
                return;
            }

            unidade.setores.forEach(setor => {
                const opt = document.createElement('option');
                opt.value = setor.key;
                opt.textContent = setor.nome;
                setorEl.appendChild(opt);
            });

            // Se a opção atual da tela original pertence a um setor,
            // tenta selecionar esse mesmo setor.
            const atualOriginal = select.value;

            const setorDoAtual = unidade.setores.find(setor =>
                setor.tipos.some(item => item.value === atualOriginal)
            );

            if (setorDoAtual) {
                setorEl.value = setorDoAtual.key;
            }

            carregarTipos();
        }

        function carregarTipos() {
            const setor = setorAtual();
            tipoEl.innerHTML = '';

            if (!setor) {
                atualizarSelecionado();
                return;
            }

            setor.tipos.forEach(item => {
                const opt = document.createElement('option');
                opt.value = item.value;
                opt.textContent = item.tipo;
                tipoEl.appendChild(opt);
            });

            const valorAtualTela = select.value;

            if (setor.tipos.some(item => item.value === valorAtualTela)) {
                tipoEl.value = valorAtualTela;
            }

            atualizarSelecionado();
        }

        function atualizarSelecionado() {
            const item = itemAtual();

            selectedEl.textContent = item
                ? item.texto
                : 'Nenhum tipo disponível para esta seleção.';
        }

        function atualizarStats() {
            solicitadasEl.textContent = solicitadas;
            geradasEl.textContent = geradas;
            falhasEl.textContent = falhas;

            const restantes = Math.max(0, solicitadas - tentadas);
            restantesEl.textContent = restantes;

            progressEl.style.width =
                solicitadas > 0
                    ? `${Math.min(100, (tentadas / solicitadas) * 100)}%`
                    : '0%';
        }

        function status(texto) {
            statusEl.textContent = texto;
            console.log('[OM30 SENHAS]', texto);
        }

        function limparLog() {
            logEl.innerHTML = '';
        }

        function adicionarLog(indice, ok, mensagem) {
            const row = document.createElement('div');
            row.className = 'om-log-row';
            row.innerHTML = `
                <span>#${indice}</span>
                <b class="${ok ? 'ok' : 'fail'}">${ok ? 'SUCESSO' : 'FALHA'}</b>
                <span>${String(mensagem || '').replace(/[<>]/g, '')}</span>
            `;
            logEl.prepend(row);

            while (logEl.children.length > 12) {
                logEl.lastElementChild.remove();
            }
        }

        function travar(trava) {
            unidadeEl.disabled = trava;
            setorEl.disabled = trava;
            tipoEl.disabled = trava;
            qtdEl.disabled = trava;
            delayEl.disabled = trava;
            startEl.disabled = trava;
            stopEl.disabled = !trava;
        }

        unidadeEl.addEventListener('change', carregarSetores);
        setorEl.addEventListener('change', carregarTipos);
        tipoEl.addEventListener('change', atualizarSelecionado);



        let ultimaAssinaturaCatalogo = JSON.stringify(
            catalogo.map(u => [
                u.id,
                u.setores.map(s => [
                    s.key,
                    s.tipos.map(t => t.value)
                ])
            ])
        );

        const atualizarCatalogoAutomaticamente = () => {
            if (executando) return;

            const novoCatalogo = montarCatalogo(select);
            const novaAssinatura = JSON.stringify(
                novoCatalogo.map(u => [
                    u.id,
                    u.setores.map(s => [
                        s.key,
                        s.tipos.map(t => t.value)
                    ])
                ])
            );

            if (
                novoCatalogo.length &&
                novaAssinatura !== ultimaAssinaturaCatalogo
            ) {
                catalogo = novoCatalogo;
                ultimaAssinaturaCatalogo = novaAssinatura;
                carregarUnidades(true);
            }
        };

        const observer = new MutationObserver(
            atualizarCatalogoAutomaticamente
        );

        observer.observe(select, {
            childList: true,
            subtree: true,
            attributes: true
        });

        $('#om-close').addEventListener('click', () => {
            if (executando) {
                status('Pare a geração antes de fechar o painel.');
                return;
            }

            painel.style.display = 'none';
            launcher.style.display = 'grid';
        });

        stopEl.addEventListener('click', () => {
            if (!executando) return;
            parar = true;
            stopEl.disabled = true;
            status('Parada solicitada. Finalizando a senha atual...');
        });

        startEl.addEventListener('click', async () => {
            if (executando) return;

            const item = itemAtual();
            const quantidade = parseInt(qtdEl.value, 10);
            const delayLido = parseInt(delayEl.value, 10);
            const delay = Number.isFinite(delayLido) ? Math.max(0, delayLido) : 150;

            if (!item) {
                status('Selecione uma unidade, setor e tipo válidos.');
                return;
            }

            if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 1000) {
                status('Informe uma quantidade entre 1 e 1000.');
                return;
            }

            executando = true;
            parar = false;
            solicitadas = quantidade;
            geradas = 0;
            falhas = 0;
            tentadas = 0;

            limparLog();
            travar(true);
            atualizarStats();

            status(`Iniciando ${quantidade} senha(s) pela API • ${item.setor} • ${item.tipo}`);

            try {
                const autenticacaoApi = await aguardarCredenciaisApi(5000, () => parar);

                if (!autenticacaoApi && !parar) {
                    solicitadas = 0;
                    status(motivoSemCredenciais());
                    return;
                }

                for (let i = 1; i <= quantidade; i++) {
                    if (parar) break;

                    status(`Gerando ${i} de ${quantidade}...`);

                    const resultado = await gerarUmaSenhaApi(item, autenticacaoApi);

                    tentadas++;

                    if (resultado.ok) {
                        geradas++;
                        adicionarLog(i, true, resultado.senha);
                        status(`Senha ${resultado.senha} gerada. ${geradas} sucesso(s), ${falhas} falha(s).`);
                    } else {
                        falhas++;
                        adicionarLog(i, false, resultado.erro);
                        status(`Falha na tentativa ${i}: ${resultado.erro}`);
                    }

                    atualizarStats();

                    if (!parar && i < quantidade && delay > 0) {
                        await sleep(delay);
                    }
                }

                const restantes = Math.max(0, solicitadas - tentadas);

                if (parar) {
                    status(
                        `Interrompido. Geradas: ${geradas} • Não geradas: ${falhas} • Não tentadas: ${restantes}.`
                    );
                } else {
                    status(
                        `Concluído. Geradas: ${geradas} • Não geradas: ${falhas}.`
                    );
                }
            } finally {
                executando = false;
                travar(false);
                atualizarStats();
            }
        });

        carregarUnidades(false);

        status('Pronto para gerar.');

        console.log(
            '[OM30] Gerador v5.5.1 carregado. Geração direta pela API, sem alterar o seletor da tela.'
        );
    }

    iniciar();
})();
