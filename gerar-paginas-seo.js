/**
 * gerar-paginas-seo.js
 *
 * Lê o produtos.json e gera:
 * 1. Uma página HTML própria para cada produto, em produto/<slug>/,
 *    com title, meta description e Open Graph específicos.
 * 2. A página inicial (catálogo), organizada assim:
 *    - "Mais vendidos e maiores descontos de hoje": os produtos com
 *      maior desconto real, no topo;
 *    - Depois, uma seção por categoria, na ordem de CATEGORIAS,
 *      com os produtos ordenados pelo maior desconto.
 * 3. Um sitemap.xml com a home e as páginas de produto disponíveis.
 *
 * Regras de exibição:
 * - Produto marcado "indisponivel": true NÃO aparece no catálogo.
 * - Produto sem desconto real (sem precoDe maior que precoPor) aparece
 *   só com o preço atual, sem selo de desconto e sem o texto
 *   "Desconto expirou".
 * - O campo opcional "categoria" define a seção do produto; sem ele,
 *   o produto cai em "Outras ofertas".
 * - O campo opcional "selo" (ex.: "MAIS VENDIDO · +10 mil vendidos")
 *   aparece no card e na página do produto.
 *
 * Este script só LÊ o produtos.json e GERA arquivos HTML estáticos.
 * Quem confere e corrige preços é o verificar-produtos.js.
 */

const fs = require("fs");
const path = require("path");

const ARQUIVO_PRODUTOS = path.join(__dirname, "produtos.json");
const ARQUIVO_ARQUIVADOS = path.join(__dirname, "produtos-arquivados.json");
const ARQUIVO_SEO = path.join(__dirname, "seo-conteudo.json");
const PASTA_SAIDA = path.join(__dirname, "produto");
const PASTA_GUIAS = path.join(__dirname, "guia");

// Conteúdo próprio de SEO (descrições por produto e páginas-guia),
// mantido fora do produtos.json para a regeneração diária de preços
// nunca apagar. Produto novo sem entrada aqui usa o texto do anúncio
// como reserva, sem quebrar a geração.
function carregarSeo() {
  try {
    return JSON.parse(fs.readFileSync(ARQUIVO_SEO, "utf-8"));
  } catch (e) {
    return { produtos: {}, guias: [] };
  }
}
const SEO = carregarSeo();
function seoDoProduto(produto) {
  return (SEO.produtos && SEO.produtos[String(produto.id)]) || {};
}
function guiaDaCategoria(categoria) {
  return (SEO.guias || []).find((g) => g.categoria === categoria) || null;
}
// Guia pode reunir produtos por categoria ou por lista de ids
// (ex.: guia "Mais vendidos", com produtos de categorias diferentes).
function produtosDoGuia(guia, disponiveis) {
  if (guia.produtoIds && guia.produtoIds.length) {
    return ordenarPorDesconto(
      disponiveis.filter((p) => guia.produtoIds.includes(p.id))
    );
  }
  return ordenarPorDesconto(
    disponiveis.filter((p) => categoriaDoProduto(p) === guia.categoria)
  );
}
function guiaComProduto(produto) {
  return (
    (SEO.guias || []).find(
      (g) => g.produtoIds && g.produtoIds.includes(produto.id)
    ) || null
  );
}
const URL_BASE = "https://biroscaafiliado.netlify.app";

// Ordem fixa das seções do catálogo.
const CATEGORIAS = [
  "Saúde e bem-estar",
  "Casa e cozinha prática",
  "Conforto e cama",
  "Churrasco, pesca e ferramentas",
  "Carro e celular sem complicação",
  "Beleza e cuidado para mulher 45+",
];
const CATEGORIA_PADRAO = "Outras ofertas";
const MAX_DESTAQUES = 8;

const TEXTO_AVISO_HEADER =
  "#publi · Página de afiliado: posso ganhar comissão nas compras feitas pelos links, sem custo extra para você. Clique em “Comprar” para ir ao Mercado Livre.";

const ESTILO_AVISO_HEADER = [
  "background: #FFF9C4",
  "color: #333",
  "margin: 4px 0 4px 0",
  "padding: 6px 14px",
  "border-radius: 6px",
  "border: 1px solid #F5E26B",
  "font-size: 0.85rem",
  "font-weight: 600",
  "line-height: 1.3",
  "text-align: center",
].join("; ");

// Estilos das seções por categoria (só no catálogo; o restante do
// visual continua no estilo.css compartilhado).

const SCRIPT_MENU_MOBILE = `<script>
(function () {
  var botao = document.querySelector(".menu-toggle");
  var menu = document.querySelector(".hero-nav");
  var fechar = document.querySelector(".menu-close");
  if (!botao || !menu) return;
  function definirMenu(aberto) {
    menu.classList.toggle("is-open", aberto);
    document.body.classList.toggle("menu-open", aberto);
    botao.setAttribute("aria-expanded", aberto ? "true" : "false");
    botao.setAttribute("aria-label", aberto ? "Fechar menu de categorias" : "Abrir menu de categorias");
  }
  botao.addEventListener("click", function () {
    definirMenu(!menu.classList.contains("is-open"));
  });
  if (fechar) fechar.addEventListener("click", function () { definirMenu(false); });
  menu.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () { definirMenu(false); });
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape") definirMenu(false);
  });
})();
</script>`;

const ESTILO_CATALOGO = `
    .hero-nav { flex-wrap: wrap; }
    .catalog-section { margin-bottom: 34px; }
    .section-title {
      font-size: clamp(1.15rem, 2.4vw, 1.55rem);
      font-weight: 800;
      margin: 6px 0 4px;
      scroll-margin-top: 16px;
    }
    .section-subtitle { color: var(--muted); font-size: 0.92rem; margin-bottom: 14px; }
    .card-selo {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      background: #fff200;
      color: #1f1200;
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.03em;
      margin-bottom: 7px;
    }
    .card-categoria {
      color: var(--muted);
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 5px;
    }
`;

function ehValorInvalido(valor) {
  if (!valor) return true;
  const valorNormalizado = String(valor).toLowerCase();
  return (
    valorNormalizado.includes("não informado") ||
    valorNormalizado.includes("nao informado")
  );
}

function gerarSlug(texto) {
  return String(texto)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function gerarDescricaoCurta(produto) {
  const textoSemHtml = (produto.detalhesHtml || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const baseDescricao = textoSemHtml || produto.nome;
  const precoTexto = produto.precoPor ? ` Por ${produto.precoPor}.` : "";
  const freteTexto = produto.frete ? ` ${produto.frete}.` : "";
  const descricaoCompleta = `${produto.nome}.${precoTexto}${freteTexto} ${baseDescricao}`;
  return descricaoCompleta.slice(0, 155).trim();
}

function escaparHtml(texto) {
  return String(texto == null ? "" : texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function precoParaNumero(texto) {
  if (!texto || ehValorInvalido(texto)) return null;
  const limpo = String(texto)
    .replace(/[^\d.,]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const numero = parseFloat(limpo);
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

// Percentual de desconto real, ou null quando não há desconto.
function descontoPercentual(produto) {
  const precoDe = precoParaNumero(produto.precoDe);
  const precoPor = precoParaNumero(produto.precoPor);
  if (precoDe && precoPor && precoDe > precoPor) {
    const porcentagem = Math.round(((precoDe - precoPor) / precoDe) * 100);
    if (porcentagem >= 1) return porcentagem;
  }
  return null;
}

function categoriaDoProduto(produto) {
  return CATEGORIAS.includes(produto.categoria)
    ? produto.categoria
    : CATEGORIA_PADRAO;
}

// Título pensado para busca específica: nome curto + uso, diferente
// do título seco do anúncio no Mercado Livre.
function tituloSeo(produto) {
  return seoDoProduto(produto).tituloSeo || produto.nome;
}

function metaDescricaoProduto(produto) {
  const seo = seoDoProduto(produto);
  const primeiraFrase = seo.uso
    ? seo.uso.split(/(?<=\.)\s+/)[0]
    : gerarDescricaoCurta(produto);
  const preco = produto.precoPor ? ` Por ${produto.precoPor}` : "";
  const frete = produto.frete ? `, ${produto.frete.toLowerCase()}` : "";
  return `${tituloSeo(produto)}.${preco}${frete}. ${primeiraFrase}`
    .slice(0, 158)
    .trim();
}

function jsonLd(objeto) {
  return `<script type="application/ld+json">${JSON.stringify(objeto).replace(/</g, "\\u003c")}</script>`;
}

// Product/Offer sem avaliação inventada: aggregateRating só entra se
// um dia houver nota real registrada na fonte.
function jsonLdProduto(produto, slug) {
  const preco = precoParaNumero(produto.precoPor);
  const oferta = {
    "@type": "Offer",
    url: produto.checkout,
    priceCurrency: "BRL",
    availability: produto.indisponivel
      ? "https://schema.org/OutOfStock"
      : "https://schema.org/InStock",
    itemCondition: "https://schema.org/NewCondition",
  };
  if (preco) oferta.price = preco.toFixed(2);
  return jsonLd({
    "@context": "https://schema.org",
    "@type": "Product",
    name: produto.nome,
    image: [produto.imagem],
    description: metaDescricaoProduto(produto),
    category: categoriaDoProduto(produto),
    url: `${URL_BASE}/produto/${slug}/`,
    offers: oferta,
  });
}

function jsonLdBreadcrumb(itens) {
  return jsonLd({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: itens.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.nome,
      item: item.url,
    })),
  });
}

function htmlBreadcrumb(itens) {
  const links = itens
    .map((item, i) =>
      i === itens.length - 1
        ? `<span aria-current="page">${escaparHtml(item.nome)}</span>`
        : `<a href="${item.url}">${escaparHtml(item.nome)}</a>`
    )
    .join(" &rsaquo; ");
  return `<nav class="breadcrumb" aria-label="Você está aqui">${links}</nav>`;
}

// Maior desconto primeiro; sem desconto vai para o fim, pelo menor preço.
function ordenarPorDesconto(produtos) {
  return [...produtos].sort((a, b) => {
    const descA = descontoPercentual(a);
    const descB = descontoPercentual(b);
    if (descA !== null && descB !== null && descA !== descB) return descB - descA;
    if (descA !== null && descB === null) return -1;
    if (descA === null && descB !== null) return 1;
    const precoA = precoParaNumero(a.precoPor) || Number.MAX_SAFE_INTEGER;
    const precoB = precoParaNumero(b.precoPor) || Number.MAX_SAFE_INTEGER;
    return precoA - precoB;
  });
}

function gerarHtmlVariacoes(variacoes) {
  if (!variacoes) return "";
  return Object.entries(variacoes)
    .map(
      ([nome, valores]) => `
        <p style="margin-top: 16px;"><strong>${escaparHtml(nome)}:</strong></p>
        <div class="variant-chips">
          ${valores.map((v) => `<span class="variant-chip">${escaparHtml(v)}</span>`).join("")}
        </div>
      `
    )
    .join("");
}

function blocoPreco(produto, prefixo) {
  const desconto = descontoPercentual(produto);
  const precoDeHtml =
    desconto !== null && !ehValorInvalido(produto.precoDe)
      ? `<span class="${prefixo}old-price">${escaparHtml(produto.precoDe)}</span>`
      : "";
  const descontoHtml =
    desconto !== null
      ? `<span class="${prefixo}discount${prefixo === "detail-" ? "" : "-badge"}">${desconto}% OFF</span>`
      : "";
  return `${precoDeHtml}
          <span class="${prefixo}current-price">${escaparHtml(produto.precoPor)}</span>
          ${descontoHtml}`;
}

function gerarHtmlProduto(produto, slug, relacionados, slugsPorId) {
  const urlCanonica = `${URL_BASE}/produto/${slug}/`;
  const descricaoCurta = metaDescricaoProduto(produto);
  const seo = seoDoProduto(produto);
  const categoria = categoriaDoProduto(produto);
  const guia = guiaDaCategoria(categoria);
  const precoTitulo = produto.precoPor ? ` por ${produto.precoPor}` : "";
  const tituloPagina = `${tituloSeo(produto)}${precoTitulo} | Birosca Afiliado`;
  const itensBreadcrumb = [
    { nome: "Início", url: `${URL_BASE}/` },
    ...(guia
      ? [{ nome: categoria, url: `${URL_BASE}/guia/${guia.slug}/` }]
      : []),
    { nome: tituloSeo(produto), url: urlCanonica },
  ];
  const blocoUso = seo.uso
    ? `<section class="detail-description-box">
      <h2>Para quem serve e como usar</h2>
      <p>${escaparHtml(seo.uso)}</p>
      ${
        seo.conferir && seo.conferir.length
          ? `<h3>Antes de comprar, confira</h3>
      <ul>${seo.conferir.map((c) => `<li>${escaparHtml(c)}</li>`).join("")}</ul>`
          : ""
      }
      ${
        guia
          ? `<p>Veja também o guia <a href="/guia/${guia.slug}/">${escaparHtml(guia.titulo)}</a>, com os critérios para escolher nessa categoria.</p>`
          : ""
      }
    </section>`
    : "";
  const blocoRelacionados =
    relacionados && relacionados.length
      ? `<section class="catalog-section">
      <h2 class="section-title">Quem viu este produto também olhou</h2>
      <div class="catalog">
${relacionados
  .map(
    (p) =>
      `<article class="card">${gerarHtmlCardCatalogo(p, slugsPorId[p.id])}</article>`
  )
  .join("\n")}
      </div>
    </section>`
      : "";
  const guiaExtra = guiaComProduto(produto);
  const blocoFaq =
    seo.faq && seo.faq.length
      ? `<section class="detail-description-box">
      <h2>Perguntas frequentes</h2>
      ${seo.faq
        .map(
          (f) =>
            `<h3>${escaparHtml(f.pergunta)}</h3><p>${escaparHtml(f.resposta)}</p>`
        )
        .join("")}
      ${
        guiaExtra
          ? `<p>Este produto também está no guia <a href="/guia/${guiaExtra.slug}/">${escaparHtml(guiaExtra.titulo)}</a>.</p>`
          : ""
      }
    </section>`
      : "";
  const faqLdProduto =
    seo.faq && seo.faq.length
      ? jsonLd({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: seo.faq.map((f) => ({
            "@type": "Question",
            name: f.pergunta,
            acceptedAnswer: { "@type": "Answer", text: f.resposta },
          })),
        })
      : "";
  const avisoIndisponivel = produto.indisponivel
    ? `<section class="detail-description-box">
      <h2>Este produto saiu da vitrine</h2>
      <p>O anúncio não está mais disponível no momento, por isso o botão de compra foi retirado. A página continua no ar para quem chegou pela busca não cair em erro. Veja as alternativas relacionadas abaixo${guia ? ` ou o guia <a href="/guia/${guia.slug}/">${escaparHtml(categoria)}</a>` : ""}.</p>
    </section>`
    : "";
  const variacoesHtml = gerarHtmlVariacoes(produto.variacoes);
  const seloHtml = produto.selo
    ? `<p><span class="card-selo" style="display:inline-block;padding:3px 9px;border-radius:999px;background:#fff200;color:#1f1200;font-size:0.72rem;font-weight:800;">${escaparHtml(produto.selo)}</span></p>`
    : "";

  const blocoCompra = produto.indisponivel
    ? `<span class="unavailable-badge">PRODUTO INDISPONÍVEL NO MOMENTO</span>`
    : `<a class="buy-button" href="${escaparHtml(produto.checkout)}" target="_blank" rel="noopener noreferrer nofollow sponsored">
        COMPRAR NO MERCADO LIVRE
      </a>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="only light">

  <title>${escaparHtml(tituloPagina)}</title>
  <meta name="description" content="${escaparHtml(descricaoCurta)}">
  <link rel="canonical" href="${urlCanonica}">
  <link rel="icon" type="image/png" sizes="48x48" href="${URL_BASE}/favicon-48.png">
  <link rel="icon" type="image/png" sizes="96x96" href="${URL_BASE}/favicon-96.png">
  <link rel="icon" type="image/png" sizes="192x192" href="${URL_BASE}/favicon-192.png">
  <link rel="icon" type="image/svg+xml" href="${URL_BASE}/favicon.svg">
  <link rel="shortcut icon" type="image/x-icon" href="${URL_BASE}/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="${URL_BASE}/apple-touch-icon.png">

  <meta property="og:type" content="product">
  <meta property="og:site_name" content="Birosca Afiliado">
  <meta property="og:title" content="${escaparHtml(tituloPagina)}">
  <meta property="og:description" content="${escaparHtml(descricaoCurta)}">
  <meta property="og:image" content="${escaparHtml(produto.imagem)}">
  <meta property="og:image:alt" content="${escaparHtml(tituloSeo(produto))}">
  <meta property="og:url" content="${urlCanonica}">
  <meta property="og:locale" content="pt_BR">

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escaparHtml(tituloPagina)}">
  <meta name="twitter:description" content="${escaparHtml(descricaoCurta)}">
  <meta name="twitter:image" content="${escaparHtml(produto.imagem)}">

  ${jsonLdProduto(produto, slug)}
  ${faqLdProduto}
  ${jsonLdBreadcrumb(itensBreadcrumb)}

  <link rel="stylesheet" href="${URL_BASE}/estilo.css">
</head>

<body>
  <header class="hero">
    <div class="hero-top">
      <h1 class="hero-title">Página de afiliado do Mercado Livre</h1>
      <button class="menu-toggle" type="button" aria-label="Abrir menu de categorias" aria-expanded="false" aria-controls="menu-categorias">
        <span></span><span></span><span></span>
      </button>
    </div>
    <p class="hero-aviso" style="${ESTILO_AVISO_HEADER}">${TEXTO_AVISO_HEADER}</p>
    <nav class="hero-nav" id="menu-categorias" aria-label="Categorias">
      <button class="menu-close" type="button" aria-label="Fechar menu">&times;</button>
      <a href="${URL_BASE}/">Melhores Ofertas</a>
      ${guia ? `<a href="/guia/${guia.slug}/">Guia: ${escaparHtml(categoria)}</a>` : ""}
    </nav>
  </header>

  <div class="page-shell">
  <main class="product-page">
    ${htmlBreadcrumb(itensBreadcrumb)}
    <section class="detail-card">
      <div class="detail-image-wrap">
        <img src="${escaparHtml(produto.imagem)}" alt="${escaparHtml(tituloSeo(produto))}">
      </div>
      <div class="detail-content">
        <a class="back-link" href="${URL_BASE}/">Voltar para o catálogo</a>
        ${seloHtml}
        <h1 class="detail-title">${escaparHtml(tituloSeo(produto))}</h1>
        <p class="detail-subtitle">${escaparHtml(produto.nome)}</p>

        <div class="detail-price-wrap">
          ${blocoPreco(produto, "detail-")}
        </div>

        <p class="detail-shipping">${escaparHtml(produto.frete)}</p>

        <div class="detail-variants">
          ${variacoesHtml}
        </div>

        ${blocoCompra}
      </div>
    </section>

    ${avisoIndisponivel}
    ${blocoUso}
    ${blocoFaq}
    <section class="detail-description-box">
      ${produto.detalhesHtml || ""}
    </section>
    ${blocoRelacionados}
  </main>
  </div>

  <footer class="footer">
    <p><strong>AVISO:</strong> Este site participa de programas de afiliados. Ao clicar nos links, você será redirecionado para plataformas parceiras, onde a compra é realizada. Podemos receber comissão sem custo adicional para você.</p>
  </footer>
  ${SCRIPT_MENU_MOBILE}
<script src="/chat-pedidos.js" defer></script>
</body>

</html>
`;
}

function gerarHtmlCardCatalogo(produto, slug) {
  const variacoesHtml = produto.variacoes
    ? Object.entries(produto.variacoes)
        .map(
          ([nome, valores]) => `
              <p class="info-line"><strong>${escaparHtml(nome)}:</strong> ${valores.map(escaparHtml).join(", ")}</p>
            `
        )
        .join("")
    : "";
  const seloHtml = produto.selo
    ? `<span class="card-selo">${escaparHtml(produto.selo)}</span>`
    : "";

  return `
        <a class="image-wrap" href="/produto/${slug}/">
          <img src="${escaparHtml(produto.imagem)}" alt="${escaparHtml(tituloSeo(produto))}" loading="lazy">
        </a>
        <div class="content">
          ${seloHtml}
          <p class="card-categoria">${escaparHtml(categoriaDoProduto(produto))}</p>
          <a class="product-link" href="/produto/${slug}/">${escaparHtml(produto.nome)}</a>
          <div class="price-wrap">
            ${blocoPreco(produto, "")}
          </div>
          <p class="shipping">${escaparHtml(produto.frete)}</p>
          ${variacoesHtml}
          <a class="buy-button" href="${escaparHtml(produto.checkout)}" target="_blank" rel="noopener noreferrer nofollow sponsored">
                COMPRAR
              </a>
        </div>
      `;
}

function gerarSecao(titulo, subtitulo, produtos, slugsPorId) {
  if (produtos.length === 0) return "";
  const cardsHtml = produtos
    .map(
      (produto) =>
        `<article class="card">${gerarHtmlCardCatalogo(produto, slugsPorId[produto.id])}</article>`
    )
    .join("\n");
  return `
    <section class="catalog-section" id="${gerarSlug(titulo)}">
      <h2 class="section-title">${escaparHtml(titulo)}</h2>
      ${subtitulo ? `<p class="section-subtitle">${escaparHtml(subtitulo)}</p>` : ""}
      <div class="catalog">
${cardsHtml}
      </div>
    </section>`;
}

function gerarHtmlGuia(guia, produtos, slugsPorId) {
  const urlCanonica = `${URL_BASE}/guia/${guia.slug}/`;
  const itensBreadcrumb = [
    { nome: "Início", url: `${URL_BASE}/` },
    { nome: guia.categoria, url: urlCanonica },
  ];
  const outrosGuias = (SEO.guias || []).filter((g) => g.slug !== guia.slug);
  const faqHtml =
    guia.faq && guia.faq.length
      ? `<section class="detail-description-box">
      <h2>Perguntas frequentes</h2>
      ${guia.faq
        .map(
          (f) =>
            `<h3>${escaparHtml(f.pergunta)}</h3><p>${escaparHtml(f.resposta)}</p>`
        )
        .join("")}
    </section>`
      : "";
  const faqLd =
    guia.faq && guia.faq.length
      ? jsonLd({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: guia.faq.map((f) => ({
            "@type": "Question",
            name: f.pergunta,
            acceptedAnswer: { "@type": "Answer", text: f.resposta },
          })),
        })
      : "";
  const itemListLd = jsonLd({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: guia.titulo,
    itemListElement: produtos.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: tituloSeo(p),
      url: `${URL_BASE}/produto/${slugsPorId[p.id]}/`,
    })),
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="only light">
  <title>${escaparHtml(guia.titulo)} | Birosca Afiliado</title>
  <meta name="description" content="${escaparHtml(guia.descricao)}">
  <link rel="canonical" href="${urlCanonica}">
  <link rel="icon" type="image/png" sizes="48x48" href="${URL_BASE}/favicon-48.png">
  <link rel="icon" type="image/png" sizes="96x96" href="${URL_BASE}/favicon-96.png">
  <link rel="icon" type="image/png" sizes="192x192" href="${URL_BASE}/favicon-192.png">
  <link rel="icon" type="image/svg+xml" href="${URL_BASE}/favicon.svg">
  <link rel="shortcut icon" type="image/x-icon" href="${URL_BASE}/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="${URL_BASE}/apple-touch-icon.png">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Birosca Afiliado">
  <meta property="og:title" content="${escaparHtml(guia.titulo)}">
  <meta property="og:description" content="${escaparHtml(guia.descricao)}">
  <meta property="og:url" content="${urlCanonica}">
  <meta property="og:locale" content="pt_BR">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${escaparHtml(guia.titulo)}">
  <meta name="twitter:description" content="${escaparHtml(guia.descricao)}">
  ${itemListLd}
  ${faqLd}
  ${jsonLdBreadcrumb(itensBreadcrumb)}
  <link rel="stylesheet" href="${URL_BASE}/estilo.css">
  <style>${ESTILO_CATALOGO}</style>
</head>
<body>
  <header class="hero">
    <div class="hero-top">
      <h1 class="hero-title">Página de afiliado do Mercado Livre</h1>
      <button class="menu-toggle" type="button" aria-label="Abrir menu de categorias" aria-expanded="false" aria-controls="menu-categorias">
        <span></span><span></span><span></span>
      </button>
    </div>
    <p class="hero-aviso" style="${ESTILO_AVISO_HEADER}">${TEXTO_AVISO_HEADER}</p>
    <nav class="hero-nav" id="menu-categorias" aria-label="Categorias">
      <button class="menu-close" type="button" aria-label="Fechar menu">&times;</button>
      <a href="${URL_BASE}/">Melhores Ofertas</a>
      ${outrosGuias.map((g) => `<a href="/guia/${g.slug}/">${escaparHtml(g.categoria)}</a>`).join("\n      ")}
    </nav>
  </header>
  <div class="page-shell">
  <main class="product-page">
    ${htmlBreadcrumb(itensBreadcrumb)}
    <section class="detail-description-box">
      <h1 class="detail-title">${escaparHtml(guia.titulo)}</h1>
      ${(guia.intro || []).map((p) => `<p>${escaparHtml(p)}</p>`).join("")}
      <h2>O que conferir antes de comprar</h2>
      <ul>${(guia.criterios || []).map((c) => `<li>${escaparHtml(c)}</li>`).join("")}</ul>
    </section>
${gerarSecao(
  `Ofertas de ${guia.categoria} na vitrine`,
  "Preços conferidos todos os dias. Clique no produto para ver para quem serve e o que conferir antes de comprar.",
  produtos,
  slugsPorId
)}
    ${faqHtml}
    <section class="detail-description-box">
      <h2>Outros guias</h2>
      <ul>${outrosGuias.map((g) => `<li><a href="/guia/${g.slug}/">${escaparHtml(g.titulo)}</a></li>`).join("")}</ul>
    </section>
  </main>
  </div>
  <footer class="footer">
    <p><strong>AVISO:</strong> Este site participa de programas de afiliados. Ao clicar nos links, você será redirecionado para plataformas parceiras, onde a compra é realizada. Podemos receber comissão sem custo adicional para você.</p>
  </footer>
  ${SCRIPT_MENU_MOBILE}
<script src="/chat-pedidos.js" defer></script>
</body>
</html>
`;
}

function gerarHtmlCatalogo(produtos, slugsPorId) {
  const disponiveis = produtos.filter((p) => !p.indisponivel);

  const destaques = ordenarPorDesconto(
    disponiveis.filter((p) => descontoPercentual(p) !== null)
  ).slice(0, MAX_DESTAQUES);

  const secoesCategorias = [...CATEGORIAS, CATEGORIA_PADRAO]
    .map((categoria) =>
      gerarSecao(
        categoria,
        "",
        ordenarPorDesconto(
          disponiveis.filter((p) => categoriaDoProduto(p) === categoria)
        ),
        slugsPorId
      )
    )
    .join("\n");

  const linksNav = [
    `<a class="active" href="#mais-vendidos-e-maiores-descontos-de-hoje">Destaques</a>`,
    ...CATEGORIAS.filter((categoria) =>
      disponiveis.some((p) => categoriaDoProduto(p) === categoria)
    ).map(
      (categoria) =>
        `<a href="#${gerarSlug(categoria)}">${escaparHtml(categoria)}</a>`
    ),
    `<a href="#guias-de-compra">Guias de compra</a>`,
  ].join("\n      ");

  const descricaoCatalogo =
    "Ofertas do Mercado Livre escolhidas para quem passou dos 45: saúde em casa, cozinha prática, conforto e cama, churrasco e pesca, carro e celular e beleza. Preços conferidos todos os dias e guia do que conferir antes de comprar.";

  const guiasAtivos = (SEO.guias || []).filter(
    (g) => produtosDoGuia(g, disponiveis).length > 0
  );
  const secaoGuias = guiasAtivos.length
    ? `<section class="catalog-section" id="guias-de-compra">
      <h2 class="section-title">Guias de compra por categoria</h2>
      <p class="section-subtitle">Antes de comprar, leia para que serve cada item e o que conferir no anúncio.</p>
      <div class="guias-grid">
        ${guiasAtivos
          .map(
            (g) =>
              `<a class="guia-card" href="/guia/${g.slug}/"><strong>${escaparHtml(g.categoria)}</strong><span>${escaparHtml(g.descricao)}</span></a>`
          )
          .join("\n        ")}
      </div>
    </section>`
    : "";
  const faqHome = [
    {
      pergunta: "Como os produtos desta página são escolhidos?",
      resposta:
        "São ofertas do Mercado Livre selecionadas pelo desconto real, pela comissão do programa de afiliados e pelo interesse do público depois dos 45 anos: saúde em casa, cozinha prática, conforto, carro e celular sem complicação e beleza. Produto indisponível sai da vitrine.",
    },
    {
      pergunta: "O preço mostrado é o preço final?",
      resposta:
        "Os preços são conferidos todos os dias pelo robô da página, mas o Mercado Livre pode mudar preço, frete e condições a qualquer momento. Vale sempre o valor da página do produto no Mercado Livre, para onde o botão Comprar leva.",
    },
    {
      pergunta: "Comprar por aqui custa mais caro?",
      resposta:
        "Não. Você paga o mesmo preço do anúncio no Mercado Livre. A página pode receber uma comissão do programa de afiliados, sem custo extra para você, como avisa o selo no topo.",
    },
    {
      pergunta: "Quem entrega e quem resolve troca ou defeito?",
      resposta:
        "A compra, o pagamento, a entrega e a troca são feitos no Mercado Livre, com o vendedor do anúncio e as regras da plataforma. Esta página só apresenta a oferta e leva você até lá.",
    },
  ];
  const secaoIntroFaq = `<section class="detail-description-box">
      <h2>Ofertas escolhidas para quem passou dos 45</h2>
      <p>Esta é a página de ofertas do Birosca dos Amigos: produtos do Mercado Livre selecionados pelo desconto real e pela utilidade no dia a dia de quem já passou dos 45, organizados por categoria. Cada produto tem página própria explicando para quem serve, como usar e o que conferir no anúncio antes de comprar, e cada categoria tem um guia de compra.</p>
      <p>Os preços são conferidos todos os dias. Se um produto sair do ar no Mercado Livre, ele sai da vitrine e a página dele avisa, em vez de mostrar botão que não funciona.</p>
    </section>
    ${secaoGuias}
    <section class="detail-description-box">
      <h2>Perguntas frequentes</h2>
      ${faqHome
        .map(
          (f) =>
            `<h3>${escaparHtml(f.pergunta)}</h3><p>${escaparHtml(f.resposta)}</p>`
        )
        .join("")}
    </section>`;
  const ldHome =
    jsonLd({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Birosca Afiliado",
      alternateName: "BiroscaAfiliado",
      url: `${URL_BASE}/`,
      inLanguage: "pt-BR",
    }) +
    jsonLd({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqHome.map((f) => ({
        "@type": "Question",
        name: f.pergunta,
        acceptedAnswer: { "@type": "Answer", text: f.resposta },
      })),
    });

  return `<!DOCTYPE html>
<html lang="pt-BR">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="only light">

  <title>Ofertas do Mercado Livre para depois dos 45 | Birosca Afiliado</title>
  <meta name="description" content="${escaparHtml(descricaoCatalogo)}">
  <link rel="canonical" href="${URL_BASE}/">
  <link rel="icon" type="image/png" sizes="48x48" href="${URL_BASE}/favicon-48.png">
  <link rel="icon" type="image/png" sizes="96x96" href="${URL_BASE}/favicon-96.png">
  <link rel="icon" type="image/png" sizes="192x192" href="${URL_BASE}/favicon-192.png">
  <link rel="icon" type="image/svg+xml" href="${URL_BASE}/favicon.svg">
  <link rel="shortcut icon" type="image/x-icon" href="${URL_BASE}/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="${URL_BASE}/apple-touch-icon.png">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Birosca Afiliado">
  <meta property="og:title" content="Ofertas do Mercado Livre para depois dos 45 | Birosca Afiliado">
  <meta property="og:description" content="${escaparHtml(descricaoCatalogo)}">
  <meta property="og:url" content="${URL_BASE}/">
  <meta property="og:locale" content="pt_BR">

  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="Ofertas do Mercado Livre para depois dos 45 | Birosca Afiliado">
  <meta name="twitter:description" content="${escaparHtml(descricaoCatalogo)}">

  ${ldHome}
  <link rel="stylesheet" href="/estilo.css">
  <style>${ESTILO_CATALOGO}</style>
</head>

<body>
  <header class="hero">
    <div class="hero-top">
      <h1 class="hero-title">Página de afiliado do Mercado Livre</h1>
      <button class="menu-toggle" type="button" aria-label="Abrir menu de categorias" aria-expanded="false" aria-controls="menu-categorias">
        <span></span><span></span><span></span>
      </button>
    </div>
    <p class="hero-aviso" style="${ESTILO_AVISO_HEADER}">${TEXTO_AVISO_HEADER}</p>
    <nav class="hero-nav" id="menu-categorias" aria-label="Categorias">
      <button class="menu-close" type="button" aria-label="Fechar menu">&times;</button>
      ${linksNav}
    </nav>
  </header>

  <div class="page-shell">
  <main>
${gerarSecao(
  "Mais vendidos e maiores descontos de hoje",
  "Preços conferidos todos os dias. Clique em Comprar para ver o produto no Mercado Livre.",
  destaques,
  slugsPorId
)}
${secoesCategorias}
${secaoIntroFaq}
  </main>
  </div>

  <footer class="footer">
    <p><strong>AVISO:</strong> Este site participa de programas de afiliados. Ao clicar nos links, você será redirecionado para plataformas parceiras, onde a compra é realizada. Podemos receber comissão sem custo adicional para você.</p>
    <p><strong>ISENÇÃO DE RESPONSABILIDADE:</strong> Não nos responsabilizamos por preços, prazos de entrega ou condições dos produtos, que são definidos pela plataforma de destino.</p>
    <p><strong>PRIVACIDADE:</strong> Este site não coleta dados pessoais diretamente. Eventuais dados podem ser coletados automaticamente por serviços de hospedagem ou navegação padrão.</p>
  </footer>
  ${SCRIPT_MENU_MOBILE}
<script src="/chat-pedidos.js" defer></script>
</body>

</html>
`;
}

function main() {
  const produtos = JSON.parse(fs.readFileSync(ARQUIVO_PRODUTOS, "utf-8"));

  // Produtos que saíram do catálogo podem ser movidos para
  // produtos-arquivados.json: a página continua no ar com aviso de
  // indisponível e alternativas, em vez de virar 404 para quem chega
  // pela busca. Eles não entram no catálogo nem no sitemap.
  let arquivados = [];
  try {
    arquivados = JSON.parse(fs.readFileSync(ARQUIVO_ARQUIVADOS, "utf-8"));
  } catch (e) {
    arquivados = [];
  }
  const idsAtuais = new Set(produtos.map((p) => p.id));
  const arquivadosValidos = arquivados
    .filter((p) => !idsAtuais.has(p.id))
    .map((p) => ({ ...p, indisponivel: true }));
  const todos = [...produtos, ...arquivadosValidos];

  if (fs.existsSync(PASTA_SAIDA)) {
    fs.rmSync(PASTA_SAIDA, { recursive: true, force: true });
  }
  fs.mkdirSync(PASTA_SAIDA, { recursive: true });
  if (fs.existsSync(PASTA_GUIAS)) {
    fs.rmSync(PASTA_GUIAS, { recursive: true, force: true });
  }
  fs.mkdirSync(PASTA_GUIAS, { recursive: true });

  const urlsGeradas = [];
  const slugsPorId = {};
  for (const produto of todos) {
    // Slug fixo opcional no seo-conteudo.json: preserva a URL já
    // publicada/indexada quando o nome do anúncio muda.
    slugsPorId[produto.id] = seoDoProduto(produto).slug || gerarSlug(produto.nome);
  }

  const disponiveis = produtos.filter((p) => !p.indisponivel);
  for (const produto of todos) {
    const slug = slugsPorId[produto.id];
    const relacionados = ordenarPorDesconto(
      disponiveis.filter(
        (p) =>
          p.id !== produto.id &&
          categoriaDoProduto(p) === categoriaDoProduto(produto)
      )
    ).slice(0, 4);

    const pastaProduto = path.join(PASTA_SAIDA, slug);
    fs.mkdirSync(pastaProduto, { recursive: true });
    fs.writeFileSync(
      path.join(pastaProduto, "index.html"),
      gerarHtmlProduto(produto, slug, relacionados, slugsPorId),
      "utf-8"
    );

    if (!produto.indisponivel) {
      urlsGeradas.push(`${URL_BASE}/produto/${slug}/`);
    }
    console.log(`Gerado: produto/${slug}/index.html`);
  }

  const urlsGuias = [];
  for (const guia of SEO.guias || []) {
    const produtosGuia = produtosDoGuia(guia, disponiveis);
    if (produtosGuia.length === 0) continue;
    const pastaGuia = path.join(PASTA_GUIAS, guia.slug);
    fs.mkdirSync(pastaGuia, { recursive: true });
    fs.writeFileSync(
      path.join(pastaGuia, "index.html"),
      gerarHtmlGuia(guia, produtosGuia, slugsPorId),
      "utf-8"
    );
    urlsGuias.push(`${URL_BASE}/guia/${guia.slug}/`);
    console.log(`Gerado: guia/${guia.slug}/index.html`);
  }

  fs.writeFileSync(
    path.join(__dirname, "index.html"),
    gerarHtmlCatalogo(produtos, slugsPorId),
    "utf-8"
  );
  console.log("\nGerado: index.html (catálogo por categorias)");

  const hoje = new Date().toISOString().slice(0, 10);
  const entradaSitemap = (url, prioridade) =>
    `  <url><loc>${url}</loc><lastmod>${hoje}</lastmod><changefreq>daily</changefreq><priority>${prioridade}</priority></url>`;
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entradaSitemap(`${URL_BASE}/`, "1.0")}
${urlsGuias.map((u) => entradaSitemap(u, "0.9")).join("\n")}
${urlsGeradas.map((u) => entradaSitemap(u, "0.8")).join("\n")}
</urlset>
`;
  fs.writeFileSync(path.join(__dirname, "sitemap.xml"), sitemap, "utf-8");
  console.log("Gerado: sitemap.xml");

  console.log(
    `\n=== ${todos.length} páginas de produto + ${urlsGuias.length} guias + catálogo gerados com sucesso ===`
  );
}

main();
