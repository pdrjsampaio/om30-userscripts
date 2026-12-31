// ==UserScript==
// @name         Preencher Profissional - Saúde Simples
// @namespace    saudesimples-guaruja
// @version      4.30
// @updateURL    https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Preencher-Profissional.user.js
// @downloadURL  https://raw.githubusercontent.com/pdrjsampaio/om30-userscripts/main/OM30-Preencher-Profissional.user.js
// @description  Lê a Ficha de Cadastro (AcroForm, PDF assinado/achatado, escaneada ou foto) ou os dados colados em texto, preenche o profissional, deduz órgão de classe pelo CBO e consulta CNS/CNES pelo CPF.
// @author       Pedro Sampaio
// @match        https://guaruja.saudesimples.net/profissionais/new*
// @match        https://*.saudesimples.net/profissionais/new*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      cnes.datasus.gov.br
// @connect      cdnjs.cloudflare.com
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// ==/UserScript==
;(function () { try { var v = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?'; document.documentElement.setAttribute('data-om30-v-preencherprof', v); } catch (_) {} })(); // versão deste script para o Rastro de Senhas

(function () {
  'use strict';

  const VERSAO = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '4.30';

  const CONFIG = {
    tipoCadastroPadrao: 'PADRÃO',
    tipoProfissionalPadrao: '',          // a ficha não informa; defina se quiser (ex.: 'Nível Superior')
    profissionalDeSaude: false,          // <- deixa "Não"
    cnesUrl: 'https://cnes.datasus.gov.br/services/profissionais?cpf={cpf}', // endpoint público confirmado
    municipesUrl: 'https://v3guaruja.saudesimples.net/municipes?current_menu_id=8' // fallback manual se o CNES não retornar
  };

  /* ---------- unidades Guarujá: NOME -> código CNES (para comparar com o CNES) ---------- */
  const UNIDADES_GUARUJA = [
    ['2059711','AMB REF EM ESPECIALIDADES E SAUDE DA MULHER ARE GUARUJA'],['4775791','AMBULATORIO TRANSEXUALIZADOR TRANSFORMA GUARUJA'],
    ['7908199','CAF CENTRAL DE ABASTECIMENTO FARMACEUTICO'],['2754835','CAPS ADII GUARUJA'],['2082500','CAPS DR JOSE FORSTHER JUNIOR GUARUJA'],
    ['7068913','CAPS III GUARUJA'],['2084864','CAPS INFANTIL GUARUJA'],['5840260','CASA SER'],['0982547','CENTRAL DE DISTRIBUICAO DE VACINAS GUARUJA'],
    ['6490794','CENTRAL DE REGULACAO MUNICIPAL GUARUJA'],['3716333','CENTRO DE ESPECIALIDADE ODONTOLOGICA CEO'],
    ['4720105','CENTRO DE ESPECIALIDADES DE VICENTE DE CARVALHO GUARUJA'],['6712150','CENTRO DE RECUPERACAO E FISIOTERAPIA DE VICENTE DE CARVALHO'],
    ['2054221','CENTRO DE RECUPERACAO E FISIOTERAPIA GUARUJA'],['6599443','CENTRO DE REF OTORRINO OFTALMO E FONOAUDIOLOGIA GUARUJA'],
    ['2062313','CENTRO REC DE PARAL INF E CER DO GUARUJA CRPI SOC BENEF'],['7490755','CONSULTORIO NA RUA GUARUJA'],['7619626','CTAPT GUARUJA'],
    ['6573002','FARMACIA DO CIDADAO FARMACEUTICO OSWALDO CAFARO V C'],['9353151','FARMACIA DO CIDADAO JAYRO GRACIOLA'],
    ['6417205','FARMACIA DO CIDADAO VILA JULIA GUARUJA'],['9663851','INSTITUTO DA MULHER CASA ROSA'],['2789345','PRONTO SOCORRO DE VICENTE DE CARVALHO GUARUJA'],
    ['5304717','PRONTO SOCORRO PEREQUE ANIBAL ARDEN DOS REIS GUARUJA'],['2789353','PRONTO SOCORRO PROF DR MATHEUS SANTAMARIA GUARUJA'],
    ['5920353','PRONTO SOCORRO SANTA CRUZ DOS NAVEGANTES GUARUJA'],['7517785','SAMU 192 MOTOLANCIA M1 145 GUARUJA'],['7453779','SAMU 192 SAV 836 GUARUJA'],
    ['7025327','SAMU 192 SBV 799 GUARUJA'],['7022883','SAMU 192 SBV 821 GUARUJA'],['7025300','SAMU 192 SBV 833 GUARUJA'],['6137377','SAMU 192 SBV 834 GUARUJA'],
    ['7022875','SAMU 192 SBV 837 GUARUJA'],['7453809','SAMU 192 SBV G9 721 GUARUJA'],['2047683','SECRETARIA DE SAUDE GUARUJA'],
    ['2065495','SERV DE VIG SANITARIA EPIDEMIO E CTRL DE ZOONOZES GUARUJA'],['5933293','SERVICO DE TRANSPORTE SANITARIO DO GUARUJA'],
    ['5933285','SIAD SERVICO DE INTERNACAO E ASSIST DOMICILIAR GUARUJA'],['2064472','UBS MORRINHOS GUARUJA'],['2050048','UBS PAE CARA GUARUJA'],
    ['2036126','UBS PERNAMBUCO GUARUJA'],['2034581','UBS PRAINHA VICENTE DE CARVALHO GUARUJA'],['2036134','UBS VILA ALICE KATIA GONCALVES DOS S SIQUEIRA GUARUJA'],
    ['2050323','UBS VILA BAIANA GUARUJA'],['4343506','UNAERP GUARUJA'],['2081504','UNIDADE COMPLEXA WILLIAM ROCHA'],
    ['9326499','UNIDADE DE ESPECIALIDADE EM DIABETES E OBESIDADE INFANTO JUV'],['2034573','UNIDADE DE SAUDE SANTA ROSA GUARUJA'],
    ['9061827','UNIDADE DE VIGILANCIA EM ZOONOSES DE GUARUJA'],['6885284','UPA ENSEADA PAULO FLAVIO AFONSO PIASENTI GUARUJA'],
    ['5294681','USAFA CIDADE ATLANTICA GUARUJA'],['2055031','USAFA JARDIM BOA ESPERANCA LUIZ MACIEL BRAIA GUARUJA'],
    ['7420404','USAFA JARDIM BRASIL GUSTAVO COELHO DE ALMEIDA GUARUJA'],['7610246','USAFA JARDIM CONCEICAOZINHA GENTIL NUNES NETO GUARUJA'],
    ['2754851','USAFA JARDIM DOS PASSAROS GUARUJA'],['7039972','USAFA JARDIM LAS PALMAS JANDUI DE SOUZA MOREIRA GUARUJA'],
    ['7070489','USAFA JARDIM PROGRESSO GUARUJA'],['2043963','USAFA PEREQUE GUARUJA'],['2072998','USAFA SANTA CRUZ DOS NAVEGANTES GUARUJA'],
    ['5306000','USAFA SITIO CONCEICAOZINHA GUARUJA'],['2064464','USAFA VILA AUREA GUARUJA'],['2060183','USAFA VILA EDNA MARCO ANTONIO GONZALEZ GUARUJA'],
    ['2052423','USAFA VILA RA GUARUJA'],['5521300','USAFA VILA ZILDA DR DAVID CAPISTRANO DA COSTA FILHO GUARUJA']
  ];
  const UnidadeCnes = (() => {
    const idx = new Map(UNIDADES_GUARUJA.map(([c,n]) => [norm(n), c]));
    return { porNome(nome){ const n = norm(nome); if (!n) return '';
      if (idx.has(n)) return idx.get(n);
      for (const [c,nm] of UNIDADES_GUARUJA){ const un = norm(nm); if (n.includes(un) || un.includes(n)) return c; }
      return ''; } };
  })();
  const nomeDaUnidade = (cnes) => { const u = UNIDADES_GUARUJA.find(x => x[0] === cnes); return u ? u[1] : ''; };

  /* ---------- apelidos de unidade aprendidos (persistem entre sessões) ---------- */
  const ALIAS_KEY = 'ps_alias_unidades_v1';
  function lerAlias(){ try{
    const raw = (typeof GM_getValue==='function') ? GM_getValue(ALIAS_KEY,'{}') : (localStorage.getItem(ALIAS_KEY)||'{}');
    return JSON.parse(raw||'{}'); }catch(e){ return {}; } }
  function gravarAlias(o){ const s=JSON.stringify(o);
    if (typeof GM_setValue==='function') GM_setValue(ALIAS_KEY,s); else try{ localStorage.setItem(ALIAS_KEY,s); }catch(e){} }
  function aliasGet(nomeFicha){ const a=lerAlias(); return a[norm(nomeFicha)] || null; }
  function aliasSet(nomeFicha, nome, cnes){ const a=lerAlias(); a[norm(nomeFicha)] = { nome, cnes }; gravarAlias(a); }

  const UNIDADES_ALIAS_FIXOS = Object.freeze({
    'farmacia do jayro graciola': '9353151'
  });

  // resolve o nome da ficha -> {nome canônico, cnes}; null se desconhecida
  function resolverUnidade(nomeFicha){
    if (!nomeFicha) return null;
    const al = aliasGet(nomeFicha);
    if (al && al.nome) return { nome: al.nome, cnes: al.cnes || UnidadeCnes.porNome(al.nome) };
    const fixo = UNIDADES_ALIAS_FIXOS[norm(nomeFicha)] || '';
    if (fixo) return { nome: nomeDaUnidade(fixo) || nomeFicha, cnes: fixo };
    const cod = UnidadeCnes.porNome(nomeFicha);
    if (cod) return { nome: nomeDaUnidade(cod) || nomeFicha, cnes: cod };
    return null;
  }

  // pergunta ao usuário qual é a unidade e GUARDA o apelido p/ as próximas
  function perguntarUnidade(nomeFicha){
    return new Promise(resolve => {
      const box = elx('ps_ask'); if (!box) { resolve(null); return; }
      abrir(true);
      elx('ps_ask_lbl').textContent = 'Unidade "'+nomeFicha+'" não reconhecida. Qual é no Saúde Simples?';
      const sel = elx('ps_ask_sel');
      sel.innerHTML = '<option value="">— escolha a unidade —</option>' +
        UNIDADES_GUARUJA.slice().sort((a,b)=>a[1].localeCompare(b[1]))
          .map(([c,n]) => `<option value="${c}">${n}</option>`).join('');
      box.classList.add('show');
      const fin = (res) => { box.classList.remove('show'); elx('ps_ask_ok').onclick=null; elx('ps_ask_skip').onclick=null; resolve(res); };
      elx('ps_ask_ok').onclick = () => { const c = sel.value; if (!c) return;
        const n = nomeDaUnidade(c); aliasSet(nomeFicha, n, c); fin({ nome:n, cnes:c }); };
      elx('ps_ask_skip').onclick = () => fin(null);
    });
  }

  /* ---------- pdf.js worker (estável, carregado uma vez) ---------- */
  let workerPdfPromise = null;
  async function prepararWorker() {
    if (typeof pdfjsLib === 'undefined')
      throw new Error('pdf.js NÃO carregou. Recarregue a página e tente novamente.');

    if (pdfjsLib.GlobalWorkerOptions.workerSrc) return;
    if (workerPdfPromise) return workerPdfPromise;

    const w = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    workerPdfPromise = (async () => {
      try {
        const code = await new Promise((res, rej) => GM_xmlhttpRequest({
          method:'GET', url:w, timeout:20000,
          onload:r => (r.status >= 200 && r.status < 300) ? res(r.responseText) : rej(new Error('HTTP '+r.status)),
          onerror:rej, ontimeout:()=>rej(new Error('Timeout do pdf.worker'))
        }));
        pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type:'application/javascript' }));
      } catch (e) {
        console.warn('[Preencher] Worker por Blob falhou; usando CDN.', e);
        pdfjsLib.GlobalWorkerOptions.workerSrc = w;
      }
    })();
    return workerPdfPromise;
  }

  /* ---------- fallback para ficha ASSINADA/ACHATADA ---------- */
  function agruparLinhasPdf(textos) {
    const linhas = [];
    const itens = (textos || [])
      .filter(t => t && String(t.s || '').trim())
      .map(t => ({
        s: String(t.s || '').trim(),
        x: Number(t.x || 0),
        y: Number(t.y || 0),
        w: Number(t.w || 0)
      }))
      .sort((a,b) => (b.y - a.y) || (a.x - b.x));

    for (const t of itens) {
      let linha = linhas.find(l => Math.abs(l.y - t.y) <= 3.5);
      if (!linha) {
        linha = { y:t.y, items:[] };
        linhas.push(linha);
      }
      linha.items.push(t);
      linha.y = linha.items.reduce((acc,i) => acc + i.y, 0) / linha.items.length;
    }

    for (const l of linhas) {
      l.items.sort((a,b) => a.x - b.x);
      l.text = l.items.map(i => i.s).join(' ').replace(/\s+/g,' ').trim();
    }
    return linhas;
  }

  function ehMarcaPdf(s) {
    s = String(s || '').trim();
    if (!s) return false;
    if (/^[✓✔☑]$/.test(s)) return true;
    return s.length === 1 && s.charCodeAt(0) >= 0xE000 && s.charCodeAt(0) <= 0xF8FF;
  }

  function extrairFichaAchatada(textos, campos, marcados) {
    const linhas = agruparLinhasPdf(textos);
    const linha = re => linhas.find(l => re.test(String(l.text || ''))) || null;
    const it = (l,re) => l ? (l.items.find(i => re.test(String(i.s||'').trim())) || null) : null;
    const ok = i => { const s=String(i&&i.s||'').trim(); return s && !ehMarcaPdf(s) && !/^[_\s/.,-]+$/.test(s); };
    const faixa = (l,a,b) => {
      if(!l) return [];
      const ia=it(l,a), ib=b?it(l,b):null, x1=ia?ia.x:-Infinity, x2=ib?ib.x:Infinity;
      return l.items.filter(i=>i.x>=x1&&i.x<x2&&ok(i)&&!a.test(String(i.s||'').trim())&&!(b&&b.test(String(i.s||'').trim())));
    };
    const txt=(l,a,b)=>faixa(l,a,b).map(i=>String(i.s).trim()).join(' ').replace(/\s+/g,' ').trim();
    const nums=(l,a,b)=>faixa(l,a,b).flatMap(i=>String(i.s||'').match(/\d+/g)||[]);
    const set=(k,v)=>{v=String(v??'').replace(/\s+/g,' ').trim(); if(v&&!String(campos[k]||'').trim()) campos[k]=v;};
    const parts=(ks,v)=>ks.forEach((k,i)=>v[i]&&set(k,v[i]));
    const mark=l=>{if(l&&!marcados.some(x=>norm(x.label)===norm(l))) marcados.push({label:l});};
    let l,n;

    l=linha(/ESTABELECIMENTO\s+DE\s+SA[ÚU]DE:/i); n=nums(l,/ESTABELECIMENTO\s+DE\s+SA[ÚU]DE:/i); if(n.length){const c=n.find(x=>/^\d{7}$/.test(x))||n.join('');set('UNIDADES1',nomeDaUnidade(c)||c);}
    l=linha(/ENTRADA\s+NO\s+ESTABELECIMENTO:/i); n=nums(l,/ENTRADA\s+NO\s+ESTABELECIMENTO:/i); if(n.length>=3) parts(['ENTRADA1','ENTRADA2','ENTRADA3'],n.slice(0,3));

    l=linha(/CPF:/i); n=nums(l,/^CPF:/i,/^Sexo:/i); if(n.length>=4) parts(['CPF1','CPF2','CPF3','CPF4'],n.slice(0,4));
    if(l){const m=l.items.find(i=>ehMarcaPdf(i.s)); if(m){const o=[['M',it(l,/^M$/i)],['F',it(l,/^F$/i)],['OUTRO',it(l,/^OUTRO:$/i)]].filter(x=>x[1]).sort((a,b)=>Math.abs(a[1].x-m.x)-Math.abs(b[1].x-m.x)); if(o[0]) mark(o[0][0]);}}

    l=linha(/Nome\s+Completo:/i); set('Nome Completo',txt(l,/Nome\s+Completo:/i));
    l=linha(/Nome\s+da\s+M[ãa]e:/i); set('Nome da Mãe',txt(l,/Nome\s+da\s+M[ãa]e:/i));
    l=linha(/Nome\s+do\s+Pai:/i); set('Nome do Pai',txt(l,/Nome\s+do\s+Pai:/i));

    l=linha(/Data\s+de\s+Nascimento:/i); n=nums(l,/Data\s+de\s+Nascimento:/i,/Ra[çc]a\/Cor:/i); if(n.length>=3) parts(['NASC1','NASC2','NASC3'],n.slice(0,3)); set('RAÇA/COR',txt(l,/Ra[çc]a\/Cor:/i));
    l=linha(/Munic[ií]pio\s+de\s+Nascimento:/i); set('Município de Nascimento',txt(l,/Munic[ií]pio\s+de\s+Nascimento:/i,/^Estado:/i)); set('UF1',txt(l,/^Estado:/i,/^Nacionalidade:/i)); set('Nacionalidade',txt(l,/^Nacionalidade:/i));
    l=linha(/E-?mail:/i); set('Email',txt(l,/E-?mail:/i,/^Celular:/i)); set('CELULAR',txt(l,/^Celular:/i));
    l=linha(/\bRG:/i); set('RG',txt(l,/^RG:/i,/^UF:/i)); set('UF2',txt(l,/^UF:/i,/^Emiss[ãa]o:/i));
    l=linha(/Endere[çc]o\s+Completo:/i); set('Endereço Completo',txt(l,/Endere[çc]o\s+Completo:/i));
    l=linha(/\bBairro:/i); set('Bairro',txt(l,/^Bairro:/i,/^Cidade:/i)); set('Cidade',txt(l,/^Cidade:/i,/^CEP:/i)); n=nums(l,/^CEP:/i); if(n.length>=2) parts(['CEP1','CEP2'],n.slice(0,2)); else if(n.length===1&&n[0].length>=8){set('CEP1',n[0].slice(0,5));set('CEP2',n[0].slice(5,8));}
    l=linha(/Fun[çc][ãa]o\s*\(CBO\):/i); set('Função CBO',txt(l,/Fun[çc][ãa]o\s*\(CBO\):/i,/^N[º°o]?\s*do\s*Conselho:/i)); set('N do Conselho',txt(l,/^N[º°o]?\s*do\s*Conselho:/i,/^UF:/i)); set('UF3',txt(l,/^UF:/i));
    l=linha(/Grau\s+de\s+Escolaridade:/i); set('Grau de Escolaridade',txt(l,/Grau\s+de\s+Escolaridade:/i,/^M[ée]dico\s+Preceptor$/i));
    l=linha(/Aut[oô]nomo/i); if(l){const a=it(l,/^Aut[oô]nomo$/i); if(a&&l.items.some(i=>ehMarcaPdf(i.s)&&i.x<a.x&&(a.x-i.x)<=35)) mark('Autônomo');}
  }

  /* ---------- PDF "impresso": letras com código embaralhado (4.30) ---------- */
  // Impressoras de PDF gravam cada letra como um desenho, sem dizer que letra é. O contorno, porém, é o da
  // Arial, ponto a ponto. Aqui cada desenho vira letra pela impressão digital do contorno: ou é idêntico, ou
  // não vale. Não há "leitura" de imagem e não há palpite. Tabela: letra + resumo do contorno (normal e negrito).
  const CONTORNOS = new Map('!w9g2df "1ykzfvl #1n9pkwn $1ecw2v3 %zokmkv &1omxrpv \'sxvd9k (1d2qlk0 )1g9zrfm *himbt5 +11kclmz ,12i3wd7 -1jleoxd .1mugr5t /aqesr2 01tdd59c 1bs53n0 2t910k4 316orzvy 41ohw3m6 5k6ei35 61d9mzrd 729bc5m 83stlc8 9zejqn4 :13238dn ;15bnum1 <kp9oyp =w721d7 >tx4hr ?16g2cyw @15cxll4 Akuak0z B1tq2bl9 C27lgg0 D10zh447 E4ltgp3 F8ta92z Gmqll4v H1811fgj I17pndm5 J1y3jpll K5ysawt L1mk5pe5 M1rwrpkq N19yq6s9 O1hqd4if P1vyjlcv Q19tqcao R1oo3x8n S1yujpxd T6dkkv9 U1fh4m99 Vu5jafe Wurxbf7 Xvcwoye Y2onqes Zuopg0m [kxcw5 \\1xt16sa ]17msyn1 ^1bvrcbz _1u88rm7 `gqbkzi a1igocab b16ioohl c192qky0 d15vb1at e19aeod7 f1l81o38 g1iyhjdn hgnhznl i1769pv jzh37ox k19eflnw l1dy9l6b muj7knk n1f7whdu o71uhk2 p161hx6w qovm450 rw29fy3 s3koqcz t7v3vmm u1ui0otd v10d0x2 w1v9eche x1fyu0gd yicpcy za1uev3 {1mpve7v |gj61yf }11hvh9w ~gu2599 Áj9tzf À1t1jdha Â15vmizy Ã13bss0q Ç3s53qh É1u6gy8g Ê1ir1hpr Í10b46qx Óq39j6l Ôn9enjw Õ7qgsue Ú9ks4lc Ü1nxkqdf Ñhno5co á12g58j6 àvo5awk â1aow174 ãmznkm7 çwxebfm é2sonsy êroph1 í1vhcc7s óethonh ô1asffed õwj6c5x ú1bu6kg0 üx94l0v ñs7cgrp º1rjyzu2 ªrfbnbx °1tyge1q –3droe7 —1mblj1b “174z0pk ”1bilbgt ‘nm0jgc ’11wlbxm •1qwrs4z ²1dm9eh ³1pyx7k4 §1g9k52j !18zhaau "oel46d #15e4n4n $1ip859f %1w4kboj &wjtwnn \'rfnh95 (1fucwjn )p6yd1r *1t381ga +15x8i3n ,rvfezl -5n7cgf .71n5xt /ghr83r 018hcya 1oy6c7f 21reh6l6 319zoruq 41htahfe 51769ixe 6s3hpqa 71dtb7sp 899iyrk 96ossth :uak6cv ;uc0vv0 <1njdoq7 =wfxth7 >1clc81q ?18xeumn @17xhxkg Ayncsa0 B184l5by Cswj9h5 Dvowjcz E1deynnf Fl28289 G1aytv5m Ha0i4s7 I19sdt7r J16bj9s K1p4ov7o L1y049tp Ma7x301 N16hqleo O1j56ima P1bm2rtg Q1vx59ha Rwx0bdf S168irbt T1ng73s3 U1n6mp1t Vm4nit W1x2qh5r Xwcg29j Y1ybuqhk Z1sezo8t [1bnhwb3 \\1yfc9w9 ]n3pbeh ^woj30 _1vxq0v `gh1ow0 aynaly4 b70kteg cjnyqd6 d1dssj7h e1t05rcd fcu0myo gohfpwg hr48bpm i1qgv2y7 j1nv8xno kqo0mr3 lywpnhr m173dxy7 nrsbgbu o16m619s p1maz1ei qhdtd0b r12km4wq s1xx4n7d t7rhju1 u10jr5e4 vqm4mx7 w1eof3t2 xlol2fp y1gtfwot zg6t5q9 {10jxgqw |s2lciv }54yzxg ~qbbb2i Áirdqnj Ànih44y Â1wlznoi Ã2phok4 Çhfd8hj É1vr18m2 Ê1p1312 Í1a8zmnl Ó7wxi12 Ôzj28kb Õr1l43k Ú175yj3o Ü40ywmf Ñ1dmiady á6y478a àlb3es0 âutpe96 ã14bjpjb çhrxcnw ézxl19m ê1y6ea6x í5o4qn2 ókb0lis ô1ownega õ13myv4v úoqxwlr üyprv2m ñrtaz17 º1nrb7e8 ª11mhckk °1mdoju9 –1n5f0u5 —gwfmv3 “1by79if ”bmtd6e ‘v7krqz ’761fyy •1on52t6 ²x6hew3 ³r25shk §1yn10oo'.split(' ').map(x => [parseInt(x.slice(1), 36), x[0]]));
  function letraDoDesenho(proc) {
    const O = pdfjsLib.OPS, pts = new Set(); let k = [1, 0, 0, 1, 0, 0], outro = false;
    const p = (x, y) => pts.add(Math.floor((k[0] * x + k[2] * y + k[4]) * 2048 + 0.25) + ',' + Math.floor((k[1] * x + k[3] * y + k[5]) * 2048 + 0.25));
    proc.fnArray.forEach((fn, i) => {
      const a = proc.argsArray[i];
      if (fn === O.transform) k = pdfjsLib.Util.transform(k, a);
      else if (/^paint/.test(Object.keys(O).find(n => O[n] === fn) || '')) outro = true;
      else if (fn === O.constructPath) {
        const c = a[1]; let j = 0;
        a[0].forEach(op => {
          if (op === O.moveTo || op === O.lineTo) { p(c[j], c[j + 1]); j += 2; }
          else if (op === O.curveTo) { p(c[j + 4], c[j + 5]); j += 6; }
          else if (op === O.curveTo2 || op === O.curveTo3) { p(c[j + 2], c[j + 3]); j += 4; }
          else if (op === O.rectangle) { const [x, y, w, h] = [c[j], c[j + 1], c[j + 2], c[j + 3]]; p(x, y); p(x + w, y); p(x, y + h); p(x + w, y + h); j += 4; }
        });
      }
    });
    if (!pts.size) return outro ? '\uFFFD' : ' ';
    const s = [...pts].map(x => x.split(',').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x.join(',')).join(';');
    let v = 0; for (let i = 0; i < s.length; i++) v = (Math.imul(v, 31) + s.charCodeAt(i)) >>> 0;
    return CONTORNOS.get(v) || '\uFFFD';
  }
  async function textosPeloDesenho(page) {
    const O = pdfjsLib.OPS, X = pdfjsLib.Util.transform, ol = await page.getOperatorList();
    const itens = []; let atual = null, pulou = false;
    let ctm = [1, 0, 0, 1, 0, 0], tm = ctm, lm = ctm, fonte = null, corpo = 1, letras = null, esp = 0, espPal = 0, hz = 1;
    const pilha = [], cache = new Map();
    const abrirFonte = id => {
      if (!cache.has(id)) {
        const f = page.commonObjs.has(id) ? page.commonObjs.get(id) : null;
        const procs = f && f.isType3Font && f.charProcOperatorList;
        const lidas = new Map();
        cache.set(id, procs ? { f, ler: g => {
          const c = g.operatorListId;
          if (!lidas.has(c)) lidas.set(c, procs[c] ? letraDoDesenho(procs[c]) : ' ');
          return lidas.get(c);
        } } : null);
      }
      letras = cache.get(id);
    };
    const por = (ch, larg) => {
      const m = X(ctm, tm), x = m[4], y = m[5], tam = corpo * Math.hypot(m[0], m[1]);
      const passo = atual ? x - atual.ini : 0;   // de um começo de letra ao outro: nenhuma letra passa de 1 corpo
      if (!atual || Math.abs(y - atual.y) > 0.3 || Math.abs(tam - atual.tam) > 0.02 || passo < 0 || passo > 1.3 * tam
        || (pulou && /:\s*$/.test(atual.s)) || (ch !== ' ' && /\s\s$/.test(atual.s))) {
        if (ch === ' ') { pulou = false; return; }
        atual = { s: '', x, y, w: 0, tam, ini: x, larg: 0 }; itens.push(atual);
      } else if (atual.larg && passo - atual.larg > 0.2 * tam && ch !== ' ' && !/\s$/.test(atual.s)) atual.s += ' ';
      pulou = false;
      atual.s += ch; atual.ini = x; atual.w = x - atual.x;
      atual.larg = Math.abs(larg - 1) < 0.001 ? 0 : larg * tam;   // largura 1 = não informada
    };
    ol.fnArray.forEach((fn, i) => {
      const a = ol.argsArray[i];
      if (fn === O.save || fn === O.paintFormXObjectBegin) { pilha.push([ctm, letras, corpo, esp, espPal, hz]); if (fn !== O.save && a && a[0]) ctm = X(ctm, a[0]); }
      else if (fn === O.restore || fn === O.paintFormXObjectEnd) { if (pilha.length) [ctm, letras, corpo, esp, espPal, hz] = pilha.pop(); }
      else if (fn === O.transform) ctm = X(ctm, a);
      else if (fn === O.beginText) { tm = lm = [1, 0, 0, 1, 0, 0]; pulou = true; }
      else if (fn === O.setTextMatrix) { tm = lm = Array.from(a.length === 6 ? a : a[0]); pulou = true; }
      else if (fn === O.moveText) { tm = lm = X(lm, [1, 0, 0, 1, a[0], a[1]]); pulou = true; }
      else if (fn === O.setCharSpacing) esp = a[0];
      else if (fn === O.setWordSpacing) espPal = a[0];
      else if (fn === O.setHScale) hz = a[0] / 100;
      else if (fn === O.setFont) { abrirFonte(a[0]); corpo = a[1]; }
      else if (fn === O.showText && letras) {
        for (const g of a[0]) {
          let anda;
          if (typeof g === 'number') anda = -g * corpo / 1000;
          else if (g) {
            anda = g.width * letras.f.fontMatrix[0] * corpo + esp + (g.isSpace ? espPal : 0);
            por(letras.ler(g), g.width * letras.f.fontMatrix[0]);
          } else continue;
          tm = X(tm, [1, 0, 0, 1, anda * hz, 0]);
        }
      }
    });
    itens.forEach(t => { t.s = t.s.replace(/\s+/g, ' ').trim(); if (t.s === '\uFFFD') t.s = '\uE000'; });   // desenho sozinho = marca do quadrinho
    return itens.filter(t => t.s);
  }

  /* ---------- UF: vale o que está ESCRITO na folha (4.30) ---------- */
  // O pdf.js devolve o item da lista pelo índice guardado (/I). Em várias fichas esse índice ficou no
  // 1º da lista (AC) com "SP" escrito no campo: era daí que vinha o Acre. Aqui lemos o texto desenhado.
  async function textosVisiveis(page) {
    const vis = new Map();
    try {
      const O = pdfjsLib.OPS;
      const ol = await page.getOperatorList({ annotationMode: pdfjsLib.AnnotationMode.ENABLE });
      let id = null;
      ol.fnArray.forEach((fn, i) => {
        const a = ol.argsArray[i];
        if (fn === O.beginAnnotation) { id = a[0]; vis.set(id, ''); }
        else if (fn === O.endAnnotation) id = null;
        else if (id && fn === O.showText)
          vis.set(id, vis.get(id) + a[0].map(g => typeof g === 'number' ? (g < -200 ? ' ' : '') : ((g && g.unicode) || '')).join(''));
      });
    } catch (e) { console.warn('[Preencher] texto visível dos campos indisponível', e); }
    return vis;
  }
  function valorDaLista(a, visiveis) {
    if (visiveis.has(a.id)) return visiveis.get(a.id).replace(/\s+/g, ' ').trim();
    return (Array.isArray(a.fieldValue) ? a.fieldValue.join(' ') : String(a.fieldValue || '')).trim();
  }

  // Há fichas com dois campos "UF3" (RG e conselho) e nenhum "UF2". O nome não diz de quem é a UF;
  // a LINHA diz: UF na linha do RG é do RG, na linha do conselho é do conselho.
  const LINHA_DA_UF = [
    ['UF1', /munic.*nasc|nacionalidade/],
    ['UF2', /^rg$|identidade|emissao/],
    ['UF3', /conselho|cbo/]
  ];
  function distribuirUfs(ufs, vizinhos, campos) {
    if (!ufs.length) return;
    const meio = r => (r[1] + r[3]) / 2;
    const certo = {}, semLinha = [];
    ufs.forEach(u => {
      const linha = vizinhos.filter(v => Math.abs(meio(v.rect) - meio(u.rect)) <= 8).map(v => norm(v.nome));
      const dono = LINHA_DA_UF.find(([, re]) => linha.some(n => re.test(n)));
      if (dono) certo[dono[0]] = u.valor; else semLinha.push(u);
    });
    semLinha.forEach(u => { if (!(u.nome in certo)) certo[u.nome] = u.valor; });
    ufs.forEach(u => { delete campos[u.nome]; });
    Object.assign(campos, certo);
  }

  /* ---------- lê AcroForm normal; fallback se a ficha foi achatada pela assinatura ou é imagem ---------- */
  async function lerFormulario(file) {
    const campos = {}, marcados = [];
    if (ehImagem(file)) {
      await lerImagens([l => telaDoArquivo(file, l)], campos, marcados);
      return { campos, marcados, imagem: true };
    }
    await prepararWorker();
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let teveCampoUtil = false;
    let textosFallback = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const anns = await page.getAnnotations();
      const tc = await page.getTextContent();
      const textos = tc.items.map(it => ({
        s: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: Number(it.width || 0)
      }));
      textosFallback = textosFallback.concat(textos);
      const visiveis = await textosVisiveis(page);
      const ufs = [], vizinhos = [];

      anns.filter(a => a.subtype === 'Widget').forEach(a => {
        const nome = (a.fieldName || '').trim();
        if (a.fieldType === 'Tx' || a.fieldType === 'Ch') {
          const valor = a.fieldType === 'Ch' ? valorDaLista(a, visiveis) : String(a.fieldValue == null ? '' : a.fieldValue).trim();
          if (/^uf\d*$/i.test(nome)) ufs.push({ nome: nome.toUpperCase(), rect: a.rect, valor });
          else vizinhos.push({ nome, rect: a.rect });
          if (valor) { campos[nome] = valor; teveCampoUtil = true; }
        } else if (a.fieldType === 'Btn') {
          const fv = a.fieldValue;
          const on = fv && fv !== 'Off' && (a.buttonValue === fv || a.exportValue === fv || a.checkBox);
          if (on) {
            marcados.push({ label: rotuloMaisProximo(a.rect, textos) });
            teveCampoUtil = true;
          }
        }
        // fieldType === 'Sig' NÃO conta como formulário de cadastro útil.
      });
      distribuirUfs(ufs, vizinhos, campos);
    }

    // A assinatura digital costuma deixar apenas um Widget /Sig e achatar os demais valores.
    // Nessa situação o AcroForm vem vazio, então lemos o texto posicionado da ficha padrão.
    const temDadosPrincipais = !!(
      campos['Nome Completo'] || campos['CPF1'] || campos['RG'] || campos['Função CBO'] || campos['Função CBO'.normalize('NFC')]
    );
    if (!teveCampoUtil || !temDadosPrincipais) {
      extrairFichaAchatada(textosFallback, campos, marcados);
      if (campos['Nome Completo'] || campos['CPF1']) {
        console.log('[Preencher] Ficha assinada/achatada: fallback de texto utilizado.');
      }
    }

    // Texto embaralhado (ficha impressa em PDF): reconhece cada letra pelo contorno exato.
    if (!campos['Nome Completo'] && !campos['CPF1']) {
      const letras = [], c = {}, m = [];
      for (let p = 1; p <= pdf.numPages; p++) letras.push(...await textosPeloDesenho(await pdf.getPage(p)));
      extrairFichaAchatada(letras, c, m);
      if ((c['Nome Completo'] || c['CPF1']) && !Object.values(c).some(v => String(v).includes('\uFFFD'))) {   // letra desconhecida: não usa
        Object.keys(campos).forEach(k => delete campos[k]);
        Object.assign(campos, c); marcados.splice(0, marcados.length, ...m);
      }
    }

    // Nem campo nem texto: a folha foi escaneada. Lê a imagem das páginas.
    let imagem = false;
    if (!campos['Nome Completo'] && !campos['CPF1']) {
      const telas = [];
      for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) telas.push(async l => telaDaPagina(await pdf.getPage(p), l));
      await lerImagens(telas, campos, marcados);
      imagem = true;
    }
    return { campos, marcados, imagem };
  }

  /* ---------- ficha ESCANEADA ou foto (4.30) ---------- */
  // OCR dentro do próprio navegador: a ficha não é enviada para lugar nenhum. Só baixa o leitor, e só
  // quando aparece uma imagem. Lê texto digitado/impresso; letra de mão não é confiável.
  const OCR = {
    lib: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    integridade: 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F',
    opcoes: {
      workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int'
    },
    // [largura, modo]: cada passada enxerga linhas diferentes. As seguintes só rodam se faltou campo.
    passadas: [[1500, '11'], [1800, '3'], [2400, '3']]
  };
  function ehImagem(f) { return /^image\//.test(f.type || '') || /\.(jpe?g|png|webp|bmp)$/i.test(f.name || ''); }
  function novaTela(w, h) {
    const t = document.createElement('canvas'); t.width = Math.round(w); t.height = Math.round(h);
    const c = t.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, t.width, t.height);
    return t;
  }
  async function telaDaPagina(page, largura) {
    const vp = page.getViewport({ scale: largura / page.getViewport({ scale: 1 }).width });
    const t = novaTela(vp.width, vp.height);
    // 'print' desenha mesmo com a aba em segundo plano; no modo normal o navegador pausa e a leitura trava.
    await page.render({ canvasContext: t.getContext('2d'), viewport: vp, intent: 'print' }).promise;
    return t;
  }
  async function telaDoArquivo(file, largura) {
    const img = await createImageBitmap(file);
    const k = largura / img.width;
    const t = novaTela(img.width * k, img.height * k);
    t.getContext('2d').drawImage(img, 0, 0, t.width, t.height);
    return t;
  }
  let ocrPromise = null;
  function prepararOcr() {
    if (!ocrPromise) ocrPromise = (async () => {
      const r = await fetch(OCR.lib, { integrity: OCR.integridade });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const mod = { exports: {} };
      new Function('module', 'exports', await r.text())(mod, mod.exports);
      const w = await mod.exports.createWorker('por', 1, Object.assign({
        logger: m => { if (m.status === 'recognizing text') status('Lendo imagem... ' + Math.round(m.progress * 100) + '%'); }
      }, OCR.opcoes));
      return w;
    })().catch(e => { ocrPromise = null; console.error('[OCR]', e); throw new Error('Leitor de imagem não carregou. Tente de novo.'); });
    return ocrPromise;
  }
  async function lerImagens(telas, campos, marcados) {
    status('Lendo imagem...');
    const ocr = await prepararOcr();
    const FALTA = ['Nome Completo', 'CPF1', 'NASC1', 'Município de Nascimento', 'UF1', 'RG', 'UF2', 'Email', 'CELULAR',
      'Endereço Completo', 'Bairro', 'Cidade', 'CEP1', 'Função CBO', 'N do Conselho', 'UF3', 'Grau de Escolaridade'];
    for (const desenhar of telas) {
      for (const [largura, modo] of OCR.passadas) {
        const tela = await desenhar(largura);
        await ocr.setParameters({ tessedit_pageseg_mode: modo });
        const { data } = await ocr.recognize(tela);
        const palavras = (data.words || []).filter(w => w.text.trim())
          .map(w => ({ s: w.text.trim(), x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }));
        camposDaImagem(palavras, tela, campos, marcados);   // só completa o que ainda está vazio
        if (FALTA.every(k => campos[k])) break;
      }
      if (campos['Nome Completo'] || campos['CPF1']) return;
    }
    throw new Error('Não consegui ler a imagem. Escaneie reta e nítida (300 dpi).');
  }

  // Linhas da ficha: rótulos na ordem em que aparecem. O valor é o que está entre um rótulo e o próximo.
  const LINHAS_FICHA = [
    [['UNIDADES1', /^.{0,4}estabelecimento de saude\s*[:;.]?/]],
    [['', /ine da equipe\s*[:;.]?/], ['ENTRADA', /entrada no estabelecimento\s*[:;.]?/]],
    [['CPF', /\bcpf\s*[:;.]?/], ['SEXO', /\bsexo\s*[:;.]?/]],
    [['Nome Completo', /nome completo\s*[:;.]?/]],
    [['Nome da Mãe', /nome da mae\s*[:;.]?/]],
    [['Nome do Pai', /nome do pai\s*[:;.]?/]],
    [['NASC', /data de nascimento\s*[:;.]?/], ['RAÇA/COR', /raca\s*\/?\s*cor\s*[:;.]?/]],
    [['Município de Nascimento', /municipio de nascimento\s*[:;.]?/], ['UF1', /\bestado\s*[:;.]?/], ['Nacionalidade', /nacionalidade\s*[:;.]?/]],
    [['Email', /\be\s*-?\s*mail\s*[:;.]?/], ['CELULAR', /celular\s*[:;.]?/]],
    [['RG', /\brg\s*[:;.]?/], ['UF2', /\buf\s*[:;.]?/], ['', /emissao\s*[:;.]?/]],
    [['Endereço Completo', /endereco completo\s*[:;.]?/]],
    [['Bairro', /\bbairro\s*[:;.]?/], ['Cidade', /\bcidade\s*[:;.]?/], ['CEP', /\bcep\s*[:;.]?/]],
    [['Função CBO', /funcao\s*\(?\s*cbo\s*\)?\s*[:;.]?/], ['N do Conselho', /n?.{0,3}do conselho\s*[:;.]?/], ['UF3', /\buf\s*[:;.]?/]],
    [['Grau de Escolaridade', /grau de escolaridade\s*[:;.]?/], ['', /medico preceptor/]]
  ];
  function camposDaImagem(palavras, tela, campos, marcados) {
    const linhas = [];
    palavras.slice().sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1)).forEach(w => {
      const cy = (w.y0 + w.y1) / 2;
      const l = linhas.find(x => Math.abs(x.cy - cy) <= tela.width * 0.014);
      if (l) { l.w.push(w); l.cy = l.w.reduce((t, i) => t + (i.y0 + i.y1) / 2, 0) / l.w.length; }
      else linhas.push({ cy, w: [w] });
    });
    const lidos = {};
    let cpfX = null, sexoW = null;
    for (const l of linhas) {
      l.w.sort((a, b) => a.x0 - b.x0);
      const txt = l.w.map(w => w.s).join(' ').normalize('NFC');
      const n = Array.from(txt, c => norm(c) || (c === ' ' ? ' ' : c)).map(c => c[0]).join('');   // mesmo tamanho de txt
      for (const rotulos of LINHAS_FICHA) {
        const pos = []; let de = 0;
        for (const [campo, re] of rotulos) {
          const m = n.slice(de).match(re);
          if (m) { pos.push({ campo, ini: de + m.index, fim: de + m.index + m[0].length }); de = de + m.index + m[0].length; }
        }
        if (!pos.length || pos[0].campo !== rotulos[0][0]) continue;
        pos.forEach((p, i) => {
          if (p.campo && !lidos[p.campo]) lidos[p.campo] = txt.slice(p.fim, i + 1 < pos.length ? pos[i + 1].ini : undefined).trim();
        });
        if (rotulos[0][0] === 'CPF') {
          cpfX = l.w[0].x0; sexoW = l.w.find(w => /^sexo/.test(norm(w.s))) || null;
        }
        break;
      }
    }
    const letras = v => String(v || '').replace(/[_|\[\]{}<>~^"“”]+/g, ' ').replace(/^[^A-Za-zÀ-ÿ0-9(]+|[^A-Za-zÀ-ÿ0-9).]+$/g, '').replace(/\s+/g, ' ').trim();
    const por = (k, v) => { if (v && !campos[k]) campos[k] = v; };
    ['UNIDADES1', 'Nome Completo', 'Nome da Mãe', 'Nome do Pai', 'RAÇA/COR', 'Município de Nascimento', 'Nacionalidade',
      'RG', 'Endereço Completo', 'Bairro', 'Cidade', 'Função CBO', 'N do Conselho', 'Grau de Escolaridade']
      .forEach(k => por(k, letras(lidos[k])));
    // Unidade com o CNES escrito: vale o código, que não sofre com letra lida errada.
    const cnes = (String(lidos.UNIDADES1 || '').match(/\b\d{7}\b/) || [])[0];
    if (cnes && nomeDaUnidade(cnes)) campos['UNIDADES1'] = nomeDaUnidade(cnes);
    ['UF1', 'UF2', 'UF3'].forEach(k => por(k, siglaUf(letras(lidos[k]))));
    // O leitor troca "@" por Q, & ou ©: só conserta quando logo depois vem um provedor conhecido.
    const mail = String(lidos.Email || '').replace(/\s+/g, '')
      .replace(/^([\w.+-]+?)[Q&©®]+(?=(?:gmail|outlook|hotmail|yahoo|icloud|live|msn|uol|bol|terra)\.com(?:\.br)?$)/i, '$1@')
      .match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);
    if (mail) por('Email', mail[0]);
    const cel = soDig(lidos.CELULAR); if (cel.length === 10 || cel.length === 11) por('CELULAR', cel);
    const cpf = soDig(lidos.CPF);
    if (cpfValido(cpf)) [[0, 3], [3, 6], [6, 9], [9, 11]].forEach(([a, b], i) => por('CPF' + (i + 1), cpf.slice(a, b)));
    const cep = soDig(lidos.CEP); if (cep.length === 8) { por('CEP1', cep.slice(0, 5)); por('CEP2', cep.slice(5)); }
    [['NASC', lidos.NASC], ['ENTRADA', lidos.ENTRADA]].forEach(([k, v]) => {
      const g = soDig(v);
      if (g.length === 8 && +g.slice(0, 2) <= 31 && +g.slice(2, 4) <= 12) { por(k + '1', g.slice(0, 2)); por(k + '2', g.slice(2, 4)); por(k + '3', g.slice(4)); }
    });
    // Sexo: compara a tinta dentro dos quadrinhos M e F. Medidas da ficha: CPF em x=48, Sexo em 310, quadros em 351 e 388.
    if (sexoW && cpfX != null && !marcados.some(x => /^[MF]$/.test(x.label))) {
      const pt = (sexoW.x0 - cpfX) / 262, cy = (sexoW.y0 + sexoW.y1) / 2, lado = Math.round(11 * pt);
      const tinta = dx => {
        const g = tela.getContext('2d').getImageData(Math.round(sexoW.x0 + dx * pt - lado / 2), Math.round(cy - lado / 2 - pt), lado, lado).data;
        let t = 0; for (let i = 0; i < g.length; i += 4) if (g[i] + g[i + 1] + g[i + 2] < 330) t++;
        return t / (g.length / 4);
      };
      if (pt > 0.5) { const m = tinta(41), f = tinta(78); if (Math.max(m, f) > 0.06 && Math.max(m, f) > 2.5 * Math.min(m, f)) marcados.push({ label: m > f ? 'M' : 'F' }); }
    }
  }
  function cpfValido(c) {
    if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    const dv = k => { let t = 0; for (let i = 0; i < k; i++) t += +c[i] * (k + 1 - i); return ((t * 10) % 11) % 10; };
    return dv(9) === +c[9] && dv(10) === +c[10];
  }

  function rotuloMaisProximo(rect, textos) {
    const cy = (rect[1] + rect[3]) / 2, x2 = rect[2]; let melhor = null, dist = 1e9;
    textos.forEach(t => { if (!t.s.trim()) return; if (Math.abs(t.y - cy) > 7) return;
      const dx = t.x - x2; if (dx < -3) return; if (dx < dist) { dist = dx; melhor = t.s.trim(); } });
    return melhor || '';
  }

  /* ---------- AcroForm -> dados ---------- */

  // Se o município vier com UF no próprio texto (ex.: "Formosa - GO",
  // "Campinas/SP", "Curitiba PR"), separa município e estado.
  // Reconhece TODAS as 27 UFs brasileiras e só trata o sufixo como estado
  // quando ele for uma sigla oficial válida.
  const UFS_BRASIL = Object.freeze({
    AC:'Acre', AL:'Alagoas', AP:'Amapá', AM:'Amazonas', BA:'Bahia', CE:'Ceará',
    DF:'Distrito Federal', ES:'Espírito Santo', GO:'Goiás', MA:'Maranhão', MT:'Mato Grosso',
    MS:'Mato Grosso do Sul', MG:'Minas Gerais', PA:'Pará', PB:'Paraíba', PR:'Paraná',
    PE:'Pernambuco', PI:'Piauí', RJ:'Rio de Janeiro', RN:'Rio Grande do Norte', RS:'Rio Grande do Sul',
    RO:'Rondônia', RR:'Roraima', SC:'Santa Catarina', SP:'São Paulo', SE:'Sergipe', TO:'Tocantins'
  });

  // Se a própria ficha escrever a UF junto do município, separa os dois campos.
  // Exemplos aceitos: FORMOSA - GO | FORMOSA/GO | FORMOSA GO | FORMOSA (GO) | FORMOSA, GO
  // Não tenta adivinhar o estado pelo nome da cidade: só usa uma sigla oficial explicitamente escrita.
  function separarMunicipioUf(valor) {
    const raw = String(valor || '').replace(/\s+/g, ' ').trim();
    if (!raw) return { municipio:'', uf:'', original:'' };

    const padroes = [
      /^(.*?)\s*\(([A-Za-z]{2})\)\s*$/,
      /^(.*?)\s*[-–—\/,;:]\s*([A-Za-z]{2})\s*$/,
      /^(.*?)\s+([A-Za-z]{2})\s*$/
    ];

    let m = null;
    for (const re of padroes) {
      m = raw.match(re);
      if (m) break;
    }
    if (!m) return { municipio:raw, uf:'', original:raw };

    const uf = String(m[2] || '').toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(UFS_BRASIL, uf)) {
      return { municipio:raw, uf:'', original:raw };
    }

    const municipio = String(m[1] || '')
      .replace(/[\s,;:\-–—\/]+$/g, '')
      .trim();
    if (!municipio) return { municipio:raw, uf:'', original:raw };

    return { municipio, uf, original:raw };
  }

  // "SP", "sp", "S.P.", "São Paulo", "SSP/SP" -> "SP". Sem UF reconhecível -> "".
  function siglaUf(valor) {
    const n = norm(valor).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!n) return '';
    const junto = n.replace(/ /g, '').toUpperCase();
    if (UFS_BRASIL[junto]) return junto;
    const siglas = Object.keys(UFS_BRASIL);
    const porNome = siglas.filter(u => (' ' + n + ' ').includes(' ' + norm(UFS_BRASIL[u]) + ' '))
      .sort((a, b) => UFS_BRASIL[b].length - UFS_BRASIL[a].length)[0];
    if (porNome) return porNome;
    const soltas = n.toUpperCase().split(' ').filter(p => UFS_BRASIL[p]);
    return new Set(soltas).size === 1 ? soltas[0] : '';
  }

  // Acre é o 1º da lista: fica lá quando ninguém escolhe. Só vale se a própria ficha confirmar.
  const CIDADES_ACRE = new Set(['acrelandia','assis brasil','brasileia','bujari','capixaba','cruzeiro do sul','epitaciolandia',
    'feijo','jordao','mancio lima','manoel urbano','marechal thaumaturgo','placido de castro','porto acre','porto walter',
    'rio branco','rodrigues alves','santa rosa do purus','sena madureira','senador guiomard','tarauaca','xapuri']);
  function acreConfirmado(d) {
    return d.ufNascPeloMunicipio === 'AC' || CIDADES_ACRE.has(norm(d.municipioNasc)) || /^699\d{5}$/.test(d.cep || '');
  }

  function montar(form) {
    const c = form.campos, m = form.marcados.map(x => norm(x.label));
    const get = (...n) => { for (const k of n) if (c[k] != null) return c[k]; return ''; };
    const data = (a,b,d) => { const p=[get(a),get(b),get(d)]; if(!p.every(Boolean)) return '';
      let y=p[2]; if(y.length===2) y='20'+y; return `${p[0]}/${p[1]}/${y}`; };
    const end = get('Endereço Completo'); let logr = end, num = '';
    let mm = end.match(/^(.*?),\s*(?:n[º°o.]?\s*)?(\d+[A-Za-z]?)\b/i)   // "..., 447" ou "..., nº 19"
          || end.match(/^(.+?)[,\s]+(\d{1,6}[A-Za-z]?)\s*$/);           // número no fim, sem vírgula
    if (mm) { logr = mm[1].replace(/[,\s]+$/,'').trim(); num = mm[2].trim(); }
    const tem = re => m.some(l => re.test(l));
    let sexo = ''; if (tem(/^m$|masculino/)) sexo='M'; if (tem(/^f$|feminino/)) sexo='F';

    const municipioNascRaw = get('Município de Nascimento','Munic\u00edpio de Nascimento');
    const municipioUf = separarMunicipioUf(municipioNascRaw);
    const ufNascFicha = siglaUf(get('UF1'));
    // Quando o próprio município traz "- UF", essa informação explícita tem prioridade.
    // Ex.: "Formosa - GO" -> município Formosa + estado Goiás, mesmo se UF1 vier divergente.
    const ufNascFinal = municipioUf.uf || ufNascFicha;

    return {
      nome:get('Nome Completo'), nomeMae:get('Nome da Mãe','Nome da M\u00e3e'), nomePai:get('Nome do Pai'),
      email:get('Email').toLowerCase(), celular:soDig(get('CELULAR')), rg:get('RG'),
      cpf:[get('CPF1'),get('CPF2'),get('CPF3'),get('CPF4')].filter(Boolean).join(''),
      dataNascimento:data('NASC1','NASC2','NASC3'), dataAdmissao:data('ENTRADA1','ENTRADA2','ENTRADA3'),
      cep:soDig(get('CEP1')+get('CEP2')), logradouro:logr, numero:num, bairro:get('Bairro'),
      cidadeResid:get('Cidade'),
      municipioNasc:municipioUf.municipio,
      municipioNascOriginal:municipioUf.original,
      ufNascPeloMunicipio:municipioUf.uf,
      ufNascFicha,
      // UF1 = nascimento | UF2 = RG | UF3 = conselho. Não reutilizar uma UF em outro campo.
      // Se o município trouxer sufixo de UF válido, ele tem prioridade sobre UF1.
      ufNasc:ufNascFinal, ufRg:siglaUf(get('UF2')), ufConselho:siglaUf(get('UF3')), nacionalidade:get('Nacionalidade').trim(), raca:get('RAÇA/COR','RA\u00c7A/COR').trim(),
      escolaridade:get('Grau de Escolaridade'), conselho:get('N do Conselho'),
      funcaoCBO:get('Função CBO','Fun\u00e7\u00e3o CBO'), unidade:get('UNIDADES1').trim(),
      sexo, autonomo:tem(/autonomo|autônomo/), imagem:!!form.imagem
    };
  }

  /* ---------- texto colado (4.28) ---------- */
  // Lê dados no formato "RÓTULO: valor", um por linha (mensagem de WhatsApp, e-mail ou .txt).
  // Devolve o MESMO objeto que montar() devolve para a ficha PDF, então o preenchimento é o mesmo.
  const CONSELHOS = 'CRM|COREN|CRO|CRF|CRP|CRN|CREFITO|CRESS|CREF|CRBM|CRBIO|CRFA|CRFO|CRMV|CRTR|CRQ|CRA|CRC|OAB';
  // CBO de médico pela especialidade (só os que têm código certo; o resto vai pelo texto)
  const CBO_MEDICO = [
    [/generalista|clinic[oa]( geral)?$|^clinico|medicina geral|^geral$/, '225125', 'Médico clínico'],
    [/pediatr/, '225124', 'Médico pediatra'],
  ];
  function dataTexto(v){
    const m = String(v||'').match(/(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2,4})/);
    if (!m) return '';
    let y = m[3]; if (y.length === 2) y = (Number(y) > 30 ? '19' : '20') + y;
    return m[1].padStart(2,'0') + '/' + m[2].padStart(2,'0') + '/' + y;
  }
  function lerTexto(texto){
    const linhas = String(texto||'').replace(/\r/g,'').split('\n');
    const d = { nome:'', nomeMae:'', nomePai:'', email:'', celular:'', rg:'', cpf:'', dataNascimento:'', dataAdmissao:'',
      cep:'', logradouro:'', numero:'', bairro:'', cidadeResid:'', municipioNasc:'', municipioNascOriginal:'',
      ufNascPeloMunicipio:'', ufNascFicha:'', ufNasc:'', ufRg:'', ufConselho:'', nacionalidade:'', raca:'',
      escolaridade:'', conselho:'', funcaoCBO:'', unidade:'', sexo:'', autonomo:false, cns:'',
      origem:'texto', siglaConselho:'', naoUsados:[], cboPeloTexto:'' };
    let funcao = '', especialidade = '', area = '', endereco = '';
    for (const bruta of linhas) {
      const i = bruta.indexOf(':');
      if (i < 1) continue;
      const rotulo = bruta.slice(0, i).trim(), v = bruta.slice(i + 1).trim();
      if (!v) continue;
      const r = norm(rotulo).replace(/[^a-z0-9 \-\/]/g, ' ').replace(/\s+/g, ' ').trim();
      const mc = rotulo.match(new RegExp('^\\s*(?:n[º°o.]?\\s*(?:do\\s+)?)?(' + CONSELHOS + ')\\b\\s*(?:[-\\/ ]\\s*([A-Za-z]{2})\\b)?', 'i'));
      if (mc) {                                                   // "CRM-SP: 123456"
        d.siglaConselho = mc[1].toUpperCase();
        d.conselho = soDig(v) || v;
        const ufv = (v.match(/[-\/ ]\s*([A-Za-z]{2})\s*$/) || [])[1];
        const uf = String(mc[2] || ufv || '').toUpperCase();
        if (UFS_BRASIL[uf]) d.ufConselho = uf;
      } else if (/conselho|registro profissional/.test(r)) {
        d.conselho = soDig(v) || v;
        const uf = String((v.match(/[-\/ ]\s*([A-Za-z]{2})\s*$/) || [])[1] || '').toUpperCase();
        if (UFS_BRASIL[uf]) d.ufConselho = uf;
      }
      else if (/^cpf\b/.test(r)) d.cpf = soDig(v);
      else if (/^(rg|identidade|documento de identidade)\b/.test(r)) {
        const uf = String((v.match(/(?:ssp|sds|sesp|pc|detran)?\s*[-\/ ]\s*([A-Za-z]{2})\s*$/i) || [])[1] || '').toUpperCase();
        if (UFS_BRASIL[uf]) { d.ufRg = uf; d.rg = v.replace(/\s*(?:ssp|sds|sesp|pc|detran)?\s*[-\/ ]\s*[A-Za-z]{2}\s*$/i, '').trim(); }
        else d.rg = v;
      }
      else if (/\bmae\b/.test(r)) d.nomeMae = v;
      else if (/\bpai\b/.test(r)) d.nomePai = v;
      else if (/^nome\b/.test(r)) d.nome = v;
      else if (/nasc/.test(r) && /munic|cidade|natural|local/.test(r)) {
        const mu = separarMunicipioUf(v); d.municipioNasc = mu.municipio; d.municipioNascOriginal = mu.original; d.ufNascPeloMunicipio = mu.uf; d.ufNasc = mu.uf;
      }
      else if (/^naturalidade/.test(r)) { const mu = separarMunicipioUf(v); d.municipioNasc = mu.municipio; d.municipioNascOriginal = mu.original; d.ufNascPeloMunicipio = mu.uf; d.ufNasc = mu.uf; }
      else if (/nasc/.test(r)) d.dataNascimento = dataTexto(v);
      else if (/admiss|entrada|inicio/.test(r)) d.dataAdmissao = dataTexto(v);
      else if (/endereco|logradouro|residencia/.test(r)) endereco = v;
      else if (/^cep\b/.test(r)) d.cep = soDig(v);
      else if (/^bairro/.test(r)) d.bairro = v;
      else if (/^(cidade|municipio)( de residencia)?$/.test(r)) d.cidadeResid = v;
      else if (/\be[ -]?mail\b/.test(r)) d.email = v.toLowerCase();
      else if (/celular|telefone|whats|contato/.test(r)) { let t = soDig(v); if (t.length === 13 && t.startsWith('55')) t = t.slice(2); d.celular = t; }
      else if (/cartao (do )?sus|\bcns\b|cartao nacional/.test(r)) { const n = soDig(v); if (n.length === 15) d.cns = n; }
      else if (/^(sexo|genero)/.test(r)) { const s = norm(v); d.sexo = /^m|masc/.test(s) ? 'M' : /^f|fem/.test(s) ? 'F' : ''; }
      else if (/cbo|funcao|cargo|ocupacao/.test(r)) funcao = v;
      else if (/especialidade/.test(r)) especialidade = v;
      else if (/area de atuacao/.test(r)) area = v;
      else if (/unidade|local de (atendimento|trabalho)|lotacao/.test(r)) d.unidade = v;
      else if (/escolaridade|formacao academica/.test(r)) d.escolaridade = v;
      else if (/raca|\bcor\b/.test(r)) d.raca = v;
      else if (/nacionalidade/.test(r)) d.nacionalidade = v;
      else if (/vinculo/.test(r)) d.autonomo = /autonom/.test(norm(v));
      else d.naoUsados.push(rotulo);
    }
    // endereço: tira o CEP do meio e separa o número (mesma regra da ficha PDF)
    if (endereco) {
      const mcep = endereco.match(/\bcep\b[\s:.\-]*(\d{2}\.?\d{3}\s*-?\s*\d{3})/i) || endereco.match(/\b(\d{5}-\d{3})\b/);
      if (mcep) { if (!d.cep) d.cep = soDig(mcep[1]); endereco = endereco.replace(mcep[0], ' ').replace(/[\s,;\-]+$/, '').replace(/\s+/g, ' ').trim(); }
      let logr = endereco, num = '';
      const mm = endereco.match(/^(.*?),\s*(?:n[º°o.]?\s*)?(\d+[A-Za-z]?)\b/i) || endereco.match(/^(.+?)[,\s]+(?:n[º°o.]?\s*)?(\d{1,6}[A-Za-z]?)\s*$/i);
      if (mm) { logr = mm[1].replace(/[,\s]+$/, '').trim(); num = mm[2].trim(); }
      d.logradouro = logr; d.numero = num;
    }
    // unidade: "GUARUJA PAM" -> "PAM" (o município não faz parte do nome da unidade)
    if (d.unidade) {
      const semCidade = d.unidade.replace(/^\s*guaruj[aá]\b[\s\-–—\/:,]*/i, '').trim();
      if (semCidade.length >= 3) d.unidade = semCidade;
    }
    // ocupação: o que vier escrito como função/CBO manda; médico sem função usa a especialidade
    if (funcao) d.funcaoCBO = funcao;
    else if (d.siglaConselho === 'CRM') {
      const e = norm(especialidade);
      const achou = CBO_MEDICO.find(([re]) => re.test(e || 'generalista'));
      if (achou) { d.funcaoCBO = achou[1]; d.cboPeloTexto = (especialidade || 'sem especialidade') + ' → ' + achou[2] + ' (' + achou[1] + ')'; }
      else { d.funcaoCBO = 'Médico ' + especialidade; d.cboPeloTexto = especialidade + ' → ' + d.funcaoCBO; }
    } else if (especialidade) d.funcaoCBO = especialidade;
    // conselho de médico = curso superior completo (só se o texto não disser outra coisa)
    if (!d.escolaridade && d.siglaConselho) d.escolaridade = 'Superior completo';
    if (area) d.naoUsados.push('Área de atuação');
    return d;
  }
  /* ---------- fim texto colado ---------- */

  /* ---------- preenche ---------- */
  const rel = { ok: [], vazio: [] };
  let avisoCboPersistente = '';
  async function preencher(d) {
    rel.ok = []; rel.vazio = []; avisoCboPersistente = '';
    if (d.origem === 'texto') {
      rel.ok.push('Lido do texto colado');
      if (d.cboPeloTexto) rel.ok.push('CBO pela especialidade: ' + d.cboPeloTexto);
      if (d.naoUsados && d.naoUsados.length) rel.vazio.push('Sem campo no cadastro (não preenchido): ' + d.naoUsados.join(', '));
      if (!d.sexo) { /* o aviso "Sexo (confira)" já sai abaixo */ }
    }
    const avisos = [];
    if (d.imagem) avisos.push('Ficha escaneada: confira tudo antes de salvar.' + (d.email ? ' E-mail: confira letra por letra.' : ''));
    if (document.querySelector('.entity_table input[id*="ocupacao_id"]')) avisos.push('A grade já tinha ocupação. Confira.');

    // Município com UF embutida tem prioridade sobre UF1.
    // Não é uma inferência por nome da cidade: a sigla precisa estar escrita na própria ficha.
    if (d.ufNascPeloMunicipio) {
      rel.ok.push('Município nascimento: ' + d.municipioNasc + ' / ' + d.ufNascPeloMunicipio);
      if (d.ufNascFicha && norm(d.ufNascFicha) !== norm(d.ufNascPeloMunicipio)) {
        rel.vazio.push(
          'UF nascimento divergente na ficha: município "' + d.municipioNascOriginal +
          '" indica ' + d.ufNascPeloMunicipio + ', mas UF1 informa ' + d.ufNascFicha +
          ' — usado ' + estado(d.ufNascPeloMunicipio)
        );
      }
    }

    if (CONFIG.tipoCadastroPadrao) setSel('profissional_tipo_cadastro_profissional_id', CONFIG.tipoCadastroPadrao);
    if (CONFIG.tipoProfissionalPadrao) setSel('profissional_tipo_profissional_id', CONFIG.tipoProfissionalPadrao);
    chk(CONFIG.profissionalDeSaude ? 'profissional_profissional_saude_true' : 'profissional_profissional_saude_false');

    setT('profissional_nome', d.nome, 'Nome');
    setT('profissional_nome_mae', d.nomeMae, 'Mãe');
    setT('profissional_nome_pai', d.nomePai, 'Pai');
    setT('profissional_data_nascimento', d.dataNascimento, 'Nascimento');
    setT('profissional_email', d.email, 'E-mail');
    setT('profissional_telefone_celular', d.celular, 'Celular');
    setT('profissional_cpf_numero', d.cpf, 'CPF');
    setT('profissional_identidade_numero', d.rg, 'RG');
    setT('profissional_numero_conselho', d.conselho, 'Conselho');
    setDataSemCalendario('profissional_data_admissao', d.dataAdmissao, 'Admissão');
    if (d.cns) setT('profissional_codigo_cns', d.cns, 'CNS');
    // carga horária: não preenchida de propósito

    if (d.sexo === 'M') chk('profissional_sexo_id_1');
    else if (d.sexo === 'F') chk('profissional_sexo_id_2');
    else rel.vazio.push('Sexo (confira)');
    chk(d.autonomo ? 'profissional_tipo_relacao_profissional_id_2' : 'profissional_tipo_relacao_profissional_id_1');
    rel.ok.push(d.autonomo ? 'Vínculo: Autônomo' : 'Vínculo: Com Vínculo');

    if (d.nacionalidade) setSel('profissional_nacionalidade_id', d.nacionalidade);
    if (d.raca) setSel('profissional_raca_cor_id', d.raca);
    if (d.escolaridade) setSel('profissional_grau_escolaridade_id', mapEscolaridade(d.escolaridade));

    // Normaliza a ocupação ANTES de qualquer dependência de conselho/CBO.
    // Atendente Administrativo e Estagiário usam Assistente Administrativo (4110-10).
    const ocupFicha = normalizarOcupacaoFicha(d.funcaoCBO);
    if (ocupFicha.aviso) avisos.push(ocupFicha.aviso);
    const ocupBusca = ocupFicha.busca;

    // Sobra de outra ficha lida na mesma página: sem isto, o CBO/unidade anterior ficava no campo.
    if (ocupBusca) await limparToken('profissional_ocupacao_token');
    if (d.unidade) await limparToken('profissional_unidade_token');
    if (d.municipioNasc) await limparToken('profissional_nascimento_municipio_token');

    // 1) CEP PRIMEIRO. O Saúde Simples pode reconstruir vários selects enquanto
    //    resolve o endereço; por isso nenhum estado é definido antes desta etapa.
    if (d.cep) {
      await digitarCepDevagar('profissional_residencia_cep', d.cep);
      blur('profissional_residencia_cep');
      await esperarAutofillCepCompleto();
      rel.ok.push('CEP (autofill)');
    }
    setT('profissional_residencia_numero', d.numero, 'Número');

    // 2) UFs pessoais com origem independente na ficha:
    // UF1 = nascimento | UF2 = RG. Campo vazio na ficha = campo vazio no sistema.
    // A UF do conselho (UF3) só é aplicada DEPOIS do órgão de classe, porque esse
    // select pode ser reconstruído quando o conselho profissional é escolhido.
    await aplicarUfsPessoaisFicha(d);

    // AUTOCOMPLETES — só o município de NASCIMENTO (o de residência vem do CEP)
    if (d.municipioNasc) await selToken(['nascimento_municipio','nascimento'], d.municipioNasc, 'Município nascimento');

    // resolve a unidade: apelido salvo > mapa > pergunta (e aprende para a próxima)
    let uni = resolverUnidade(d.unidade);
    if (!uni && d.unidade) uni = await perguntarUnidade(d.unidade);
    const unidadeNome = uni ? uni.nome : d.unidade;
    const unidadeCod  = uni ? uni.cnes : '';

    // Ocupação + unidade e, com os dois preenchidos, clicar em "Incluir".
    // Para ocupações normalizadas, o CÓDIGO é a primeira chave de busca.
    if (ocupFicha.corrigido) {
      rel.ok.push('CBO ajustado: ' + ocupFicha.original + ' → ' + ocupFicha.busca + ' (' + ocupFicha.codigo + ')');
    }
    const okOcup = ocupBusca ? await selOcupacao(ocupFicha, avisos) : '';

    // ÓRGÃO DE CLASSE É DEDUZIDO PELO CBO.
    // Quando a ficha traz apenas o código (ex.: 225125), usamos o texto da ocupação
    // realmente selecionada no Saúde Simples (ex.: MÉDICO ...) para descobrir CRM,
    // COREN, CRO, CRP, CRF, CREFITO etc. Se a profissão não exige conselho, fica vazio.
    const textoCboSelecionado = okOcup || ocupBusca || d.funcaoCBO || '';
    const orgaoClasse = mapOrgaoClasse(textoCboSelecionado) || d.siglaConselho || '';
    if (orgaoClasse) {
      await setSelPrefixoConfirmado('profissional_orgao_classe_id', orgaoClasse, 'Órgão classe ('+orgaoClasse+')');
    } else {
      await limparSelectConfirmado('profissional_orgao_classe_id', 'Órgão classe');
    }

    // UF3 pertence ao CONSELHO e só vem da ficha. Nunca é deduzida.
    await aplicarUfConselhoFicha(d);

    const okUni  = unidadeNome ? await selUnidade(unidadeNome, unidadeCod, d.unidade) : '';
    if (okOcup && okUni) { await espera(500); await clicarIncluir(); }
    else if (okOcup || okUni) rel.vazio.push('Incluir (preencha ocupação E unidade antes)');

    // BLINDAGEM FINAL: callbacks de ocupação/unidade podem reconstruir selects.
    // Reaplica somente o que tem origem válida: UFs pessoais da ficha, órgão de classe
    // deduzido do CBO e UF do conselho somente quando preenchida na ficha.
    await aplicarUfsPessoaisFicha(d);
    if (orgaoClasse) {
      await setSelPrefixoConfirmado('profissional_orgao_classe_id', orgaoClasse, 'Órgão classe ('+orgaoClasse+')');
    } else {
      await limparSelectConfirmado('profissional_orgao_classe_id', 'Órgão classe');
    }
    await aplicarUfConselhoFicha(d);

    await tirarAcreSemProva(d, avisos);

    // Só mostra os avisos depois que os campos principais já foram preenchidos
    // e a tentativa de inclusão da ocupação/unidade terminou.
    avisoCboPersistente = avisos.join('\n');

    if (d.cpf) {
      status('Consultando o CNES pelo CPF...');
      try {
        const perfil = await buscarCnesPerfil(d.cpf);
        if (perfil) {
          if (perfil.cns) setT('profissional_codigo_cns', perfil.cns, 'CNS');
          else if (!d.cns) rel.vazio.push('CNS — não veio do CNES');
          const dComparacao = ocupFicha.corrigido ? Object.assign({}, d, { funcaoCBO: ocupFicha.busca }) : d;
          compararCnes(dComparacao, perfil, unidadeCod, unidadeNome);
        } else {
          if (!d.cns) { rel.vazio.push('CNS — não encontrado no CNES'); avisarFallback(); }
          alerta('warn', 'Profissional não encontrado no CNES pelo CPF. Use o fluxo de munícipes (botão +) para puxar do DataSUS.');
        }
      } catch (e) { rel.vazio.push('CNES — falha'); avisarFallback(); console.warn('[CNES]', e); }
    } else if (avisoCboPersistente) {
      alerta('warn', avisoCboPersistente);
    }
    const resumo = '✓ ' + rel.ok.length + ' preenchidos' + (rel.vazio.length ? '  ·  ⚠ ' + rel.vazio.length + ' a conferir' : '');
    status(resumo);
    const det = elx('ps_det');
    if (det) det.innerHTML =
      '<b>Preenchidos:</b> ' + (rel.ok.map(esc).join(', ') || '—') +
      (rel.vazio.length ? '<br><b class="v">A conferir:</b> <span class="v">' + rel.vazio.map(esc).join(', ') + '</span>' : '');
  }
  function esc(s){ return String(s).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
  function avisarFallback(){ console.log('[CNS] Fluxo manual: ' + CONFIG.municipesUrl + ' > botão "+" > digite o CPF (puxa do DataSUS).'); }

  /* ---------- autocomplete (jQuery tokenInput): acha o campo, digita, espera a lista e clica ---------- */
  function tokensBusca(){ return Array.from(document.querySelectorAll('input[id^="token-input-"]')); }
  function acharTokenInput(matchers){
    const ms = matchers.map(m => m.toLowerCase());
    return tokensBusca().find(i => i.offsetParent !== null && !/new_profissionais/i.test(i.id)
      && ms.some(m => i.id.toLowerCase().includes(m)));
  }
  // Digita o CEP realmente da ESQUERDA PARA A DIREITA.
  // Não usa `e.value += ch`, porque campos com máscara podem manter placeholders
  // e posicionar o cursor no final (ex.: _____-___), fazendo o primeiro número entrar à direita.
  async function digitarCepDevagar(id, valor){
    const e = elx(id); if (!e || valor == null || valor === '') return;
    const digitos = soDig(String(valor)).slice(0, 8);
    if (!digitos) return;

    e.focus();

    // Limpeza forte + cursor explicitamente no primeiro caractere.
    e.value = '';
    try { e.setSelectionRange(0, 0); } catch (_) {}
    e.dispatchEvent(new Event('input', { bubbles:true }));
    jq(e, j => { try { j.val('').trigger('input').trigger('keyup'); } catch (_) {} });
    await espera(300);

    for (let i = 1; i <= digitos.length; i++) {
      const ch = digitos[i - 1];
      const crus = digitos.slice(0, i);
      // Monta nós mesmos o valor parcial. Assim o primeiro dígito SEMPRE fica à esquerda.
      const parcial = crus.length > 5 ? crus.slice(0, 5) + '-' + crus.slice(5) : crus;

      e.dispatchEvent(new KeyboardEvent('keydown', { bubbles:true, key:ch, code:'Digit'+ch }));
      e.value = parcial;
      try { e.setSelectionRange(e.value.length, e.value.length); } catch (_) {}

      try {
        e.dispatchEvent(new InputEvent('input', { bubbles:true, inputType:'insertText', data:ch }));
      } catch (_) {
        e.dispatchEvent(new Event('input', { bubbles:true }));
      }
      e.dispatchEvent(new KeyboardEvent('keyup', { bubbles:true, key:ch, code:'Digit'+ch }));
      jq(e, j => { try { j.trigger('input').trigger('keyup'); } catch (_) {} });
      await espera(240); // lento de propósito para o autofill acompanhar a digitação
    }

    // Garante o CEP final no formato esperado antes de blur/change.
    const finalCep = digitos.length > 5 ? digitos.slice(0, 5) + '-' + digitos.slice(5) : digitos;
    e.value = finalCep;
    try { e.setSelectionRange(e.value.length, e.value.length); } catch (_) {}
    e.dispatchEvent(new Event('input', { bubbles:true }));
    e.dispatchEvent(new Event('change', { bubbles:true }));
    jq(e, j => { try { j.trigger('input').trigger('change'); } catch (_) {} });
    await espera(450);
  }

  // Espera o autofill do CEP terminar de preencher e estabilizar os campos (até ~8s).
  async function esperarAutofillCepCompleto(){
    const ids = [
      'profissional_residencia_logradouro',
      'profissional_residencia_bairro',
      'profissional_residencia_cidade',
      'profissional_residencia_municipio',
      'profissional_residencia_estado_id'
    ];
    let anterior = '';
    let estavel = 0;

    for (let i=0; i<40; i++){
      await espera(200);
      const atual = ids.map(id => val(id)).join('|');
      const temEndereco = !!(val('profissional_residencia_logradouro') || val('profissional_residencia_bairro'));
      const uf = val('profissional_residencia_estado_id');

      if (atual && atual === anterior && temEndereco && uf) estavel++;
      else estavel = 0;

      anterior = atual;
      if (estavel >= 3) { // ~600 ms sem nenhuma mudança
        await espera(400);
        return true;
      }
    }
    await espera(500);
    return false;
  }
  // Inclui ocupação + unidade na grade SEM permitir que o formulário seja salvo.
  // A versão anterior tinha dois riscos aqui:
  // 1) o fallback também procurava input[type=submit], podendo alcançar o botão Salvar;
  // 2) disparava o clique duas vezes (dispatchEvent + jQuery.trigger).
  // Agora usamos somente o botão de inclusão, um único clique, e bloqueamos submit
  // temporariamente durante esta etapa.
  async function clicarIncluir(){
    let btn = document.getElementById('add_profissionais_unidades_saude_fields');

    if (!btn) {
      const candidatos = Array.from(document.querySelectorAll(
        'a[id*="add_profissionais_unidades"], a[onclick*="unidades_saude"], button[onclick*="unidades_saude"], input[type="button"]'
      )).filter(b => b && b.offsetParent !== null);

      btn = candidatos.find(b => {
        const txt = norm((b.textContent || b.value || '').trim());
        const meta = norm([
          b.id || '', b.name || '', b.getAttribute('href') || '',
          b.getAttribute('onclick') || '', b.className || ''
        ].join(' '));
        return /^(\+\s*)?incluir$/.test(txt) && /unidade|unidades_saude|profissionais_unidades/.test(meta);
      }) || null;
    }

    if (!btn) {
      rel.vazio.push('Incluir (botão específico da unidade não encontrado)');
      console.warn('[Incluir] botão específico da grade de unidade não encontrado. O Salvar NÃO foi acionado.');
      return false;
    }

    // Segurança: nunca aceitar um submit como botão de inclusão.
    const tipo = norm(btn.getAttribute && btn.getAttribute('type'));
    if ((btn.tagName === 'INPUT' || btn.tagName === 'BUTTON') && tipo === 'submit') {
      rel.vazio.push('Incluir (elemento encontrado era submit — bloqueado por segurança)');
      console.error('[Incluir] bloqueado: o elemento encontrado era type=submit.', btn);
      return false;
    }

    const form = btn.closest('form') || document.querySelector('form#new_profissional, form[action*="/profissionais"]');
    let submitTentado = false;
    const bloquearSubmit = ev => {
      submitTentado = true;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      console.warn('[Incluir] tentativa de salvar/submit bloqueada durante a inclusão da unidade.');
    };
    if (form) form.addEventListener('submit', bloquearSubmit, true);

    try {
      // Um único clique nativo. Nada de segundo trigger via jQuery.
      if (typeof btn.click === 'function') btn.click();
      else btn.dispatchEvent(new Event('click', { bubbles:true, cancelable:true }));

      // Dá tempo para o nested_fields inserir a linha na grade.
      await espera(900);

      if (submitTentado) {
        rel.vazio.push('Salvar foi bloqueado durante Incluir — confira a grade');
        alerta('warn', 'O sistema tentou salvar antes de incluir a unidade. O script BLOQUEOU o salvamento. Confira se a ocupação/unidade entrou na grade antes de salvar manualmente.');
      } else {
        rel.ok.push('Incluído na grade');
      }
      return !submitTentado;
    } finally {
      if (form) form.removeEventListener('submit', bloquearSubmit, true);
    }
  }
  // digita num campo de texto caractere a caractere (dispara máscara e autofill do site)
  async function digitarCampo(id, valor){
    const e = elx(id); if (!e || valor == null || valor === '') return;
    e.focus(); e.value = '';
    for (const ch of String(valor)) {
      e.value += ch;
      e.dispatchEvent(new KeyboardEvent('keydown', { bubbles:true, key: ch }));
      e.dispatchEvent(new Event('input', { bubbles:true }));
      e.dispatchEvent(new KeyboardEvent('keyup', { bubbles:true, key: ch }));
      jq(e, j => j.trigger('input'));
      await espera(25);
    }
    e.dispatchEvent(new Event('change', { bubbles:true })); jq(e, j => j.trigger('change'));
  }


  /* ---------- autocomplete específico de UNIDADE ---------- */
  // O Saúde Simples nem sempre encontra uma unidade quando recebe o nome oficial inteiro.
  // Por isso, a unidade usa buscas progressivamente menores e só clica quando há
  // correspondência segura com o nome/CNES esperado.
  const STOP_UNIDADE = new Set([
    'de','da','do','das','dos','e','em','para','prof','professor','dra','dr',
    'guaruja','municipal','municipio','unidade','saude'
  ]);

  function palavrasUnidade(s){
    return norm(s).replace(/[^a-z0-9 ]/g,' ').split(/\s+/)
      .filter(w => w && w.length >= 2 && !STOP_UNIDADE.has(w));
  }

  function scoreUnidade(esperado, candidato, cnes){
    const a = palavrasUnidade(esperado);
    const b = palavrasUnidade(candidato);
    if (!a.length || !b.length) return 0;

    const sa = new Set(a), sb = new Set(b);
    let inter = 0;
    sa.forEach(w => { if (sb.has(w)) inter++; });

    // Cobertura do nome esperado + leve bônus quando o começo (UBS/USAFA/UPA/CAPS...) coincide.
    let score = inter / Math.max(1, Math.min(sa.size, sb.size));
    const pa = a[0], pb = b[0];
    if (pa && pb && pa === pb) score += 0.12;

    // Se a lista do site exibir o CNES junto do nome, isso vira casamento praticamente exato.
    if (cnes && soDig(candidato).includes(String(cnes))) score = Math.max(score, 1.5);
    return score;
  }

  function termosBuscaUnidade(nome, cnes, nomeFicha){
    const base = [];
    const add = s => {
      s = String(s || '').replace(/\s+/g,' ').trim();
      if (s && !base.some(x => norm(x) === norm(s))) base.push(s);
    };

    add(nome);
    add(nomeFicha);

    // Retira apenas o sufixo "GUARUJA", que costuma não existir no autocomplete do sistema.
    add(String(nome || '').replace(/\s+GUARUJA\s*$/i,'').trim());
    add(String(nomeFicha || '').replace(/\s+GUARUJA\s*$/i,'').trim());

    const ws = palavrasUnidade(nome);
    if (ws.length) {
      // Mantém o tipo da unidade + palavras mais distintivas.
      add(ws.slice(0, Math.min(4, ws.length)).join(' '));
      if (ws.length > 2) add(ws.slice(-3).join(' '));
      if (ws.length > 1) add(ws.slice(-2).join(' '));
    }

    // Sigla + parte distintiva costuma ser a busca mais estável.
    const sig = String(nome || '').match(/^(UBS|USAFA|UPA|CAPS|SAMU|CAF|SIAD|CTAPT)\b/i);
    if (sig && ws.length) {
      const distintos = ws.filter(w => !/^(ubs|usafa|upa|caps|samu|caf|siad|ctapt)$/.test(w));
      if (distintos.length) add(sig[1].toUpperCase() + ' ' + distintos.slice(0,3).join(' '));
    }

    // Último recurso: alguns autocompletes também pesquisam pelo CNES.
    if (cnes) add(String(cnes));
    return base.slice(0, 8);
  }

  async function selUnidade(nome, cnes, nomeFicha){
    let input = acharTokenInput(['unidade_saude','unidade']);
    for (let k=0; k<18 && !input; k++){ await espera(200); input = acharTokenInput(['unidade_saude','unidade']); }
    if (!input || !nome) {
      rel.vazio.push('Unidade' + (input ? '' : ' (campo não encontrado)'));
      return '';
    }

    const lista = input.closest('ul.token-input-list, ul[class*="token-input"]');
    if (lista && lista.querySelector('li.token-input-token')) {
      const ja = lista.querySelector('li.token-input-token').textContent.trim();
      rel.ok.push('Unidade (já estava) → ' + ja.slice(0,50));
      return norm(ja);
    }

    const j = (typeof unsafeWindow!=='undefined' && unsafeWindow.jQuery) || window.jQuery;
    const buscas = termosBuscaUnidade(nome, cnes, nomeFicha);
    console.log('[Unidade] esperado:', nome, 'CNES:', cnes, 'buscas:', buscas);

    for (const busca of buscas) {
      input.focus();
      input.value = '';
      input.dispatchEvent(new Event('input', {bubbles:true}));
      if (j) { try { j(input).val('').trigger('keyup'); } catch(e){} }
      await espera(120);

      for (const ch of String(busca)) {
        input.value += ch;
        input.dispatchEvent(new Event('input', { bubbles:true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles:true, key: ch }));
        input.dispatchEvent(new KeyboardEvent('keyup', { bubbles:true, key: ch }));
        await espera(45);
      }
      if (j) { try { j(input).val(busca).trigger('input').trigger('keyup'); } catch(e){} }

      let melhor = null, melhorScore = 0;
      for (let i=0; i<34; i++) {
        await espera(150);
        if (j && i % 5 === 4) { try { j(input).trigger('keyup'); } catch(e){} }

        const dropdowns = Array.from(document.querySelectorAll('.token-input-dropdown'))
          .filter(d => {
            const cs = getComputedStyle(d);
            return cs.display !== 'none' && cs.visibility !== 'hidden' && d.querySelector('li');
          });
        if (!dropdowns.length) continue;

        const lis = dropdowns.flatMap(d => Array.from(d.querySelectorAll('li')))
          .filter(x => x.textContent.trim() && !/buscando|carregando|procurando|nenhum|searching|no results/i.test(x.textContent));
        if (!lis.length) continue;

        // 1) CNES exposto no item.
        if (cnes) {
          const porCnes = lis.find(x =>
            soDig(x.textContent).includes(String(cnes)) ||
            String(x.dataset?.cnes || x.getAttribute('data-cnes') || '') === String(cnes)
          );
          if (porCnes) { melhor = porCnes; melhorScore = 2; break; }
        }

        // 2) nome exato/contido.
        melhor = lis.find(x => norm(x.textContent) === norm(nome))
          || lis.find(x => norm(x.textContent).includes(norm(nome)) || norm(nome).includes(norm(x.textContent)));
        if (melhor) { melhorScore = 1.4; break; }

        // 3) semelhança por palavras importantes.
        for (const li of lis) {
          const sc = Math.max(
            scoreUnidade(nome, li.textContent, cnes),
            nomeFicha ? scoreUnidade(nomeFicha, li.textContent, cnes) : 0
          );
          if (sc > melhorScore) { melhorScore = sc; melhor = li; }
        }

        // >= 0.72 evita escolher outra unidade parecida por acidente.
        if (melhor && melhorScore >= 0.72) break;
      }

      if (melhor && melhorScore >= 0.72) {
        const escolhido = melhor.textContent.trim();
        console.log('[Unidade] busca:', busca, '→', escolhido, 'score:', melhorScore);
        // IMPORTANTE: não passe `view: window` aqui. Em Tampermonkey/Greasemonkey o
        // `window` do sandbox pode não ser aceito como Window pelo construtor nativo
        // de MouseEvent da página, causando: Failed to convert value to 'Window'.
        // Disparamos os eventos no mesmo realm do documento e só usamos jQuery como fallback.
        const W = (melhor.ownerDocument && melhor.ownerDocument.defaultView) || window;
        const ME = (W && W.MouseEvent) ? W.MouseEvent : MouseEvent;
        try {
          ['mousedown','mouseup','click'].forEach(t =>
            melhor.dispatchEvent(new ME(t, { bubbles:true, cancelable:true }))
          );
        } catch (e) {
          console.warn('[Unidade] clique DOM falhou; tentando click()/jQuery:', e);
          try { melhor.click(); } catch (_) {}
        }
        await espera(450);

        let token = lista && lista.querySelector('li.token-input-token');
        if (!token && j) {
          try { j(melhor).trigger('mousedown').trigger('mouseup').trigger('click'); } catch(e) {
            console.warn('[Unidade] fallback jQuery falhou:', e);
          }
          await espera(450);
          token = lista && lista.querySelector('li.token-input-token');
        }
        if (token) {
          const finalTxt = token.textContent.trim();
          rel.ok.push('Unidade → ' + finalTxt.slice(0,50));
          if (nomeFicha && cnes) aliasSet(nomeFicha, nome, cnes);
          return norm(finalTxt);
        }

        // Alguns temas fecham o dropdown antes do token ser redesenhado.
        // Se o clique ocorreu, dá mais uma pequena janela antes de considerar falha.
        await espera(500);
        const token2 = lista && lista.querySelector('li.token-input-token');
        if (token2) {
          const finalTxt = token2.textContent.trim();
          rel.ok.push('Unidade → ' + finalTxt.slice(0,50));
          if (nomeFicha && cnes) aliasSet(nomeFicha, nome, cnes);
          return norm(finalTxt);
        }
      }
    }

    rel.vazio.push('Unidade (não selecionada automaticamente — confira)');
    console.warn('[Unidade] não consegui selecionar:', {nome, cnes, nomeFicha, buscas});
    return '';
  }

  // Token sem o "×" do botão de apagar
  function textoToken(tok) { const p = tok.querySelector('p'); return (p || tok).textContent.replace(/\s*[×✕]\s*$/, '').trim(); }
  async function limparToken(base) {
    const i = elx('token-input-' + base), ul = i && i.closest('ul');
    const x = ul && ul.querySelector('.token-input-delete-token');
    if (x) { x.click(); await espera(150); }
  }

  // Ocupação: o NOME escrito na ficha manda; o código só vale se for da mesma ocupação.
  // Antes, "Médico Clínico" com o código 225112 virava neurologista, porque o nome era ignorado.
  async function selOcupacao(o, avisos) {
    const cod = soDig(o.codigo);
    const buscas = [cod, cod && cod.slice(0, 4) + '-' + cod.slice(4), o.nome, o.nome && termoBusca(o.nome)].filter(Boolean);
    const op = { strict: true, code: cod, nome: o.nome, searches: buscas, silencioso: !!cod };
    let ok = await selToken(['ocupacao'], o.nome || cod, 'Ocupação', op);
    if (ok || !cod) {
      if (ok && op.conflito) avisos.push('CBO ' + cod + ' é ' + op.conflito + '. Usado o nome da ficha: ' + o.nome + '. Confira.');
      return ok;
    }
    // O nome da ficha não existe na lista do sistema: resta o código, sempre com aviso.
    ok = await selToken(['ocupacao'], cod, 'Ocupação', { strict: true, code: cod, searches: [cod] });
    if (ok && op.conflito) avisos.push('Ficha: ' + o.nome + '. Pelo CBO ' + cod + ' entrou ' + op.conflito + '. Confira.');
    return ok;
  }

  async function selToken(matchers, termo, label, opts) {
    opts = opts || {};
    let input = acharTokenInput(matchers);
    for (let k=0; k<15 && !input; k++){ await espera(200); input = acharTokenInput(matchers); }
    if (!input || !termo) { if (!opts.silencioso) rel.vazio.push(label + (input ? '' : ' (campo não encontrado)')); return ''; }

    const tokenAtual = () => {
      const i = acharTokenInput(matchers) || input;
      const ul = i && i.closest('ul.token-input-list, ul[class*="token-input"]');
      return ul && ul.querySelector('li.token-input-token, li[class*="token-input-token"]');
    };
    const existente = tokenAtual();
    if (existente) { rel.ok.push(label + ' (já estava)'); return norm(existente.textContent); }

    const j = (typeof unsafeWindow!=='undefined' && unsafeWindow.jQuery) || window.jQuery;
    const alvo = norm(termo);
    let codigo = soDig(opts.code || '');
    const tentativas = [];
    const add = x => {
      x = String(x || '').trim();
      if (x && !tentativas.some(y => norm(y) === norm(x))) tentativas.push(x);
    };
    if (Array.isArray(opts.searches)) opts.searches.forEach(add);
    add(opts.search); add(opts.search2); add(termo);

    for (const digitar of tentativas) {
      if (opts.code && !codigo && /^[\d-]+$/.test(digitar)) continue;   // código já descartado
      input = acharTokenInput(matchers) || input;
      if (!input) break;
      input.focus();
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles:true }));
      input.dispatchEvent(new KeyboardEvent('keyup', { bubbles:true, key:'Backspace' }));
      if (j) { try { j(input).val('').trigger('input').trigger('keyup'); } catch(e){} }
      await espera(120);

      // Digita como usuário para o tokenInput realmente consultar o servidor.
      for (const ch of String(digitar)) {
        input.value += ch;
        input.dispatchEvent(new Event('input', { bubbles:true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles:true, key:ch }));
        input.dispatchEvent(new KeyboardEvent('keyup', { bubbles:true, key:ch }));
        await espera(55);
      }
      if (j) { try { j(input).val(digitar).trigger('input').trigger('keyup'); } catch(e){} }

      let li = null;
      let liCasouPorCodigo = false;
      let semCasar = 0;
      for (let i=0; i<32 && !li; i++) {
        await espera(160);
        if (j && i % 6 === 5) { try { j(input).trigger('keyup'); } catch(e){} }
        const dropdowns = Array.from(document.querySelectorAll('.token-input-dropdown'))
          .filter(d => { const cs=getComputedStyle(d); return cs.display!=='none' && cs.visibility!=='hidden' && d.querySelector('li'); });
        if (!dropdowns.length) continue;
        const lis = dropdowns.flatMap(dd => Array.from(dd.querySelectorAll('li')))
          .filter(x => x.textContent.trim() && !/buscando|carregando|procurando|nenhum|searching|no results/i.test(x.textContent));
        if (!lis.length) continue;

        // Em modo strict (ocupação), NUNCA escolher por semelhança parcial.
        // Ex.: "Médico Clínico" não pode casar com "Médico oncologista clínico".
        if (codigo) {
          li = lis.find(x => codigoCboExato(x.textContent, codigo));
          if (li && opts.nome && !mesmaOcupacao(opts.nome, li.textContent)) {
            opts.conflito = nomeCboLimpo(li.textContent).toUpperCase();   // código de outra ocupação: segue pelo nome
            codigo = ''; li = null; break;
          }
          liCasouPorCodigo = !!li;
        }
        if (!li) {
          li = lis.find(x => nomeCboExato(x.textContent, termo))
            || (opts.strict ? lis.find(x => nomeCboMesmo(x.textContent, termo)) : null);   // Médica Clínica = Médico Clínico
        }
        if (!li && opts.strict && ++semCasar >= 10) break;   // lista aberta há 1,6 s e sem a ocupação
        if (!li && !opts.strict) {
          let best=null, bs=0;
          for (const x of lis) { const sc=overlapCbo(alvo, x.textContent); if(sc>bs){bs=sc;best=x;} }
          if (best && bs >= 0.6) li=best;
          else li=lis.find(x=>norm(x.textContent).includes(alvo)||alvo.includes(norm(x.textContent)))||lis[0];
        }
      }

      if (li) {
        try {
          li.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));
          li.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true}));
          li.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
        } catch(e) { try { li.click(); } catch(_){} }
        await espera(450);

        let tok = tokenAtual();
        if (!tok && j) {
          // Fallback específico para tokenInput antigo: mousedown jQuery seleciona o item.
          try { j(li).trigger('mousedown'); } catch(e){}
          await espera(350);
          tok = tokenAtual();
        }
        if (tok) {
          // Confere o que REALMENTE ficou no campo, pelo mesmo critério que escolheu o item.
          const txt = textoToken(tok);
          const certo = liCasouPorCodigo ? codigoCboExato(txt, codigo)
            : (opts.strict ? nomeCboMesmo(txt, termo)
                           : (overlapCbo(alvo, txt) >= 0.6 || norm(txt).includes(alvo)));
          if (certo) {
            rel.ok.push(label + ' → ' + txt.slice(0,55));
            return norm(txt);
          }
          // Se selecionou item errado, remove o token e tenta de novo.
          const del = tok.querySelector('.token-input-delete-token, [class*="delete-token"]');
          if (del) { try { del.click(); } catch(_){} await espera(180); }
        }
      }
    }
    if (!opts.silencioso) rel.vazio.push(label + (opts.strict ? ' (sem correspondência — confira manualmente)' : ' (lista não abriu)'));
    console.warn('[Token] falha ao selecionar', {label, termo, codigo, tentativas});
    return '';
  }

  /* ---------- CNES ---------- */
  function buscarCNS(cpf) {
    const base = 'https://cnes.datasus.gov.br';
    const url = CONFIG.cnesUrl.replace('{cpf}', encodeURIComponent(soDig(cpf)));
    return new Promise((res, rej) => GM_xmlhttpRequest({
      method:'GET', url, timeout:20000,
      headers:{ 'Accept':'application/json, text/plain, */*', 'Referer':base+'/', 'Origin':base, 'X-Requested-With':'XMLHttpRequest' },
      onload:r=>{
        if (r.status < 200 || r.status >= 300) { res(null); return; }   // 4xx/5xx -> sem CNS
        let cns = null;
        try {
          const lista = JSON.parse(r.responseText);
          if (Array.isArray(lista) && lista.length) cns = soDig(lista[0].cns || '');
          if (!cns) cns = achaCns(lista);
        } catch (e) { const x=(r.responseText||'').match(/\b(\d{15})\b/); cns = x?x[1]:null; }
        res(cns && cns.length === 15 ? cns : null);
      },
      onerror:rej, ontimeout:rej }));
  }
  function achaCns(o){ let r=null; (function w(o){ if(r||o==null)return;
    if(Array.isArray(o))return o.forEach(w);
    if(typeof o==='object')for(const k of Object.keys(o)){
      if(/cns|cartao|codigo.?nacional/i.test(k)&&/^\d{15}$/.test(String(o[k]).replace(/\D/g,''))){r=String(o[k]).replace(/\D/g,'');return;}
      w(o[k]); } })(o); return r; }

  // GET JSON no CNES (mesmos headers do auditor)
  function gmJson(url){
    const base='https://cnes.datasus.gov.br';
    return new Promise((res,rej)=>GM_xmlhttpRequest({ method:'GET', url, timeout:20000,
      headers:{ 'Accept':'application/json, text/plain, */*', 'Referer':base+'/', 'Origin':base, 'X-Requested-With':'XMLHttpRequest' },
      onload:r=>{ if(r.status<200||r.status>=300){res(null);return;} try{res(JSON.parse(r.responseText));}catch(e){res(null);} },
      onerror:rej, ontimeout:rej }));
  }
  // Perfil + vínculos ativos do profissional pelo CPF.
  async function buscarCnesPerfil(cpf){
    const base='https://cnes.datasus.gov.br';
    const lista = await gmJson(base+'/services/profissionais?cpf='+encodeURIComponent(soDig(cpf)));
    if (!Array.isArray(lista) || !lista.length || !lista[0].id) return null;
    const hash = lista[0].id;
    let det=null; try { det = await gmJson(base+'/services/profissionais/'+encodeURIComponent(hash)); } catch(e){}
    const vins = (det && Array.isArray(det.vinculos)) ? det.vinculos : [];
    const vinculos = vins.map(v => ({
      cnes: String(v.cnes||v.coUnidade||''), unidade: v.noFant||v.noFantasia||v.nome||'',
      cboDesc: v.dsCbo||v.dsAtivProf||v.cbo||'', cboCod: soDig(v.coCbo||v.cbo||'')
    }));
    const cns = soDig((lista[0].cns)||(det&&det.cns)||'');
    return { cns: cns.length===15?cns:'', nome:(det&&det.nome)||lista[0].nome||'', vinculos };
  }
  // dobra gênero/plural pra comparar CBO (farmaceutica = farmaceutico, cirurgião = cirurgiã, etc.)
  function foldCbo(s){
    return norm(s).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim()
      .split(' ').filter(w=>w.length>=3 && !/^\d+$/.test(w))   // ignora código numérico (ex.: 225125)
      .map(w=>w.replace(/s$/,'').replace(/(ao|a|o)$/,''))
      .join(' ');
  }
  function nomeCboLimpo(s){
    return norm(s)
      .replace(/\b\d{4}\s*-?\s*\d{2}\b/g,' ')
      .replace(/\b\d{6}\b/g,' ')
      .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g,'')
      .replace(/\s+/g,' ')
      .trim();
  }
  function nomeCboExato(a,b){ return nomeCboLimpo(a) === nomeCboLimpo(b); }
  // igual a menos de gênero/plural: "Médica Clínica" = "Médico Clínico"
  function nomeCboMesmo(a,b){ const x=foldCbo(nomeCboLimpo(a)), y=foldCbo(nomeCboLimpo(b)); return !!x && x === y; }
  // O nome da ficha e o do código falam da mesma ocupação?
  function mesmaOcupacao(ficha, site){
    const a = foldCbo(nomeCboLimpo(ficha)).split(' ').filter(Boolean), b = foldCbo(nomeCboLimpo(site)).split(' ').filter(Boolean);
    if (!a.length || a.join(' ') === b.join(' ')) return true;
    const papel = w => /^(medic|tecnic|auxiliar|agente|assistente|enfermeir|cirurgi|gerente|diretor|supervisor)$/.test(w);
    const pa = a.filter(papel), pb = b.filter(papel);
    if (pa.length && pb.length && !pa.some(w => pb.includes(w))) return false;      // técnico x auxiliar
    const da = a.filter(w => !papel(w) && w !== 'geral');
    if (!da.length) return pa.some(w => pb.includes(w));                              // só "Médico"
    return da.some(w => b.includes(w));                                               // clínico x neurologista = não
  }
  function codigoCboExato(texto,codigo){
    codigo = soDig(codigo);
    if (!codigo) return true;
    const achados = String(texto||'').match(/\b\d{4}\s*-?\s*\d{2}\b|\b\d{6}\b/g) || [];
    return achados.some(x => soDig(x) === codigo);
  }

  function overlapCbo(a,b){
    const sa=new Set(foldCbo(a).split(' ').filter(Boolean));
    const sb=new Set(foldCbo(b).split(' ').filter(Boolean));
    if(!sa.size||!sb.size) return 0;
    let inter=0; sa.forEach(w=>sb.has(w)&&inter++);
    return inter/Math.min(sa.size,sb.size);
  }
  // radical da palavra mais distintiva (sem terminação de gênero) para a BUSCA
  function termoBusca(s){
    const ws = norm(s).replace(/[^a-z0-9 ]/g,' ').trim().split(' ').filter(w=>w.length>=3);
    if(!ws.length) return norm(s);
    const longa = ws.sort((a,b)=>b.length-a.length)[0];
    return longa.replace(/[aeiou]+$/,'') || longa;
  }
  function cboBate(a,b){ return overlapCbo(a,b) >= 0.6; }
  // Compara a ficha com o CNES e dispara o alerta no painel.
  // REGRA DO NOME: o CNES serve apenas para CONFERÊNCIA. Se o nome divergir,
  // o script mantém o nome que veio da ficha e avisa para NÃO substituir pelo CNES.
  function compararCnes(d, perfil, cod, unidadeNome){
    cod = cod || UnidadeCnes.porNome(d.unidade);
    unidadeNome = unidadeNome || d.unidade;
    const vins = perfil.vinculos || [];
    const listaTxt = vins.length ? vins.map(v=>`${v.unidade||v.cnes}: ${v.cboDesc}`).join('  •  ') : 'sem vínculos ativos no CNES';
    const naUnidade = cod ? vins.filter(v => String(v.cnes) === String(cod)) : [];

    // Compara ignorando apenas acentos, caixa e espaços extras. Qualquer outra
    // diferença é tratada como divergência real e NÃO altera o campo Nome.
    const nomeFicha = String(d.nome || '').trim();
    const nomeCnes = String(perfil.nome || '').trim();
    const nomeDivergente = !!(nomeFicha && nomeCnes && norm(nomeFicha) !== norm(nomeCnes));
    const avisoNome = nomeDivergente
      ? `⚠ NOME DIFERENTE NO CNES!\nFicha: ${nomeFicha}\nCNES: ${nomeCnes}\n\nMANTENHA O NOME EXATAMENTE COMO ESTÁ NA FICHA. Não troque pelo nome do CNES. Confira antes de salvar.`
      : '';

    if (nomeDivergente) {
      rel.vazio.push('Nome divergente no CNES — manter exatamente como está na ficha');
      console.warn('[CNES] Nome divergente. Ficha:', nomeFicha, '| CNES:', nomeCnes);
    }

    let tipo = 'info';
    let msg = '';
    if (naUnidade.length){
      const bate = naUnidade.some(v => cboBate(d.funcaoCBO, v.cboDesc));
      if (bate) {
        tipo = 'ok';
        msg = `OK — já consta no CNES em ${unidadeNome} com a mesma ocupação (${d.funcaoCBO}).`;
      } else {
        tipo = 'erro';
        msg = `⚠ CBO DIFERENTE em ${unidadeNome}!\nFicha: ${d.funcaoCBO}\nCNES: ${naUnidade.map(v=>v.cboDesc).join(' / ')}\nConfira antes de salvar.`;
      }
    } else if (!cod){
      tipo = 'warn';
      msg = `Não consegui casar a unidade "${unidadeNome}" com um código CNES.\nVínculos no CNES: ${listaTxt}`;
    } else {
      tipo = 'info';
      msg = `Sem vínculo em ${unidadeNome} no CNES ainda (cadastro novo).\nNo CNES o profissional está em: ${listaTxt}`;
    }

    // Divergência de nome é sempre prioridade visual e fica no mesmo cartão
    // junto com o resultado de CBO/unidade, para o aviso não ser sobrescrito.
    if (avisoNome) {
      msg = avisoNome + (msg ? '\n\n' + msg : '');
      if (tipo !== 'erro') tipo = 'warn';
    }
    alerta(tipo, msg);
  }

  /* ---------- mapeamentos ---------- */
  // Corrige nomes de ocupação da ficha conforme a regra operacional da OM30/Guarujá.
  // A ficha continua preservada no relatório; somente a ocupação usada no cadastro é normalizada.
  function normalizarOcupacaoFicha(funcao){
    const original = String(funcao || '').trim();
    const n = norm(original);

    if (/^atendente\s+administrativ[oa]$/.test(n) || /^estagiari[oa]$/.test(n)) {
      return {
        original,
        busca: 'Assistente Administrativo',
        nome: 'Assistente Administrativo',
        codigo: '4110-10',
        corrigido: true,
        necessitaConfirmacao: false,
        aviso: 'Ajuste automático de CBO aplicado após a leitura da ficha:\n' +
               '“' + original + '” → ASSISTENTE ADMINISTRATIVO — CBO 4110-10.\n' +
               'Confira os dados antes de salvar.'
      };
    }

    // Separa o código do nome: "225125 - Médico Clínico", "Médico Clínico (CBO 2251-25)", "2251.25"
    const RE_COD = /\b\d{4}\s*[-.]?\s*\d{2}\b/g;
    const codigos = new Set((original.match(RE_COD) || []).map(soDig));
    let codigo = codigos.size === 1 ? [...codigos][0] : '';
    const nome = original.replace(RE_COD, ' ').replace(/\bcbo\b\s*[:nº°.]*/gi, ' ').replace(/\(\s*[ao]?\s*\)/gi, ' ')
      .replace(/\s+/g, ' ').replace(/^[\s\-–—:\/|,;.]+|[\s\-–—:\/|,;.]+$/g, '').trim();
    let aviso = '';

    // Médico clínico: código único e conhecido. Se a ficha trouxer outro, vale o nome escrito.
    if (/^(?:medic[oa] )?clinic[oa](?: geral)?$|^clinica medica$/.test(norm(nome))) {
      if (codigo && codigo !== '225125') aviso = 'CBO ' + codigo + ' não é de Médico Clínico. Usado 225125. Confira.';
      return { original, busca: 'Médico clínico', nome: 'Médico clínico', codigo: '225125', corrigido: false, necessitaConfirmacao: false, aviso };
    }
    return { original, busca: nome || codigo, nome, codigo, corrigido: false, necessitaConfirmacao: false, aviso };
  }

  function mapOrgaoClasse(funcao){ const s=norm(funcao); if(!s) return '';
    const t=[[/odonto|dentista/,'CRO'],[/enfermeir/,'COREN'],[/farmac/,'CRF'],
      [/fisioterap|terap.*ocup/,'CREFITO'],[/psicolog/,'CRP'],[/nutri/,'CRN'],
      [/fonoaud|fono/,'CRFO'],[/biomedic/,'CRBM'],[/biolog/,'CRBIO'],
      [/veterinar/,'CRMV'],[/assist.*social|servico social/,'CRESS'],
      [/educa.*fisic/,'CREF'],[/contab/,'CRC'],[/\badministrador[ao]?\b/,'CRA'],[/quimic/,'CRQ'],
      [/radiolog/,'CRTR'],[/advog/,'OAB'],[/medic|médic/,'CRM']];
    for(const [re,sig] of t) if(re.test(s)) return sig; return ''; }
  function mapEscolaridade(s){ s=norm(s);
    const inc = /incompleto|cursando|em curso|nao concluid/.test(s);
    if(/doutor/.test(s)) return 'Doutorado';
    if(/mestr/.test(s)) return 'Mestrado';
    if(/especializ|residencia|pos.?gradua/.test(s)) return 'Especialização/Residência';
    if(/superior|3.?\s*grau|graduac|graduad|ensino superior|bacharel|licenciat/.test(s)) return inc ? 'Superior incompleto (3° grau incompleto)' : 'Superior completo (3° grau completo)';
    if(/medio|2.?\s*grau/.test(s)) return inc ? 'Médio incompleto (2° grau incompleto)' : 'Médio completo (2° grau completo)';
    if(/fundamental|1.?\s*grau/.test(s)) return inc ? 'Fundamental incompleto (1° grau incompleto)' : 'Fundamental completo (1° grau completo)';
    if(/alfabetizad/.test(s)) return 'Alfabetizado';
    if(/nao.*(ler|escrever|alfabetiz)|analfabet/.test(s)) return 'Não saber ler/escrever';
    return ''; }
  function estado(uf){ const sigla=String(uf||'').toUpperCase().trim(); return UFS_BRASIL[sigla] || uf; }

  /* ---------- helpers ---------- */
  function elx(id){ return document.getElementById(id); }
  function val(id){ const e=elx(id); return e?e.value:''; }
  function soDig(s){ return (s||'').replace(/\D/g,''); }
  function norm(s){ return (s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim(); }
  function jq(e,fn){ try{ const j=(typeof unsafeWindow!=='undefined'&&unsafeWindow.jQuery)||window.jQuery; if(j)fn(j(e)); }catch(x){} }
  function espera(ms){ return new Promise(r=>setTimeout(r,ms)); }
  function setT(id,v,nome){ const e=elx(id); if(!e){ if(nome)rel.vazio.push(nome+' (sem campo)'); return; }
    if(v==null||v===''){ if(nome)rel.vazio.push(nome); return; }
    e.focus(); e.value=v; ['input','keyup','change'].forEach(ev=>e.dispatchEvent(new Event(ev,{bubbles:true})));
    jq(e,j=>j.trigger('input').trigger('change')); if(nome)rel.ok.push(nome); }
  function setDataSemCalendario(id,v,nome){
    const e=elx(id);
    if(!e){ if(nome)rel.vazio.push(nome+' (sem campo)'); return; }
    if(v==null||v===''){ if(nome)rel.vazio.push(nome); return; }

    // Não chama focus(): era isso que abria o calendário e o deixava pendurado na tela.
    e.value=v;
    e.dispatchEvent(new Event('input',{bubbles:true}));
    e.dispatchEvent(new Event('change',{bubbles:true}));
    jq(e,j=>{
      try { j.val(v).trigger('input').trigger('change'); } catch(_){}
      try { if (typeof j.datepicker === 'function') j.datepicker('hide'); } catch(_){}
      try { if (typeof j.datetimepicker === 'function') j.datetimepicker('hide'); } catch(_){}
    });
    try { if (e._flatpickr && typeof e._flatpickr.close === 'function') e._flatpickr.close(); } catch(_){}
    try { e.blur(); } catch(_){}
    // Escape também fecha datepickers antigos sem clicar em outro campo.
    try { e.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Escape',code:'Escape'})); } catch(_){}
    if(nome)rel.ok.push(nome);
  }
  function blur(id){ const e=elx(id); if(!e)return; e.dispatchEvent(new Event('blur',{bubbles:true})); jq(e,j=>j.trigger('blur')); }
  function chk(id){ const e=elx(id); if(!e)return; e.checked=true;
    e.dispatchEvent(new Event('click',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); jq(e,j=>j.trigger('change')); }
  function setSel(id,texto){ const e=elx(id); if(!e||!texto)return; const a=norm(texto);
    const fold=s=>norm(s).split(' ').map(w=>w.replace(/[oa]$/,'')).join(' '); const fa=fold(texto);
    const o=Array.from(e.options).find(o=>norm(o.text)===a)
      || Array.from(e.options).find(o=>fold(o.text)===fa)              // dobra gênero: pardo=parda, brasileiro=brasileira
      || Array.from(e.options).find(o=>a.length>=5 && norm(o.text).includes(a));
    if(o){ e.value=o.value; e.dispatchEvent(new Event('change',{bubbles:true})); jq(e,j=>j.trigger('change')); rel.ok.push('('+texto+')'); }
    else rel.vazio.push('Select '+id.replace('profissional_','').replace('_id','')+' ('+texto+')'); }
  function limparSelectSePossivel(id){
    const e = elx(id);
    if (!e) return false;
    let vazio = Array.from(e.options || []).find(o => !String(o.value || '').trim() || /selecione|escolha|--/.test(norm(o.text)));
    if (!vazio) {
      vazio = document.createElement('option');
      vazio.value = '';
      vazio.textContent = '';
      vazio.setAttribute('data-om30-empty','1');
      e.insertBefore(vazio, e.firstChild || null);
    }
    Array.from(e.options || []).forEach(o => { o.selected = false; });
    vazio.selected = true;
    e.value = '';
    return true;
  }

  // Campo vazio na ficha precisa ficar realmente vazio, mesmo quando o Saúde Simples
  // usa o primeiro estado (Acre) como fallback visual. Se não houver option vazia,
  // criamos uma option vazia local para que nenhum estado seja enviado por engano.
  async function limparSelectConfirmado(id, label){
    for (let tentativa=0; tentativa<5; tentativa++) {
      let e = elx(id);
      if (!e) { await espera(120); continue; }
      limparSelectSePossivel(id);
      e = elx(id);
      if (!e) continue;
      e.dispatchEvent(new Event('input',{bubbles:true}));
      e.dispatchEvent(new Event('change',{bubbles:true}));
      jq(e,j=>{ try { j.val('').trigger('input').trigger('change'); } catch(_){} });
      await espera(220);
      e = elx(id);
      if (!e) continue;
      const valor = String(e.value || '').trim();
      if (!valor) {
        // confirmação adicional sem foco: não deixa o navegador escolher o primeiro item.
        await espera(350);
        const e2 = elx(id);
        if (e2 && !String(e2.value || '').trim()) return true;
      }
    }
    // Último reforço visual/DOM, sem disparar novo change para não provocar fallback.
    limparSelectSePossivel(id);
    console.warn('[Ficha] campo deveria ficar vazio:', label || id);
    return !String((elx(id) && elx(id).value) || '').trim();
  }

  async function setSelConfirmado(id, texto, label){
    if (!texto) { if (label) rel.vazio.push(label + ' (sem valor)'); return false; }

    // O Saúde Simples pode SUBSTITUIR o elemento inteiro. Portanto nunca guardamos
    // uma referência única: em toda tentativa buscamos novamente pelo ID.
    for (let tentativa=0; tentativa<6; tentativa++) {
      let e = elx(id);
      if (!e) { await espera(180); continue; }

      let alvo = Array.from(e.options || []).find(o => norm(o.text) === norm(texto));
      if (!alvo) { await espera(180); continue; }
      const valorAlvo = alvo.value;

      e.value = valorAlvo;
      e.dispatchEvent(new Event('input',{bubbles:true}));
      e.dispatchEvent(new Event('change',{bubbles:true}));
      jq(e,j=>j.val(valorAlvo).trigger('input').trigger('change'));
      await espera(320);

      // Rebusca o elemento; se foi reconstruído, esta é a referência válida.
      e = elx(id);
      if (!e) { await espera(180); continue; }
      let selecionado = e.options && e.selectedIndex >= 0 ? e.options[e.selectedIndex].text : '';
      if (norm(selecionado) !== norm(texto)) { await espera(220); continue; }

      // Confirma que permaneceu correto por mais de meio segundo.
      await espera(650);
      const e2 = elx(id);
      selecionado = e2 && e2.options && e2.selectedIndex >= 0 ? e2.options[e2.selectedIndex].text : '';
      if (e2 && norm(selecionado) === norm(texto)) {
        rel.ok.push((label || id) + ': ' + texto);
        return true;
      }
    }

    const atual = elx(id);
    const atualTxt = atual && atual.options && atual.selectedIndex >= 0 ? atual.options[atual.selectedIndex].text : '—';
    if (norm(atualTxt) !== norm(texto)) limparSelectSePossivel(id);   // vazio é melhor que estado errado
    rel.vazio.push((label || id) + ' (esperado ' + texto + ')');
    console.warn('[UF] não permaneceu selecionada', {id, esperado:texto, atual:atualTxt});
    return false;
  }

  // Rede de segurança: nenhum estado da tela termina em Acre sem a ficha confirmar, venha de onde vier.
  async function tirarAcreSemProva(d, avisos){
    if (d.ufNasc === 'AC' && !acreConfirmado(d)) avisos.push('UF nascimento: AC na ficha. Confira.');
    if (d.ufRg === 'AC' && !acreConfirmado(d)) avisos.push('UF do RG: AC na ficha. Confira.');
    if (acreConfirmado(d)) return;
    for (const e of document.querySelectorAll('select[id^="profissional_"][id$="_estado_id"]')) {
      const o = e.options[e.selectedIndex];
      if (o && norm(o.text) === 'acre') await limparSelectConfirmado(e.id, e.id);
    }
  }

  async function aplicarUfsPessoaisFicha(d){
    if (!acreConfirmado(d)) d = Object.assign({}, d, { ufNasc: d.ufNasc === 'AC' ? '' : d.ufNasc, ufRg: d.ufRg === 'AC' ? '' : d.ufRg });
    if (d.ufNasc) await setSelConfirmado('profissional_nascimento_estado_id', estado(d.ufNasc), 'UF nascimento');
    else await limparSelectConfirmado('profissional_nascimento_estado_id', 'UF nascimento');

    if (d.ufRg) await setSelConfirmado('profissional_identidade_estado_id', estado(d.ufRg), 'UF RG');
    else await limparSelectConfirmado('profissional_identidade_estado_id', 'UF RG');
  }

  async function aplicarUfConselhoFicha(d){
    const uf = String(d.ufConselho || '').trim().toUpperCase();
    // AC/Acre já apareceu como primeiro item/fallback mesmo quando a ficha não informou UF.
    // Por segurança, não aplicamos AC automaticamente: deixamos vazio para conferência.
    if (uf === 'AC') {
      await limparSelectConfirmado('profissional_orgao_classe_estado_id', 'UF conselho');
      if (!rel.vazio.some(x => /UF conselho.*AC\/Acre/i.test(x)))
        rel.vazio.push('UF conselho veio como AC/Acre — não preenchido automaticamente; confira a ficha');
      return;
    }
    if (uf && Object.prototype.hasOwnProperty.call(UFS_BRASIL, uf))
      await setSelConfirmado('profissional_orgao_classe_estado_id', estado(uf), 'UF conselho');
    else
      await limparSelectConfirmado('profissional_orgao_classe_estado_id', 'UF conselho');
  }

  async function setSelPrefixoConfirmado(id, sigla, label){
    if (!sigla) return false;
    const alvoNorm = norm(sigla);

    // O campo também pode ser reconstruído pelo JavaScript do Saúde Simples.
    // Por isso rebuscamos o elemento em toda tentativa e confirmamos depois.
    for (let tentativa=0; tentativa<6; tentativa++) {
      let e = elx(id);
      if (!e) { await espera(160); continue; }

      const o = Array.from(e.options || []).find(o => {
        const tx = norm(o.text);
        return tx === alvoNorm || tx.startsWith(alvoNorm + ' ') || tx.startsWith(alvoNorm + ' -');
      });
      if (!o) { await espera(180); continue; }

      const valor = o.value;
      e.value = valor;
      e.dispatchEvent(new Event('input',{bubbles:true}));
      e.dispatchEvent(new Event('change',{bubbles:true}));
      jq(e,j=>{ try { j.val(valor).trigger('input').trigger('change'); } catch(_){} });
      await espera(320);

      e = elx(id);
      if (!e) continue;
      const txt = e.options && e.selectedIndex >= 0 ? norm(e.options[e.selectedIndex].text) : '';
      if (!(txt === alvoNorm || txt.startsWith(alvoNorm + ' ') || txt.startsWith(alvoNorm + ' -'))) continue;

      await espera(500);
      const e2 = elx(id);
      const txt2 = e2 && e2.options && e2.selectedIndex >= 0 ? norm(e2.options[e2.selectedIndex].text) : '';
      if (txt2 === alvoNorm || txt2.startsWith(alvoNorm + ' ') || txt2.startsWith(alvoNorm + ' -')) {
        rel.ok.push(label || sigla);
        return true;
      }
    }

    rel.vazio.push((label || sigla) + ' (não permaneceu selecionado)');
    return false;
  }

  function setSelPrefixo(id,sigla,label){ const e=elx(id); if(!e||!sigla)return; const a=norm(sigla)+' ';
    const o=Array.from(e.options).find(o=>norm(o.text).startsWith(a))||Array.from(e.options).find(o=>norm(o.text)===norm(sigla));
    if(o){ e.value=o.value; e.dispatchEvent(new Event('change',{bubbles:true})); jq(e,j=>j.trigger('change')); rel.ok.push(label||sigla); }
    else rel.vazio.push((label||sigla)+' (opção não achada)'); }

  /* ---------- painel · identidade OM30 ---------- */
  const OM30_LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEQAAABQCAYAAACgVNM/AAANCElEQVR42u1ca6wV1RX+1pxz7+UqD9H6aqzVWMQ3DSaiglaraSo/1NRGAV9oK9paRIMKCChoQSKxNqlR0FohYn1jEIoWq1irEeujjdJWxUbxUZCHjwvKfZxzvv7g27jcnTn3nHsP3EtlksnMmdmzZ+1vr73ec4Au2EjmdDyN5DKSm7QvI3mab/N/v5FMdLyU2dulvu3XAYzDNPCSjhu1+2uHpYFCMqc9Cee1pHFbz0B438gwPgBLARysfamu+TaJA8PMrKi9FM5JGknbHjkkyI4FjhNOcPdPcFyyIHrGnNyZR/IpkveRPMsD1lka89sYk0BwkzjBAAwG8IyuD3ac0xSecUvtLgAXRH0OI/ljAOcAaCMJM2O3kREk826P139ex2HihBaSBZJ3ay/oGkkOU9sGHcfpemskgMPvm7qVdsrSCJ5ArfUA2tJIiPrzpWqT0zM7kfyPACPJ20kOIXmTnimQbCK5W62WTq20x+Ekx5P8NckrSfaPwXKyoC/JhzXDfn+YZN9IfhzmwPpH9O7nHaBDupxLHBhT3QyGrZnk2CxQdH6za39zzE06P5hkUW1WRH294p4/pksBcTP4cxEUAxJmdXjK8qnT8hnv2o/XtToHipFsIPmOA+VRkmeSvMe9dz3JPl22ZByxPUmudsQuEkBBRhRJviUAzC2ZIGAnO0Am+3sR6BdlgN6m47juwh2DHHGvOTZv1KyGQfSPllgAZJJ7flIMSPTML11/bQ6M3/gl1tWWaoM7/8TMSgBgZpucLZFE7aozXsxKJBMzmwRgiPpNALQAOMXMRod22xQQpzYTZ2K/CWATgBKAwbIXDiU5HcDhur4OwDvO6OogUzIxs+cBbBDtzQCeSbF3ttBZrTxJqlkiZkb5ECXNWr2ZfQRgjvoqAZgBYDmACQDadH22mW0IfXRupXJnZ/EagF6BMwRETCerkSv5CqlI5ETVA+gPoA7Av83sM83OOAAHAjgJQBFATsd6AI8CuEHtOsPSpkmgW350fZqAKUrbHKAJedPMWjWGUi2EZxBoo6QtgjZZRXKaU5EJycsV6CmQ3EDyp1mOV7VCNcw+yflS5yXZObtGFvA00eY13KiaxFecJplYJpjzkGuXJ7lO11eWM+srBSQC4xHnA3m7Ja82D5Whc2Kn1LLjjEMiff8WyVcjwoaLoG/KQCLJ90n2zopVVAJIBhibdJwQDLwUh5Gi8a2I9kPa45SkAoF7ho45AIsBDDCzgQBmSpaUAIyQsCy4NZ1IG3i3v9oJCSGCBwD8SFqlB4CJZnajgAvvG6HzOgAzReMA0ZyLxpJ0Rsvs4wibY2abROwsXUsA7OmEXG8RtheAGQKqWvWXOCAf1EA8GNMFRtEBsqeeMwCzJEQ3AZira9RYOq12V7kOR5DMS1qPdFJ+rdp+CuA+9dsG4GqSM8ysACBXBShhkA9EYEwKYJhZIYCttmv1HAGMlEbKAxjuJnRVVQLUxR8SkvU6PyJah685lzus13OitR+cri90vNEJXSsjQ651MuPBSGZkaaDQz7kRTc+LVk/7ERVpm/YakLyhjPRe6KLgiRPG88qBkgHIeF2bXwkYkSbKiZas7YaKtIwbwAkk5wjZJSSvJtnbtRtD8kPnVH1K8ha55t6LtTKgTHeg1KUAMlHRMP/M5HJgpIQJbhFtgc4PSI6pyg4heU0GqstJftvZGee5e7O8akzzJXR+bzTAaVGsdJLzYJsitr82Xmrt+Vk6n+XoPM+r53aFKsnTAUyTxPZbAcChAOYp8p2LHDNq1v7HP9Hv4IydLUHbKCfwGpLTzKxFAzCnoXoBaJXJf52ZXR+0SXs+kO6HxFUxojNXqVOZAJioxjkAiwAcDeBCSfai3O3jzKzo9DkAtEh7lCMwgDIiBZQZKb5FQWBMqQYMP3jRaREtxWqcu4PUwRcALjCzdQBeJDkAwBiBNVBZtXr9JoBBJBuDXZLmOMnTDM7hCLH9MIEyjuRqZ7yV1P9UM5tKskfwlrk5ZVfKsHZLHTH8ygFSdByym2IXANDXGUeBE97T7zZx0gKSp5pZcyWgyJqEQGkFcAuAd51nfLeZTZEL3xzLiJSlWYja1NfCm13iPMPXSV6oSHhRHmUryX4pWftmHZdoNstKcWffGMn7oyTTlrio2jSSnEDySZK/J3l0pBGDVhmt9z9C8gfuXbc5oXpuhsOY97kfT+ggR5Dfik51XRZphl9EdsIf3b1KQXnAgRLeP0XtHkxJZwzUc0Fdz0yheajuzc4CJMsO+QrdJM8g+XGG6g3EBl3emAHKE50AJajZsST30Pm7JI8nOV2/73LP76Fn1pM8ieQVavNUOUCcrbQfybNJXkLy+47zEs+G31LHd8i4OdVZfmHQl0WgXB6x/hPOUEvayQGHfbHL34wheYDOl6ntUE3Kow6QffXOd3XtCNkxr+j37SmA1Dmr+/No0l+WEmk3L9tA8vEIlNFRm5+IuCBTHq+QUwKBVzrCrtGa/sD5TZ/o/EL3bB/leknyDZIf6Xyq7t8ZAxK5IKWUlbCa5H7lMvd5B8oTkSC9iuSRJI9VAOnu6P5i5xxmgR18mmsdUdfp3jEk/+m471fOWu7pkmBNboBzlBRPSN7q+jxfz/WLcjlL1O5jl/y6t1I/p0GC0693v32hTguVglIuYuZAKZJ8zHnjPZxWfF2DPIjk/lGf85xiuMDFhAN4j7v3nCiQSiTXJhUmiFoAnAZgieyFeGuUHZNTRLwVwCmKuNcFi7XKaFnYAw1FAH0AnAxgPYAfmtkKM3vDzN4h2WBmBRXsnaUkls8f7ersqpfd65bJKjcAO7WbhnCgNMvvuRPA/ikWYggi5QEMEihDBcrpAAqVpgL0TkTphWDNtgHYYGYfOl8oJ9/oUgC36t0NAJ6U8ZgIhC31ayQXAnhbrktP9f1BNQZcvoq2V0TaZ5FLdicVLpnBurbAXdtdfa50QrkuqkD4isHo3vddV7EUvOt1EZ2jq64OIvkNkntEkbbE2Rc5pz1aHIELPSg1ACTv3vWzCIwnBUZ4R3+S77mcUtp2T0XL2iF8sl60RpL5JZIj45iIBlyv88V62ecpoNR3EpAeGWD8SaZ/AONApUTCtl6m/vsayyuBM9qN+WYEhuJtplOjnkMmSXq3Rmz5mEDJdQKQ9/X74giMpwRGLgWMIsnPXJXRzqF0q9pE1b4yykpO96+JBnly9OyEyOxfHqnsxxyHXFclIAWS/0pxMmMw+mmZBDCaSB6bFj2rKJvnWG6s6/SvCin2VWiwpEGvIfmCivdfjga/UHbM2Mji/YP6H1cFIHsrZxxz3dMVgDE4Gld11c/uwVlxrZh7aZYZ3BYtj8BtV0Wg/K5SDtFy7CW294A/LQs1gPGd9sDoaJwkAHKjy7bf4e5fEg0+LrRbKElfF3Y9d3U0oM+dKkwFxAF6iQtLkOSzyh/XOTBWOjA2uFLNzlVtO8SHROy5gORc/Q6Dul4e50CSA0gOzHIWo2XSEoGaBsiilAkokpwf9e3BKNQUjBTBOrdM1fGraaE7kvsoI3+xYhZ5H+Zz5ZgFB3YaIPNInuXaFrXfL692Lsm7nIccOOO4moIRBXPq5Bk2p2Tt9spIPjVFbf9O8qgMUFpSAPmec8uLDrhCSmmmn6SNJI+vORgZAPUjOYLk+X5ZhHxsJCPStk/F2uaWzx0p9SEJyaOicGYl24bOglFpjZkBSMxsBYAVaWVSqkHbG8AUV2f2rArwzgSwi7zVqWZ2tvNr3k6pZysFm8Fl/p8DcJtzIuNqgRyA5Wb2mqL2BWztLQoiJSka6UzHun92MuhoLbeS1rp3unwl85QodtHitEnPav2urcYh3i1vp5Kwr+4nAP7m3PYXVWy7O4CdATS6vIuf7bX6KnO2S2k+B2ComW2UjCqXmCrVpNKwBpyTcxUEYc2vVohxF6nloJWWyUOOs/9FOYwtTuv8hWSvmlQQbmNAQuKo3vktQT2uidh/UUb2vy0q7n9uuwQjxWY50lUiMuNzsFudTJrsAGlxYPTebsFIAeVABVxWCpyXXDojDPp2tZ2YUgq1/YOREV1rDN/BRYUsoXhmisvLFCVf+vzfgBHXfGUYbrOjOMYqJzeuqqbaZ2tsW8W09V8nuJKIkgymixVRHyXVupcrt2jUM1323e1WZUt9pkFXUbQFFKUz6pVW8HZEl36EvE3XaQTKKAC/xZfl4d1i2+aCKwLlIgDzBcrXExAHSkhdvIAa1ohtl4AE5SNgdupOGrI76PrSDkC68bYDkB2A7ABkByA7AOluzl0H/68j6/NVy7pXocHX9YB0hBCSheAFx85duLc9c0ij+qpmEHmSBWzOuYSth9IN4V7FcwKgoM9SOze5nQQipwTVfQBOxJcJqoq7wOYKwJBz2ai9GrrCO5ea2fBAU5dyCDbnW/asQT8enI7Q0D2WDDYHeajZSqrgzvCBsf/ujkhPV5bzhXL4aqCpw9t/AfMKtS8JX68yAAAAAElFTkSuQmCC';

  const ST = document.createElement('style');
  ST.textContent = `
    @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap');

    #ps-fab{position:fixed;bottom:22px;right:22px;z-index:99999;height:52px;display:flex;align-items:center;gap:10px;
      padding:0 17px 0 9px;border:1px solid rgba(255,255,255,.10);border-radius:15px;cursor:pointer;
      background:linear-gradient(135deg,#1C242D 0%,#111820 100%);color:#fff;
      font:700 13px/1 'Outfit','Segoe UI',Arial,sans-serif;letter-spacing:.01em;
      box-shadow:0 14px 36px rgba(0,0,0,.32);transition:transform .15s ease,box-shadow .15s ease}
    #ps-fab:hover{transform:translateY(-2px);box-shadow:0 18px 44px rgba(0,0,0,.40)}
    #ps-fab .fab-logo{width:34px;height:34px;border-radius:10px;background:#E70036;display:grid;place-items:center;flex:0 0 auto}
    #ps-fab .fab-logo img{display:block;width:21px;height:25px;object-fit:contain}
    #ps-fab .fab-txt{display:flex;flex-direction:column;align-items:flex-start;gap:2px}
    #ps-fab .fab-txt small{font-size:8px;line-height:1;text-transform:uppercase;letter-spacing:.16em;color:#fda4b8;font-weight:700}
    #ps-fab .fab-txt b{font-size:12.5px;line-height:1.1;color:#fff;font-weight:700}

    #ps-panel{position:fixed;bottom:22px;right:22px;z-index:99999;width:390px;max-width:calc(100vw - 28px);
      max-height:88vh;display:flex;flex-direction:column;background:#f5f7fa;border-radius:20px;overflow:hidden;
      font:12.5px/1.45 'Outfit','Segoe UI',Arial,sans-serif;color:#1C242D;
      box-shadow:0 24px 70px rgba(0,0,0,.36);border:1px solid rgba(28,36,45,.14);
      opacity:0;transform:translateY(10px) scale(.985);pointer-events:none;
      transition:opacity .16s ease,transform .16s ease}
    #ps-panel.open{opacity:1;transform:none;pointer-events:auto}
    #ps-panel *{box-sizing:border-box}

    #ps-panel .hd{flex:0 0 auto;min-height:82px;padding:14px 50px 13px 16px;position:relative;
      display:flex;align-items:center;background:linear-gradient(135deg,#1C242D 0%,#111820 100%);color:#fff}
    #ps-panel .brand{display:flex;align-items:center;gap:12px;min-width:0}
    #ps-panel .brand-logo{width:38px;height:44px;object-fit:contain;flex:0 0 auto}
    #ps-panel .brand-copy{min-width:0}
    #ps-panel .brand-kicker{display:block;margin-bottom:3px;color:#fb8ba5;font-size:9px;font-weight:800;line-height:1;
      text-transform:uppercase;letter-spacing:.13em}
    #ps-panel .hd b{display:block;font-size:17px;line-height:1.08;font-weight:700;letter-spacing:-.015em;color:#fff}
    #ps-panel .hd small{display:block;margin-top:4px;color:#aeb8c4;font-size:10.5px;font-weight:500;white-space:nowrap}
    #ps-panel .x{position:absolute;right:13px;top:23px;width:33px;height:33px;border:1px solid rgba(255,255,255,.08);
      border-radius:10px;background:rgba(255,255,255,.06);color:#aeb8c4;cursor:pointer;font:500 20px/1 Arial;
      display:flex;align-items:center;justify-content:center;transition:background .15s,color .15s}
    #ps-panel .x:hover{background:rgba(255,255,255,.12);color:#fff}
    #ps-panel .brand-line{height:4px;background:linear-gradient(90deg,#E70036 0%,#E70036 68%,#620020 100%);flex:0 0 auto}

    #ps-panel .bd{flex:1 1 auto;overflow-y:auto;overflow-x:hidden;padding:16px}
    #ps-panel .intro{margin:0 1px 12px}
    #ps-panel .intro b{display:block;color:#1C242D;font-size:13px;font-weight:700;margin-bottom:2px}
    #ps-panel .intro span{display:block;color:#697586;font-size:11px;font-weight:500}

    #ps-file{position:relative;display:flex;width:100%;min-height:112px;align-items:center;gap:13px;padding:17px 15px;
      border:1.5px dashed #b9c1cb;border-radius:14px;background:#fff;cursor:pointer;text-align:left;overflow:hidden;
      box-shadow:0 5px 16px rgba(28,36,45,.045);transition:border-color .16s,background .16s,transform .16s,box-shadow .16s}
    #ps-file::after{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:#E70036;opacity:0;transition:opacity .16s}
    #ps-file:hover{border-color:#E70036;background:#fffafb;box-shadow:0 8px 22px rgba(98,0,32,.09);transform:translateY(-1px)}
    #ps-file:hover::after,#ps-file.drag::after,#ps-file.has-file::after{opacity:1}
    #ps-file.drag{border-color:#E70036;border-style:solid;background:#fff3f6;box-shadow:0 0 0 4px rgba(231,0,54,.08)}
    #ps-file.has-file{border-style:solid;border-color:#d5dae1;background:#fff}
    #ps-file .upload-ico{width:48px;height:48px;border-radius:13px;display:grid;place-items:center;flex:0 0 auto;
      background:#f1f3f6;color:#1C242D;transition:background .16s,color .16s}
    #ps-file:hover .upload-ico,#ps-file.drag .upload-ico{background:#E70036;color:#fff}
    #ps-file.has-file .upload-ico{background:#1C242D;color:#fff}
    #ps-file .upload-ico svg{width:24px;height:24px}
    #ps-file .upload-copy{min-width:0;flex:1}
    #ps-file .upload-copy strong{display:block;color:#1C242D;font-size:13px;font-weight:700;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #ps-file .upload-copy span{display:block;margin-top:4px;color:#778292;font-size:10.5px;font-weight:500;line-height:1.35}
    #ps-file .pdf-tag{flex:0 0 auto;padding:5px 7px;border-radius:7px;background:#f5dce3;color:#620020;
      font-size:8.5px;font-weight:800;letter-spacing:.08em}
    #ps-file.drag .upload-copy strong{color:#620020}

    #ps-file-ok{display:none;align-items:center;gap:7px;margin:8px 2px 0;color:#566171;font-size:10.5px;font-weight:600}
    #ps-file-ok.show{display:flex}
    #ps-file-ok .ok-dot{width:17px;height:17px;border-radius:999px;background:#1C242D;color:#fff;display:grid;place-items:center;font-size:10px;line-height:1}


    #ps-panel .acts{display:grid;grid-template-columns:.82fr 1.18fr;gap:9px;margin-top:14px}
    #ps-panel .acts button{height:43px;border-radius:11px;cursor:pointer;font:700 11.5px/1 'Outfit','Segoe UI',Arial,sans-serif;
      transition:transform .12s,filter .15s,background .15s,border-color .15s;letter-spacing:.005em}
    #ps-panel .acts button:active{transform:translateY(1px)}
    #ps-test{border:1px solid #c7cdd5;background:#fff;color:#1C242D}
    #ps-test:hover{background:#f1f3f6;border-color:#9da6b2}
    #ps-go{border:0;background:linear-gradient(135deg,#E70036 0%,#c9002f 100%);color:#fff;box-shadow:0 8px 20px rgba(231,0,54,.20)}
    #ps-go:hover{filter:brightness(1.05)}

    #ps_status{position:relative;margin-top:12px;font-size:11.5px;color:#29323d;font-weight:600;line-height:1.45;
      background:#fff;border:1px solid #dce1e7;border-radius:11px;padding:10px 11px 10px 34px;display:none;box-shadow:0 3px 10px rgba(28,36,45,.035)}
    #ps_status::before{content:'•';position:absolute;left:13px;top:9px;color:#E70036;font-size:22px;line-height:12px}
    #ps_status.show{display:block}

    #ps_alert{margin-top:10px;font-size:11px;white-space:pre-wrap;border-radius:11px;padding:10px 11px;display:none;border:1px solid;max-height:160px;overflow:auto;font-weight:600}
    #ps_alert.show{display:block}
    #ps_alert.ok{background:#edf8f1;border-color:#b6dfc2;color:#235b34}
    #ps_alert.info{background:#eef4fb;border-color:#bfd2ea;color:#294c73}
    #ps_alert.warn{background:#fff8e7;border-color:#eed99a;color:#75570f}
    #ps_alert.erro{background:#fff0f2;border-color:#efb4bf;color:#8c1830;font-weight:700}

    #ps_ask{display:none;margin-top:10px;padding:12px;border:1px solid #e3cad1;background:#fff8fa;border-radius:12px}
    #ps_ask.show{display:block}
    #ps_ask_lbl{font-size:11.5px;color:#620020;margin-bottom:8px;font-weight:700}
    #ps_ask_sel{width:100%;height:38px;padding:0 9px;border:1px solid #cbd2da;border-radius:9px;font:500 11px 'Outfit','Segoe UI',Arial;background:#fff;color:#1C242D;outline:none}
    #ps_ask_sel:focus{border-color:#E70036;box-shadow:0 0 0 3px rgba(231,0,54,.08)}
    #ps_ask .askbtns{display:flex;gap:8px;margin-top:9px}
    #ps_ask .askbtns button{flex:1;height:36px;border-radius:9px;cursor:pointer;font:700 10.5px/1 'Outfit','Segoe UI',Arial;border:0}
    #ps_ask_ok{background:#E70036;color:#fff}
    #ps_ask_skip{background:#e8ebef;color:#404a57}

    #ps_more{margin-top:12px;border-top:1px solid #e0e4e9;padding-top:8px}
    #ps_more>summary{cursor:pointer;font-size:10.5px;font-weight:600;color:#697586;list-style:none;user-select:none;padding:5px 1px}
    #ps_more>summary::-webkit-details-marker{display:none}
    #ps_more>summary::before{content:'▸ ';color:#E70036}
    #ps_more[open]>summary::before{content:'▾ '}
    #ps_det{font-size:10.5px;color:#566171;margin:7px 1px;line-height:1.55;background:#fff;border:1px solid #e0e4e9;border-radius:10px;padding:9px}
    #ps_det .v{color:#9a5a00}
    #ps_dbg{width:100%;height:108px;resize:vertical;border:1px solid #26303a;border-radius:10px;padding:9px;
      font:10.5px/1.45 Consolas,'Courier New',monospace;background:#1C242D;color:#d8dee6;outline:none}
    #ps_dbg::placeholder{color:#7f8b99}
  `;
  ST.textContent += `
    #ps-panel .ps-ou{display:flex;align-items:center;gap:8px;margin:12px 2px 7px;color:#778292;font-size:10.5px;font-weight:600}
    #ps-panel .ps-ou::before,#ps-panel .ps-ou::after{content:'';flex:1;height:1px;background:#e0e4e9}
    #ps_txt{width:100%;height:92px;resize:vertical;box-sizing:border-box;border:1px solid #cbd2da;border-radius:11px;padding:9px 10px;
      font:500 11px/1.45 'Outfit','Segoe UI',Arial,sans-serif;color:#1C242D;background:#fff;outline:none}
    #ps_txt:focus{border-color:#E70036;box-shadow:0 0 0 3px rgba(231,0,54,.08)}
    #ps_txt::placeholder{color:#a3acb8}
  `;
  document.head.appendChild(ST);

  const fab = document.createElement('button');
  fab.id = 'ps-fab';
  fab.innerHTML = '<span class="fab-logo"><img src="'+OM30_LOGO+'" alt="OM30"></span>'+
    '<span class="fab-txt"><small>OM30</small><b>Preencher ficha</b></span>';
  document.body.appendChild(fab);

  const pnl = document.createElement('div');
  pnl.id = 'ps-panel';
  pnl.innerHTML =
    '<div class="hd">'+
      '<div class="brand"><img class="brand-logo" src="'+OM30_LOGO+'" alt="OM30">'+
        '<div class="brand-copy"><span class="brand-kicker">OM30 · Saúde Simples</span>'+
        '<b>Preencher Profissional</b><small>Ficha, foto ou texto · CNES · v'+VERSAO+'</small></div></div>'+
      '<button class="x" id="ps-close" title="Fechar">×</button>'+
    '</div>'+
    '<div class="brand-line"></div>'+
    '<div class="bd">'+
      '<div class="intro"><b>Ficha de cadastro</b><span>Envie a ficha em PDF ou cole os dados em texto para completar o cadastro automaticamente.</span></div>'+
      '<input type="file" id="ps_pdf" accept="application/pdf,.pdf,image/*,text/plain,.txt" style="display:none"/>'+
      '<label for="ps_pdf" id="ps-file">'+
        '<span class="upload-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="m9 15 3-3 3 3"/></svg></span>'+
        '<span class="upload-copy"><strong id="ps-file-title">Arraste a ficha aqui</strong><span id="ps-file-sub">PDF, foto, escaneado ou .txt</span></span>'+
        '<span class="pdf-tag">PDF · JPG</span>'+
      '</label>'+
      '<div id="ps-file-ok"><span class="ok-dot">✓</span><span id="ps-file-ok-txt">Ficha pronta para leitura</span></div>'+
      '<div class="ps-ou"><span>ou cole os dados</span></div>'+
      '<textarea id="ps_txt" placeholder="NOME COMPLETO: ...&#10;CPF: ...&#10;CRM-SP: ...&#10;DATA DE NASCIMENTO: ...&#10;ENDEREÇO COMPLETO COM CEP: ..."></textarea>'+
      '<div class="acts"><button id="ps_test">Conferir dados</button>'+
      '<button id="ps_go">Ler e preencher</button></div>'+
      '<div id="ps_status"></div>'+
      '<div id="ps_alert"></div>'+
      '<div id="ps_ask">'+
        '<div id="ps_ask_lbl"></div>'+
        '<select id="ps_ask_sel"></select>'+
        '<div class="askbtns"><button id="ps_ask_ok">Confirmar e lembrar</button>'+
        '<button id="ps_ask_skip">Pular</button></div>'+
      '</div>'+
      '<details id="ps_more"><summary>Dados lidos e detalhes técnicos</summary>'+
        '<div id="ps_det"></div>'+
        '<textarea id="ps_dbg" placeholder="Os campos lidos da ficha aparecem aqui"></textarea>'+
      '</details>'+
    '</div>';
  document.body.appendChild(pnl);

  function abrir(v){ pnl.classList.toggle('open', v); fab.style.display = v ? 'none' : 'flex'; }
  fab.addEventListener('click', () => abrir(true));
  elx('ps-close').addEventListener('click', () => abrir(false));
  abrir(false); // começa FECHADO — abre só quando você clicar

  let arquivoPdf = null;
  function tamanhoArquivo(bytes){
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024*1024) return (bytes/1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
    return (bytes/(1024*1024)).toFixed(1) + ' MB';
  }
  function definirArquivo(f){
    if (!f) return;
    const ehTxt = f.type === 'text/plain' || /\.txt$/i.test(f.name);
    if (!ehTxt && !ehImagem(f) && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { status('Use PDF, foto (JPG/PNG) ou .txt.'); return; }
    const mudouArquivo = !arquivoPdf || arquivoPdf.name !== f.name || arquivoPdf.size !== f.size || arquivoPdf.lastModified !== f.lastModified;
    arquivoPdf = f;
    const dz = elx('ps-file');
    const titulo = elx('ps-file-title');
    const sub = elx('ps-file-sub');
    const ok = elx('ps-file-ok');
    const okTxt = elx('ps-file-ok-txt');
    if (dz) dz.classList.add('has-file');
    if (titulo) titulo.textContent = f.name;
    if (sub) sub.textContent = tamanhoArquivo(f.size) + ' · clique para trocar a ficha';
    if (ok) ok.classList.add('show');
    if (okTxt) okTxt.textContent = (ehTxt ? 'Texto' : ehImagem(f) ? 'Imagem' : 'PDF') + ' carregado e pronto para leitura';
    status('');
  }
  elx('ps_pdf').addEventListener('change', e => definirArquivo(e.target.files[0]));

  // arrastar-e-soltar na área do arquivo (e no painel todo)
  const dropZone = elx('ps-file');
  ['dragenter','dragover'].forEach(ev => dropZone.addEventListener(ev, e => {
    e.preventDefault(); e.stopPropagation(); dropZone.classList.add('drag');
    const t=elx('ps-file-title'), s=elx('ps-file-sub');
    if(t) t.textContent='Solte a ficha aqui';
    if(s) s.textContent='O PDF será carregado automaticamente';
  }));
  ['dragleave','dragend'].forEach(ev => dropZone.addEventListener(ev, e => {
    e.preventDefault(); e.stopPropagation(); dropZone.classList.remove('drag');
    if(arquivoPdf) definirArquivo(arquivoPdf);
    else { const t=elx('ps-file-title'),s=elx('ps-file-sub'); if(t)t.textContent='Arraste a ficha aqui'; if(s)s.textContent='ou clique para escolher o PDF'; }
  }));
  dropZone.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation(); dropZone.classList.remove('drag');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    definirArquivo(f);
  });
  // evita que o navegador abra o PDF se soltar fora da zona
  pnl.addEventListener('dragover', e => e.preventDefault());
  pnl.addEventListener('drop', e => { if (e.target !== dropZone && !dropZone.contains(e.target)) { e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; definirArquivo(f); } });

  function status(m){ const s = elx('ps_status'); if (s) { s.textContent = m || ''; s.classList.toggle('show', !!m); } }
  function alerta(tipo, msg){
    const a = elx('ps_alert'); if (!a) return;
    let texto = msg || '';
    let classe = tipo || '';

    // Se a ficha trouxe um CBO inválido, o aviso não pode desaparecer quando
    // a consulta ao CNES escrever outro resultado no mesmo cartão.
    if (avisoCboPersistente) {
      if (texto && texto !== avisoCboPersistente) texto = avisoCboPersistente + '\n\n' + texto;
      else if (!texto) texto = avisoCboPersistente;
      if (classe !== 'erro') classe = 'warn';
    }

    a.className = texto ? ('show ' + classe) : '';
    a.textContent = texto;
  }


  async function ler(){
    const colado = (elx('ps_txt') && elx('ps_txt').value || '').trim();
    const f = arquivoPdf || elx('ps_pdf').files[0];
    let d;
    if (colado || (f && (f.type === 'text/plain' || /\.txt$/i.test(f.name)))) {
      alerta('', ''); status('Lendo texto...');
      d = lerTexto(colado || await f.text());
      if (!d.nome && !d.cpf) throw new Error('Não achei nome nem CPF no texto. Use uma linha por dado, no formato "NOME COMPLETO: ...".');
    } else {
      if(!f){status('Escolha o PDF, arraste a ficha ou cole os dados.');return null;}
      alerta('', ''); status('Lendo ficha...'); const form=await lerFormulario(f); d=montar(form);
    }
    elx('ps_dbg').value=JSON.stringify(d,null,1); console.log('[Preencher] dados:',d); return d; }
  elx('ps_test').addEventListener('click', async()=>{ try{ const d=await ler();
      if(d){ const m=elx('ps_more'); if(m) m.open=true; status('Leitura OK — veja os dados abaixo.'); } }
    catch(e){ status('ERRO: '+e.message); console.error(e); } });
  elx('ps_go').addEventListener('click', async()=>{ try{ const d=await ler(); if(d) await preencher(d); }
    catch(e){ status('ERRO: '+e.message); console.error(e); } });

  /* CNS: consulta primeiro o CNES pelo CPF. Se não houver retorno, o fluxo manual
     de Munícipes do Saúde Simples continua disponível em CONFIG.municipesUrl.
     A automação direta do CADSUS/Cadweb só deve ser adicionada após capturar a
     requisição real usada pelo Saúde Simples, sem adivinhar endpoint/credenciais. */
})();