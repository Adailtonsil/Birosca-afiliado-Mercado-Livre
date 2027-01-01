/**
 * gerar-icones.js — gera os ícones PNG/ICO da sacolinha (mesma arte do
 * favicon.svg) sem nenhuma dependência. Roda no build do Netlify
 * (netlify.toml), porque o Google pede favicon PNG/ICO em múltiplo de
 * 48px e ignora o SVG na busca; sem arquivo real, /favicon.ico cai no
 * logo padrão da Netlify.
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const PRETO = [26, 26, 26, 255];
const AMARELO = [255, 230, 0, 255];
const TRANSPARENTE = [0, 0, 0, 0];

function dentroPoligono(x, y, pts) {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

// Cor do ponto (x, y) no desenho 64x64 do favicon.svg
function corNoPonto(x, y) {
  // sacola
  if (dentroPoligono(x, y, [[8, 22], [56, 22], [52.4, 57], [11.6, 57]])) {
    if (Math.hypot(x - 23, y - 33) <= 3.6 || Math.hypot(x - 41, y - 33) <= 3.6) return PRETO;
    const dSorriso = Math.hypot(x - 32, y - 42);
    if (y > 44 && dSorriso >= 6.2 && dSorriso <= 9.8) return PRETO;
    return AMARELO;
  }
  // alça
  const dAlca = Math.hypot(x - 32, y - 22);
  if ((y <= 22 && dAlca >= 9 && dAlca <= 15) ||
      (y > 22 && y <= 25 && ((x >= 17 && x <= 23) || (x >= 41 && x <= 47)))) return AMARELO;
  // fundo arredondado
  const cx = Math.max(12, Math.min(52, x));
  const cy = Math.max(12, Math.min(52, y));
  if (Math.hypot(x - cx, y - cy) <= 12) return PRETO;
  return TRANSPARENTE;
}

function rasterizar(tamanho) {
  const SS = 4; // supersampling
  const pixels = Buffer.alloc(tamanho * tamanho * 4);
  for (let py = 0; py < tamanho; py++) {
    for (let px = 0; px < tamanho; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = ((px + (sx + 0.5) / SS) / tamanho) * 64;
          const y = ((py + (sy + 0.5) / SS) / tamanho) * 64;
          const [cr, cg, cb, ca] = corNoPonto(x, y);
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca;
        }
      }
      const n = SS * SS;
      const i = (py * tamanho + px) * 4;
      pixels[i] = a ? Math.round(r / a) : 0;
      pixels[i + 1] = a ? Math.round(g / a) : 0;
      pixels[i + 2] = a ? Math.round(b / a) : 0;
      pixels[i + 3] = Math.round(a / n);
    }
  }
  return pixels;
}

const TABELA_CRC = (() => {
  const tabela = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c;
  }
  return tabela;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = TABELA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloco(tipo, dados) {
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, "ascii"), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tamanho, corpo, crc]);
}

function png(tamanho) {
  const pixels = rasterizar(tamanho);
  const bruto = Buffer.alloc(tamanho * (tamanho * 4 + 1));
  for (let y = 0; y < tamanho; y++) {
    bruto[y * (tamanho * 4 + 1)] = 0; // filtro: nenhum
    pixels.copy(bruto, y * (tamanho * 4 + 1) + 1, y * tamanho * 4, (y + 1) * tamanho * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloco("IHDR", ihdr),
    bloco("IDAT", zlib.deflateSync(bruto, { level: 9 })),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

function ico(tamanhos) {
  const imagens = tamanhos.map((t) => ({ t, dados: png(t) }));
  const cabecalho = Buffer.alloc(6 + imagens.length * 16);
  cabecalho.writeUInt16LE(0, 0);
  cabecalho.writeUInt16LE(1, 2); // tipo: ícone
  cabecalho.writeUInt16LE(imagens.length, 4);
  let deslocamento = cabecalho.length;
  imagens.forEach(({ t, dados }, i) => {
    const base = 6 + i * 16;
    cabecalho[base] = t >= 256 ? 0 : t;
    cabecalho[base + 1] = t >= 256 ? 0 : t;
    cabecalho.writeUInt16LE(1, base + 4); // planos
    cabecalho.writeUInt16LE(32, base + 6); // bits por pixel
    cabecalho.writeUInt32LE(dados.length, base + 8);
    cabecalho.writeUInt32LE(deslocamento, base + 12);
    deslocamento += dados.length;
  });
  return Buffer.concat([cabecalho, ...imagens.map((i) => i.dados)]);
}

const destino = __dirname;
for (const [tamanho, nome] of [[48, "favicon-48.png"], [96, "favicon-96.png"], [192, "favicon-192.png"], [180, "apple-touch-icon.png"]]) {
  fs.writeFileSync(path.join(destino, nome), png(tamanho));
}
fs.writeFileSync(path.join(destino, "favicon.ico"), ico([16, 32, 48]));
console.log("Ícones gerados: favicon-48/96/192.png, apple-touch-icon.png, favicon.ico");
