// Página de download do app UPPA Associados, aberta em /baixar. É o link para divulgar aos sócios:
// o celular Android vai direto para a Play Store, o iPhone e o iPad vão para a App Store, e no computador
// aparece a página com os dois botões e um QR Code para abrir no celular.
// O UPPA Financeiro fica de fora: é da equipe e tem distribuição restrita nas duas lojas.
import QRCode from 'qrcode';

export const LOJA_PLAY = 'https://play.google.com/store/apps/details?id=br.org.uppa.associados';
export const LOJA_APPLE = 'https://apps.apple.com/br/app/uppa-associados/id6842709961';

// Qual loja abrir para este aparelho. O iPad com iPadOS se apresenta como Mac; esse caso a página resolve no navegador.
export function lojaDoAparelho(userAgent = '') {
  if (/android/i.test(userAgent)) return LOJA_PLAY;
  if (/iphone|ipad|ipod/i.test(userAgent)) return LOJA_APPLE;
  return null;
}

export async function paginaBaixar(enderecoDaPagina) {
  const qr = await QRCode.toString(enderecoDaPagina, { type: 'svg', margin: 1, color: { dark: '#13293d', light: '#ffffff' } });
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Baixe o app UPPA Associados</title>
<meta name="description" content="App dos sócios da UPPA Roraima: carteirinha digital, mensalidades e avisos.">
<link rel="icon" href="/associados/favicon.png">
<script>
// iPad com iPadOS se apresenta como Mac: tem tela de toque, então vai para a App Store.
if (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) location.replace(${JSON.stringify(LOJA_APPLE)});
</script>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:#f4f7fb;color:#13293d;margin:0;line-height:1.5}
main{max-width:520px;margin:0 auto;padding:40px 20px 64px;text-align:center}
.icone{width:96px;height:96px;border-radius:22px;box-shadow:0 4px 14px rgba(19,41,61,.15)}
h1{font-size:1.6rem;margin:16px 0 4px}
.muted{color:#5b6b7b}
.lojas{display:grid;gap:12px;margin:28px auto;max-width:300px}
.loja{display:flex;align-items:center;justify-content:center;gap:10px;padding:14px 20px;border-radius:14px;background:#13293d;color:#fff;text-decoration:none;font-weight:600;font-size:1.05rem}
.loja svg{width:24px;height:24px;fill:currentColor;flex:none}
.qr{display:inline-block;background:#fff;padding:12px;border-radius:16px;box-shadow:0 2px 10px rgba(19,41,61,.1)}
.qr svg{width:180px;height:180px;display:block}
a{color:#1f6fb2}
</style>
<main>
<img class="icone" src="/associados/icone-192.png" alt="">
<h1>UPPA Associados</h1>
<p class="muted">O app dos sócios da UPPA Roraima: carteirinha digital, mensalidades e avisos da associação.</p>
<div class="lojas">
<a class="loja" href="${LOJA_PLAY}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 2.3c-.2.2-.3.6-.3 1v17.4c0 .4.1.8.3 1l9.7-9.7L3.6 2.3zm10.8 10.8 2.6 2.6-11.4 6.5 8.8-9.1zm0-2.2L5.6 1.8 17 8.3l-2.6 2.6zm3.9-1.8 3 1.7c.9.5.9 1.9 0 2.4l-3 1.7-2.8-2.9 2.8-2.9z"/></svg>Baixar na Google Play</a>
<a class="loja" href="${LOJA_APPLE}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.4 12.6c0-2.5 2-3.7 2.1-3.8-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.9-1.1-2.9-4.2zM13.9 5.1c.7-.9 1.2-2.1 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.1.1 2.3-.6 3-1.5z"/></svg>Baixar na App Store</a>
</div>
<p class="muted">No computador? Aponte a câmera do celular para o código:</p>
<div class="qr">${qr}</div>
<p class="muted" style="margin-top:28px">Também dá para usar <a href="/associados/">pelo navegador</a>. Dúvidas? Veja a <a href="/suporte">ajuda</a>.</p>
</main></html>`;
}
