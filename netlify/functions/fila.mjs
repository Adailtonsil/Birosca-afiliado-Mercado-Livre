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
    } else if (corpo.acao === "encerrar") {
      pedido.status = "encerrado";
      pedido.contato = null; // contato apagado apos o atendimento
    } else {
      return json({ erro: "acao invalida" }, 400);
    }
    await store.setJSON(pedido.id, pedido);
    return json({ ok: true, id: pedido.id, status: pedido.status });
  }

  return json({ erro: "metodo nao permitido" }, 405);
};
