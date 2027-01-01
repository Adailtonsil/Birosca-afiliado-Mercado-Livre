/* Service worker do chat de pedidos — notificacao push quando a oferta
   pedida ficar pronta. Clique abre a pagina com a caixa do chat aberta. */
self.addEventListener("push", function (event) {
  var dados = {};
  try { dados = event.data ? event.data.json() : {}; } catch (e) {}
  var titulo = dados.titulo || "Achei a oferta que você pediu!";
  var opcoes = {
    body: dados.corpo || "Toque para ver o preço e o link no Mercado Livre.",
    icon: "/favicon-32.png",
    badge: "/favicon-32.png",
    tag: "birosca-pedido",
    data: { url: dados.url || "/?chat=1" }
  };
  event.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || "/?chat=1";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (lista) {
      for (var i = 0; i < lista.length; i++) {
        if (lista[i].url.indexOf(self.location.origin) === 0 && "focus" in lista[i]) {
          lista[i].navigate(url);
          return lista[i].focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});
