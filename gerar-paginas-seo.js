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
const PASTA_SAIDA = path.join(__dirname, "produto");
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

function gerarHtmlProduto(produto, slug) {
  const urlCanonica = `${URL_BASE}/produto/${slug}/`;
  const descricaoCurta = gerarDescricaoCurta(produto);
  const tituloPagina = `${produto.nome} | Birosca Afiliado Mercado Livre`;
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

  <title>${escaparHtml(tituloPagina)}</title>
  <meta name="description" content="${escaparHtml(descricaoCurta)}">
  <link rel="canonical" href="${urlCanonica}">
  <link rel="icon" type="image/png" href="${URL_BASE}/favicon-32.png">

  <meta property="og:type" content="product">
  <meta property="og:title" content="${escaparHtml(produto.nome)}">
  <meta property="og:description" content="${escaparHtml(descricaoCurta)}">
  <meta property="og:image" content="${escaparHtml(produto.imagem)}">
  <meta property="og:url" content="${urlCanonica}">
  <meta property="og:locale" content="pt_BR">

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escaparHtml(produto.nome)}">
  <meta name="twitter:description" content="${escaparHtml(descricaoCurta)}">
  <meta name="twitter:image" content="${escaparHtml(produto.imagem)}">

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
    </nav>
  </header>

  <div class="page-shell">
  <main class="product-page">
    <section class="detail-card">
      <div class="detail-image-wrap">
        <img src="${escaparHtml(produto.imagem)}" alt="${escaparHtml(produto.nome)}">
      </div>
      <div class="detail-content">
        <a class="back-link" href="${URL_BASE}/">Voltar para o catálogo</a>
        ${seloHtml}
        <h1 class="detail-title">${escaparHtml(produto.nome)}</h1>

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

    <section class="detail-description-box">
      ${produto.detalhesHtml || ""}
    </section>
  </main>
  </div>

  <footer class="footer">
    <p><strong>AVISO:</strong> Este site participa de programas de afiliados. Ao clicar nos links, você será redirecionado para plataformas parceiras, onde a compra é realizada. Podemos receber comissão sem custo adicional para você.</p>
  </footer>
  ${SCRIPT_MENU_MOBILE}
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
          <img src="${escaparHtml(produto.imagem)}" alt="${escaparHtml(produto.nome)}" loading="lazy">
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
  ].join("\n      ");

  const descricaoCatalogo =
    "Ofertas do Mercado Livre escolhidas para você: saúde e bem-estar, casa e cozinha, conforto, churrasco e ferramentas, carro e celular e beleza. Mais vendidos e maiores descontos, com preços conferidos todos os dias.";

  return `<!DOCTYPE html>
<html lang="pt-BR">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <title>Birosca Afiliado Mercado Livre | Melhores Ofertas e Promoções</title>
  <meta name="description" content="${escaparHtml(descricaoCatalogo)}">
  <link rel="canonical" href="${URL_BASE}/">
  <link rel="icon" type="image/png" href="${URL_BASE}/favicon-32.png">

  <meta property="og:type" content="website">
  <meta property="og:title" content="Birosca Afiliado Mercado Livre | Melhores Ofertas e Promoções">
  <meta property="og:description" content="${escaparHtml(descricaoCatalogo)}">
  <meta property="og:url" content="${URL_BASE}/">
  <meta property="og:locale" content="pt_BR">

  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="Birosca Afiliado Mercado Livre | Melhores Ofertas e Promoções">
  <meta name="twitter:description" content="${escaparHtml(descricaoCatalogo)}">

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
  </main>
  </div>

  <footer class="footer">
    <p><strong>AVISO:</strong> Este site participa de programas de afiliados. Ao clicar nos links, você será redirecionado para plataformas parceiras, onde a compra é realizada. Podemos receber comissão sem custo adicional para você.</p>
    <p><strong>ISENÇÃO DE RESPONSABILIDADE:</strong> Não nos responsabilizamos por preços, prazos de entrega ou condições dos produtos, que são definidos pela plataforma de destino.</p>
    <p><strong>PRIVACIDADE:</strong> Este site não coleta dados pessoais diretamente. Eventuais dados podem ser coletados automaticamente por serviços de hospedagem ou navegação padrão.</p>
  </footer>
  ${SCRIPT_MENU_MOBILE}
</body>

</html>
`;
}

function main() {
  const produtos = JSON.parse(fs.readFileSync(ARQUIVO_PRODUTOS, "utf-8"));

  if (fs.existsSync(PASTA_SAIDA)) {
    fs.rmSync(PASTA_SAIDA, { recursive: true, force: true });
  }
  fs.mkdirSync(PASTA_SAIDA, { recursive: true });

  const urlsGeradas = [];
  const slugsPorId = {};

  for (const produto of produtos) {
    const slug = gerarSlug(produto.nome);
    slugsPorId[produto.id] = slug;

    const pastaProduto = path.join(PASTA_SAIDA, slug);
    fs.mkdirSync(pastaProduto, { recursive: true });
    fs.writeFileSync(
      path.join(pastaProduto, "index.html"),
      gerarHtmlProduto(produto, slug),
      "utf-8"
    );

    if (!produto.indisponivel) {
      urlsGeradas.push(`${URL_BASE}/produto/${slug}/`);
    }
    console.log(`Gerado: produto/${slug}/index.html`);
  }

  fs.writeFileSync(
    path.join(__dirname, "index.html"),
    gerarHtmlCatalogo(produtos, slugsPorId),
    "utf-8"
  );
  console.log("\nGerado: index.html (catálogo por categorias)");

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${URL_BASE}/</loc></url>
${urlsGeradas.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}
</urlset>
`;
  fs.writeFileSync(path.join(__dirname, "sitemap.xml"), sitemap, "utf-8");
  console.log("Gerado: sitemap.xml");

  console.log(
    `\n=== ${produtos.length} páginas de produto + catálogo gerados com sucesso ===`
  );
}

main();
