/* Chat de pedidos — "Fala o produto e eu procuro o menor preco".
   Widget autocontido (CSS proprio), injetado em todas as paginas.
   Nao mexe no menu mobile aprovado (fica no topo; o chat e no canto inferior). */
(function () {
  "use strict";
  var CHAVE = "birosca-pedido-chat";
  // Chave publica VAPID (a privada fica fora do repo, com a Muse).
  var VAPID_PUBLICA = "BDFdwB56Aog7daY0ONbXODrOVjZ5XKGSPc7TM1NuabKm36ZxMq505qxWMFBJEIMpVv5_f7q9ZsYArvSnAnknqnQ";
  var css = [
    ":root{color-scheme:only light}",
    "#bp-botao{position:fixed;right:16px;bottom:16px;z-index:9998;background:#ffe600;color:#1a1a1a;border:2px solid #1a1a1a;border-radius:999px;padding:14px 20px;font:700 17px/1.2 Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer;transform-origin:bottom right;animation:bp-entra .9s cubic-bezier(.28,1.6,.4,1) .4s both,bp-pulsa 1.6s ease-out 1.6s infinite,bp-balanca 5s ease-in-out 2s infinite}",
    "#bp-botao.bp-visto{animation:none}",
    "@keyframes bp-entra{0%{transform:translateY(90px) scale(.6);opacity:0}60%{transform:translateY(-12px) scale(1.06);opacity:1}80%{transform:translateY(4px) scale(.98)}100%{transform:translateY(0) scale(1);opacity:1}}",
    "@keyframes bp-pulsa{0%{box-shadow:0 4px 14px rgba(0,0,0,.25),0 0 0 0 rgba(255,214,0,.75)}70%{box-shadow:0 4px 14px rgba(0,0,0,.25),0 0 0 18px rgba(255,214,0,0)}100%{box-shadow:0 4px 14px rgba(0,0,0,.25),0 0 0 0 rgba(255,214,0,0)}}",
    "@keyframes bp-balanca{0%,86%,100%{rotate:0deg}89%{rotate:-2.5deg}92%{rotate:2.5deg}95%{rotate:-1.5deg}98%{rotate:1deg}}",
    "@media(prefers-reduced-motion:reduce){#bp-botao{animation:none}}",
    "#bp-fundo{position:fixed;inset:0;z-index:9997;background:rgba(0,0,0,.55);opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}",
    "#bp-fundo.aberta{opacity:1;visibility:visible;transition:opacity .35s ease}",
    "#bp-caixa{position:fixed;left:50%;top:50%;z-index:9999;width:min(400px,calc(100vw - 24px));max-height:min(600px,calc(100dvh - 140px));display:flex;flex-direction:column;background:#fff;color:#1a1a1a;border:1px solid #ddd;border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.35);font:400 15px/1.45 Arial,sans-serif;overflow:hidden;opacity:0;visibility:hidden;pointer-events:none;transform:translate(calc(50vw - 16px - 100%),calc(50dvh - 76px - 100%)) scale(.92);transition:transform .42s cubic-bezier(.22,1,.36,1),opacity .3s ease,visibility 0s linear .42s}",
    "#bp-caixa.aberta{opacity:1;visibility:visible;pointer-events:auto;transform:translate(-50%,-50%) scale(1);transition:transform .42s cubic-bezier(.22,1,.36,1),opacity .3s ease}",
    "@media(prefers-reduced-motion:reduce){#bp-caixa,#bp-fundo{transition:none}}",
    "#bp-topo{background:#ffe600;padding:12px 14px;font-weight:700;display:flex;justify-content:space-between;align-items:center}",
    "#bp-fechar{background:none;border:0;font-size:20px;cursor:pointer;line-height:1}",
    "#bp-mensagens{flex:1 1 auto;min-height:0;padding:12px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px}",
    ".bp-msg{padding:9px 12px;border-radius:14px;max-width:88%}",
    ".bp-delas{background:#f1f1f1;align-self:flex-start;border-bottom-left-radius:4px}",
    ".bp-minha{background:#d9f2c2;align-self:flex-end;border-bottom-right-radius:4px}",
    ".bp-msg a.bp-comprar{display:inline-block;margin-top:8px;background:#3483fa;color:#fff;font-weight:700;text-decoration:none;padding:10px 16px;border-radius:8px}",
    "#bp-form{border-top:1px solid #eee;padding:10px;display:flex;flex-direction:column;gap:8px}",
    "#bp-form input{padding:11px;border:1px solid #ccc;border-radius:10px;font-size:16px;width:100%;box-sizing:border-box}",
    "#bp-enviar{background:#1a1a1a;color:#ffe600;border:0;border-radius:10px;padding:13px;font-weight:700;font-size:16px;cursor:pointer}",
    "#bp-push{display:none;background:#fff;color:#1a1a1a;border:2px solid #1a1a1a;border-radius:10px;padding:12px;font-weight:700;font-size:16px;cursor:pointer}",
    "#bp-push.visivel{display:block;animation:bp-pisca 1s ease-in-out infinite}",
    "@keyframes bp-pisca{0%,100%{background:#fff;transform:scale(1)}50%{background:#ffe600;transform:scale(1.03)}}",
    "#bp-push.ativo{background:#d9f2c2;border-color:#1f8f4e;animation:none}",
    "#bp-enviar:disabled{opacity:.5}",
    ".bp-aviso{font-size:12px;color:#555;margin:0}",
    "@media(max-width:560px){#bp-caixa{left:8px;right:8px;top:auto;bottom:70px;width:auto;max-height:calc(100dvh - 86px);transform:translateY(28px) scale(.98)}#bp-caixa.aberta{transform:translateY(0) scale(1)}#bp-botao{right:8px;left:8px;bottom:10px;text-align:center}}"
  ].join("\n");
  var estilo = document.createElement("style");
  estilo.textContent = css;
  document.head.appendChild(estilo);

  // Pagina clara sempre: impede o navegador de forcar modo escuro e
  // inverter as cores (acontecia no Samsung Internet em tema escuro).
  if (!document.querySelector('meta[name="color-scheme"]')) {
    var esquema = document.createElement("meta");
    esquema.name = "color-scheme";
    esquema.content = "only light";
    document.head.appendChild(esquema);
  }

  // Favicon sacolinha de compras (favicon.svg na raiz do site).
  var icone = document.querySelector('link[rel="icon"]');
  if (!icone) {
    icone = document.createElement("link");
    icone.rel = "icon";
    document.head.appendChild(icone);
  }
  icone.type = "image/svg+xml";
  icone.href = "/favicon.svg";

  var botao = document.createElement("button");
  botao.id = "bp-botao";
  botao.type = "button";
  botao.textContent = "💬 Fala o produto e eu procuro o menor preço";
  var caixa = document.createElement("div");
  caixa.id = "bp-caixa";
  caixa.setAttribute("aria-hidden", "true");
  caixa.innerHTML =
    '<div id="bp-topo"><span>Procurar produto pra você</span>' +
    '<button id="bp-fechar" type="button" aria-label="Fechar">×</button></div>' +
    '<div id="bp-mensagens"></div>' +
    '<form id="bp-form">' +
    '<input id="bp-produto" maxlength="120" autocomplete="off" ' +
    'placeholder="Qual produto você quer? Ex.: joelheira articulada">' +
    '<input id="bp-contato" maxlength="80" autocomplete="off" ' +
    'placeholder="Seu e-mail (opcional, pra avisar da resposta)">' +
    '<button id="bp-push" type="button">🔔 Quero ser avisado na tela quando ficar pronto</button>' +
    '<button id="bp-enviar" type="submit">Pedir pra procurar</button>' +
    '<p class="bp-aviso">#publi · Página de afiliado: posso ganhar comissão ' +
    "nas compras pelos links, sem custo extra pra você. O contato é opcional e " +
    "usado só pra avisar quando a resposta chegar.</p></form>";
  var fundo = document.createElement("div");
  fundo.id = "bp-fundo";
  document.body.appendChild(fundo);
  document.body.appendChild(botao);
  document.body.appendChild(caixa);

  var mensagens = caixa.querySelector("#bp-mensagens");
  var form = caixa.querySelector("#bp-form");
  var campoProduto = caixa.querySelector("#bp-produto");
  var campoContato = caixa.querySelector("#bp-contato");
  var botaoEnviar = caixa.querySelector("#bp-enviar");
  var botaoPush = caixa.querySelector("#bp-push");
  var assinaturaPush = null;
  var pedidoAtualId = null;
  var timer = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function msg(html, minha) {
    var d = document.createElement("div");
    d.className = "bp-msg " + (minha ? "bp-minha" : "bp-delas");
    d.innerHTML = html;
    mensagens.appendChild(d);
    mensagens.scrollTop = mensagens.scrollHeight;
    return d;
  }
  function saudacao() {
    msg("Oi! Fala o produto que você quer que eu procuro em todo o Mercado " +
      "Livre o menor preço, de preferência com frete grátis, e te mando o link aqui. " +
      "Atendimento das 8h às 22h.");
  }
  function mensagemAutomatica(temEmail) {
    var hora = new Date().getHours();
    var fora = hora < 8 || hora >= 22;
    msg("Recebido! A busca pode demorar alguns minutos, porque vamos procurar " +
      "em todo o Mercado Livre o menor preço com frete grátis pra você." +
      (fora
        ? " Agora estamos fora do horário de atendimento (8h às 22h), então a " +
          "resposta chega na próxima rodada — ela fica guardada aqui nesta caixa."
        : " Pode deixar esta caixa aberta ou voltar depois: a resposta fica " +
          "guardada aqui por 7 dias.") +
      (temEmail
        ? " Quando a oferta estiver pronta, também te aviso por e-mail: se não " +
          "aparecer na caixa de entrada principal, confere as abas Promoções e Spam."
        : ""));
  }
  function mostrarResposta(r) {
    var html = "";
    if (r.texto) html += esc(r.texto) + "<br>";
    if (r.produto) html += "<strong>" + esc(r.produto) + "</strong><br>";
    if (r.preco != null) {
      html += "Preço: <strong>R$ " + Number(r.preco).toFixed(2).replace(".", ",") + "</strong>";
      if (r.precoAntes && r.descontoPct)
        html += " (antes R$ " + Number(r.precoAntes).toFixed(2).replace(".", ",") +
          ", " + r.descontoPct + "% mais barato)";
      html += "<br>";
    }
    if (r.frete) html += esc(r.frete) + "<br>";
    if (r.link)
      html += '<a class="bp-comprar" target="_blank" rel="nofollow sponsored noopener" href="' +
        esc(r.link) + '">Ver no Mercado Livre</a>';
    if (r.conferidoEm) {
      var d = new Date(r.conferidoEm);
      html += '<br><span class="bp-aviso">Preço conferido às ' +
        d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) +
        ", pode mudar.</span>";
    }
    msg(html || "Achei uma oferta pra você.");
  }
  function consultar(id) {
    fetch("/.netlify/functions/pedido?id=" + encodeURIComponent(id))
      .then(function (r) { return r.json(); })
      .then(function (p) {
        if (p && p.status === "respondido" && p.resposta) {
          if (timer) { clearInterval(timer); timer = null; }
          if (!caixa.dataset.respondido) {
            caixa.dataset.respondido = "1";
            mostrarResposta(p.resposta);
          }
        }
      })
      .catch(function () {});
  }
  function acompanhar(id) {
    consultar(id);
    if (timer) clearInterval(timer);
    timer = setInterval(function () { consultar(id); }, 20000);
  }
  function restaurar() {
    try {
      var salvo = JSON.parse(localStorage.getItem(CHAVE) || "null");
      if (salvo && salvo.id && Date.now() - salvo.quando < 7 * 24 * 3600 * 1000) {
        pedidoAtualId = salvo.id;
        msg(esc(salvo.produto), true);
        mensagemAutomatica(salvo.temEmail);
        mostrarBotaoPush();
        acompanhar(salvo.id);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function chaveVapid() {
    var pad = "=".repeat((4 - (VAPID_PUBLICA.length % 4)) % 4);
    var base64 = (VAPID_PUBLICA + pad).replace(/-/g, "+").replace(/_/g, "/");
    var bruto = atob(base64);
    var saida = new Uint8Array(bruto.length);
    for (var i = 0; i < bruto.length; i++) saida[i] = bruto.charCodeAt(i);
    return saida;
  }
  // Pede permissao de notificacao so no momento do pedido (nunca popup frio
  // ao abrir a pagina), explicando que e para avisar quando a oferta estiver
  // pronta. Se negar ou nao suportar, o pedido segue sem push.
  function prepararPush() {
    if (assinaturaPush) return Promise.resolve(assinaturaPush);
    if (!("serviceWorker" in navigator) || !("PushManager" in window) ||
        !("Notification" in window)) return Promise.resolve(null);
    if (Notification.permission === "denied") return Promise.resolve(null);
    // Pedir a permissao ja, ainda dentro do clique: depois de operacao
    // assincrona o navegador pode suprimir o pedido sem mostrar nada.
    var pedir = Notification.permission === "granted"
      ? Promise.resolve("granted")
      : Notification.requestPermission();
    var limite = new Promise(function (res) {
      setTimeout(function () { res(null); }, 9000);
    });
    var fluxo = pedir.then(function (permissao) {
        if (permissao !== "granted") return null;
        return navigator.serviceWorker.register("/chat-sw.js");
      })
      .then(function (reg) {
        if (!reg) return null;
        return reg.pushManager.getSubscription().then(function (existente) {
          return existente || reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: chaveVapid()
          });
        });
      })
      .then(function (assinatura) {
        assinaturaPush = assinatura ? assinatura.toJSON() : null;
        return assinaturaPush;
      })
      .catch(function () { return null; });
    return Promise.race([fluxo, limite]);
  }

  // Anexa a assinatura push ao pedido atual, se houver. Chamado sempre que
  // a assinatura fica pronta OU um pedido nasce: sem isso, quem envia o
  // pedido antes de o push terminar de preparar ve "aviso ativado" na tela
  // mas a assinatura nunca chega ao pedido (falha de 01/01/2027).
  function anexarPush(assinatura) {
    if (!assinatura || !pedidoAtualId) return Promise.resolve(assinatura);
    return fetch("/.netlify/functions/pedido", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acao: "push", id: pedidoAtualId, push: assinatura })
    }).then(function () { return assinatura; })
      .catch(function () { return assinatura; });
  }

  var iniciou = false;
  function abrirCaixa() {
    if (timerFechar) { clearTimeout(timerFechar); timerFechar = null; }
    botao.classList.add("bp-visto"); // ja percebeu: para a animacao chamativa
    caixa.classList.add("aberta");
    caixa.setAttribute("aria-hidden", "false");
    fundo.classList.add("aberta"); // preto semitransparente atras, destaca o chat
    // Pausa a pagina atras: mexer no chat nao rola o conteudo embaixo.
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    if (!iniciou) {
      iniciou = true;
      if (!restaurar()) saudacao();
      if ("Notification" in window && Notification.permission === "granted") {
        prepararPush().then(anexarPush).then(function (assinatura) {
          if (assinatura) {
            botaoPush.classList.add("ativo");
            botaoPush.textContent = "🔔 Aviso na tela ativado ✓";
          }
        });
      }
    }
  }
  var timerFechar = null;
  function fecharCaixa() {
    caixa.classList.remove("aberta"); // desliza de volta pro cantinho
    caixa.setAttribute("aria-hidden", "true");
    if (caixa.contains(document.activeElement)) document.activeElement.blur();
    fundo.classList.remove("aberta");
    if (timerFechar) clearTimeout(timerFechar);
    timerFechar = setTimeout(function () {
      if (!caixa.classList.contains("aberta")) {
        document.documentElement.style.overflow = "";
        document.body.style.overflow = "";
      }
    }, 430);
  }
  botao.addEventListener("click", function () {
    if (caixa.classList.contains("aberta")) fecharCaixa();
    else abrirCaixa();
  });
  fundo.addEventListener("click", fecharCaixa);
  // Clique na notificacao push abre a pagina com ?chat=1: caixa ja aberta.
  if (/[?&]chat=1/.test(location.search)) abrirCaixa();
  caixa.querySelector("#bp-fechar").addEventListener("click", fecharCaixa);

  function mostrarBotaoPush() {
    if (assinaturaPush) return;
    if (!("Notification" in window) || !("PushManager" in window)) return;
    if (Notification.permission === "denied") return;
    botaoPush.classList.add("visivel"); // aparece piscando apos o pedido
  }

  botaoPush.addEventListener("click", function () {
    botaoPush.disabled = true;
    botaoPush.textContent = "🔔 Ativando o aviso na tela...";
    prepararPush().then(anexarPush).then(function (assinatura) {
      botaoPush.disabled = false;
      if (assinatura) {
        botaoPush.classList.add("ativo");
        botaoPush.textContent = "🔔 Aviso na tela ativado ✓";
      } else if ("Notification" in window && Notification.permission === "denied") {
        botaoPush.textContent = "🔔 Notificação bloqueada no navegador";
        msg("A notificação está bloqueada para esta página no seu navegador. " +
          "Sem problema: a resposta fica aqui na caixa e, se você deixar o " +
          "e-mail, aviso por lá também.");
      } else {
        botaoPush.textContent = "🔔 Quero ser avisado na tela quando ficar pronto";
        msg("Não consegui ativar o aviso na tela agora. A resposta fica aqui " +
          "na caixa e, se você deixar o e-mail, aviso por lá também.");
      }
    });
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var produto = campoProduto.value.trim();
    if (produto.length < 3) { campoProduto.focus(); return; }
    botaoEnviar.disabled = true;
    fetch("/.netlify/functions/pedido", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          produto: produto, contato: campoContato.value.trim(), push: assinaturaPush
        })
      })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        botaoEnviar.disabled = false;
        if (!res.ok) {
          msg(esc(res.j.erro || "Não consegui registrar agora, tenta de novo daqui a pouco."));
          return;
        }
        msg(esc(produto), true);
        pedidoAtualId = res.j.id;
        if (assinaturaPush) anexarPush(assinaturaPush);
        var temEmail = campoContato.value.trim().length > 0;
        mensagemAutomatica(temEmail);
        mostrarBotaoPush();
        try {
          localStorage.setItem(CHAVE, JSON.stringify(
            { id: res.j.id, produto: produto, quando: Date.now(), temEmail: temEmail }));
        } catch (e) {}
        campoProduto.value = "";
        delete caixa.dataset.respondido;
        acompanhar(res.j.id);
      })
      .catch(function () {
        botaoEnviar.disabled = false;
        msg("Não consegui registrar agora, confere a internet e tenta de novo.");
      });
  });
})();
