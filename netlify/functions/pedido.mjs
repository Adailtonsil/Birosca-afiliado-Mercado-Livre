// Chat de pedidos — recebe o pedido do visitante e devolve o status/resposta.
// Fila guardada no Netlify Blobs (store "pedidos-chat"), chave = id do pedido.
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

export default async (req, context) => {
  const store = getStore({ name: "pedidos-chat", consistency: "strong" });
  const url = new URL(req.url);

  if (req.method === "GET") {
    const id = url.searchParams.get("id") || "";
    if (!/^[a-f0-9-]{36}$/.test(id)) return json({ erro: "id invalido" }, 400);
    const pedido = await store.get(id, { type: "json" });
    if (!pedido) return json({ erro: "pedido nao encontrado" }, 404);
    // Nunca devolver o contato do visitante nesta rota publica.
    return json({
      id: pedido.id,
      produto: pedido.produto,
      status: pedido.status,
      criadoEm: pedido.criadoEm,
      resposta: pedido.resposta || null,
    });
  }

  if (req.method !== "POST") return json({ erro: "metodo nao permitido" }, 405);

  let corpo;
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: "json invalido" }, 400);
  }

  const validarPush = (p) =>
    p && typeof p.endpoint === "string" && p.endpoint.startsWith("https://") &&
    p.endpoint.length < 600 && p.keys &&
    typeof p.keys.p256dh === "string" && p.keys.p256dh.length < 200 &&
    typeof p.keys.auth === "string" && p.keys.auth.length < 100
      ? { endpoint: p.endpoint, keys: { p256dh: p.keys.p256dh, auth: p.keys.auth } }
      : null;

  // Anexar assinatura push a um pedido ja criado (botao de aviso aparece
  // depois do pedido; a pessoa autoriza e a assinatura entra no pedido).
  if (corpo.acao === "push") {
    const id = String(corpo.id || "");
    if (!/^[a-f0-9-]{36}$/.test(id)) return json({ erro: "id invalido" }, 400);
    const pushAnexado = validarPush(corpo.push);
    if (!pushAnexado) return json({ erro: "assinatura invalida" }, 400);
    const existente = await store.get(id, { type: "json" });
    if (!existente) return json({ erro: "pedido nao encontrado" }, 404);
    if (existente.status !== "encerrado") {
      existente.push = pushAnexado;
      await store.setJSON(id, existente);
    }
    return json({ ok: true, id });
  }

  const produto = String(corpo.produto || "").trim().slice(0, 120);
  const contato = String(corpo.contato || "").trim().slice(0, 80);
  if (produto.length < 3) return json({ erro: "fala o nome do produto" }, 400);
  if (contato && !/(@|\d{8,})/.test(contato))
    return json({ erro: "contato invalido" }, 400);

  // Assinatura Web Push opcional (notificacao na tela quando a oferta ficar
  // pronta). Validada por formato; nunca devolvida na rota publica.
  const push = validarPush(corpo.push);

  // Anti-spam: no maximo 3 pedidos por hora por IP.
  const ip = context.ip || req.headers.get("x-nf-client-connection-ip") || "sem-ip";
  const chaveLimite = "limite:" + ip;
  const agora = Date.now();
  const registro = (await store.get(chaveLimite, { type: "json" })) || { pedidos: [] };
  registro.pedidos = registro.pedidos.filter((t) => agora - t < 3600_000);
  if (registro.pedidos.length >= 3)
    return json({ erro: "muitos pedidos seguidos, tenta daqui a pouco" }, 429);
  registro.pedidos.push(agora);
  await store.setJSON(chaveLimite, registro);

  const pedido = {
    id: randomUUID(),
    produto,
    contato: contato || null, // opcional, so para avisar da resposta
    push, // assinatura de notificacao opcional, apagada no encerramento
    status: "pendente",
    criadoEm: new Date().toISOString(),
    resposta: null,
  };
  await store.setJSON(pedido.id, pedido);
  return json({ id: pedido.id, status: pedido.status }, 201);
};
