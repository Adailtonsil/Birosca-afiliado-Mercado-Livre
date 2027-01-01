// Fila do chat de pedidos — leitura/atendimento pela Muse.
// Autenticacao por assinatura Ed25519: a chave publica fica aqui (repo publico,
// sem segredo); a privada fica fora do repo, com a Muse. Cada requisicao
// autenticada assina "timestamp.corpo" e vale por 5 minutos.
// GET ?contagem=1 e publico e devolve so numeros/ids (vigia leve, sem dados).
import { getStore } from "@netlify/blobs";
import { createPublicKey, verify } from "node:crypto";

const CHAVE_PUBLICA = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAcnUeFanzm2COCePKGS1j7EWDTyKw+FyUxxwZfGgG46U=
-----END PUBLIC KEY-----`;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

function autenticado(req, corpoTexto) {
  const ts = req.headers.get("x-fila-timestamp") || "";
  const assinatura = req.headers.get("x-fila-assinatura") || "";
  const agora = Math.floor(Date.now() / 1000);
  if (!/^\d+$/.test(ts) || Math.abs(agora - Number(ts)) > 300) return false;
  try {
    return verify(
      null,
      Buffer.from(ts + "." + corpoTexto),
      createPublicKey(CHAVE_PUBLICA),
      Buffer.from(assinatura, "base64")
    );
  } catch {
    return false;
  }
}

// Aviso por e-mail para quem deixou e-mail no chat, via Brevo (API
// transacional). So envia se estiver configurado nas variaveis de ambiente
// do Netlify (BREVO_API_KEY e AVISO_EMAIL_FROM, remetente verificado no
// Brevo); nenhuma credencial vai no repo. Sem configuracao, marca
// "pendente-configuracao" e nao finge envio.
async function avisarPorEmail(pedido) {
  const contato = String(pedido.contato || "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contato)) return null;
  if (pedido.avisoEmail && pedido.avisoEmail.status === "enviado")
    return pedido.avisoEmail; // nunca duplicar
  const chave = process.env.BREVO_API_KEY;
  const remetenteBruto = String(process.env.AVISO_EMAIL_FROM || "").trim();
  // AVISO_EMAIL_FROM pode ser "email@dominio" ou "Nome <email@dominio>".
  const m = remetenteBruto.match(/^(?:([^<]+?)\s*)?<([^@\s<>]+@[^@\s<>]+)>$/) ||
    remetenteBruto.match(/^()([^@\s<>]+@[^@\s<>]+)$/);
  if (!chave || !m)
    return { status: "pendente-configuracao", em: new Date().toISOString() };
  const remetente = { email: m[2], name: (m[1] || "Birosca Afiliado").trim() };
  const r = pedido.resposta || {};
  const preco = r.preco != null
    ? "R$ " + Number(r.preco).toFixed(2).replace(".", ",") : "";
  const desconto = r.precoAntes && r.descontoPct
    ? ` (antes R$ ${Number(r.precoAntes).toFixed(2).replace(".", ",")}, ${r.descontoPct}% mais barato)`
    : "";
  const texto = [
    "Oi! Achei a oferta que você pediu na página Birosca Afiliado.",
    "",
    r.produto || pedido.produto,
    preco ? `Preço: ${preco}${desconto}` : "",
    r.frete || "",
    r.link ? `Ver no Mercado Livre: ${r.link}` : "",
    "",
    "Preço conferido agora há pouco, pode mudar.",
    "#publi · Página de afiliado: posso ganhar comissão nas compras pelos links, sem custo extra pra você.",
    "Você deixou este e-mail só para receber este aviso; ele não será usado para outra coisa.",
  ].filter(Boolean).join("\n");
  try {
    const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": chave,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: remetente,
        to: [{ email: contato }],
        subject: "Achei a oferta que você pediu: " + (r.produto || pedido.produto),
        textContent: texto,
      }),
    });
    if (!resp.ok) throw new Error("provedor respondeu " + resp.status);
    return { status: "enviado", em: new Date().toISOString() };
  } catch (e) {
    return { status: "falhou", em: new Date().toISOString(), erro: String(e.message || e).slice(0, 120) };
  }
}

async function listarPedidos(store) {
  const { blobs } = await store.list();
  const pedidos = [];
  for (const b of blobs) {
    if (!/^[a-f0-9-]{36}$/.test(b.key)) continue;
    const p = await store.get(b.key, { type: "json" });
    if (p) pedidos.push(p);
  }
  pedidos.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  return pedidos;
}

export default async (req) => {
  const store = getStore({ name: "pedidos-chat", consistency: "strong" });
  const url = new URL(req.url);

  if (req.method === "GET" && url.searchParams.get("contagem") === "1") {
    const pedidos = await listarPedidos(store);
    const pendentes = pedidos.filter((p) => p.status === "pendente");
    return json({ pendentes: pendentes.length, ids: pendentes.map((p) => p.id) });
  }

  const corpoTexto = req.method === "POST" ? await req.text() : "";
  if (!autenticado(req, corpoTexto)) return json({ erro: "nao autorizado" }, 401);

  if (req.method === "GET") {
    const pedidos = await listarPedidos(store);
    return json({ pedidos });
  }

  if (req.method === "POST") {
    let corpo;
    try {
      corpo = JSON.parse(corpoTexto);
    } catch {
      return json({ erro: "json invalido" }, 400);
    }
    const pedido = await store.get(String(corpo.id || ""), { type: "json" });
    if (!pedido) return json({ erro: "pedido nao encontrado" }, 404);
    if (corpo.acao === "responder") {
      pedido.status = "respondido";
      pedido.resposta = {
        texto: String(corpo.texto || "").slice(0, 600),
        produto: String(corpo.produto || "").slice(0, 160),
        preco: corpo.preco ?? null,
        precoAntes: corpo.precoAntes ?? null,
        descontoPct: corpo.descontoPct ?? null,
        frete: String(corpo.frete || "").slice(0, 80),
        link: String(corpo.link || "").slice(0, 300),
        conferidoEm: new Date().toISOString(),
      };
      pedido.avisoEmail = await avisarPorEmail(pedido);
    } else if (corpo.acao === "encerrar") {
      pedido.status = "encerrado";
      pedido.contato = null; // contato apagado apos o atendimento
      pedido.push = null; // assinatura de notificacao apagada junto
    } else {
      return json({ erro: "acao invalida" }, 400);
    }
    await store.setJSON(pedido.id, pedido);
    return json({
      ok: true, id: pedido.id, status: pedido.status,
      avisoEmail: pedido.avisoEmail || null,
      temPush: Boolean(pedido.push),
    });
  }

  return json({ erro: "metodo nao permitido" }, 405);
};
