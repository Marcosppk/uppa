// Notificações no celular (push) dos apps nativos.
//  - Android: Firebase Cloud Messaging (API HTTP v1), com a chave da conta de serviço do projeto no Firebase.
//  - iPhone: direto pela Apple (APNs), com a chave .p8 da conta de desenvolvedor.
// As chaves ficam na tabela config e nunca voltam para a tela (Ajustes só mostra se estão guardadas).
//
// Cada aparelho registra o seu endereço de push (token) junto com a sessão aberta no app. Só recebe quem
// continua conectado: ao sair do app, ou quando a sessão vence, o aparelho deixa de receber.
// Mensagens privadas não mostram o texto na tela bloqueada: só "Nova mensagem", e o conteúdo fica no app.
import crypto from 'node:crypto';
import http2 from 'node:http2';
import { db, lerConfig, agora, hoje, transacao } from './db.mjs';
import { erro } from './util.mjs';
import { CATEGORIAS, rotulo } from '../shared/opcoes.js';

db.exec(`
CREATE TABLE IF NOT EXISTS aparelhos (
  token TEXT PRIMARY KEY,                           -- endereço de push do aparelho (FCM ou APNs)
  tipo TEXT NOT NULL,                               -- socio | usuario
  ref_id INTEGER NOT NULL,
  sessao TEXT NOT NULL,                             -- sessão do app neste aparelho (sem ela, não recebe)
  plataforma TEXT NOT NULL,                         -- android | ios
  app TEXT NOT NULL,                                -- associados | financeiro
  criado_em TEXT NOT NULL,
  visto_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS aparelhos_dono ON aparelhos (tipo, ref_id);
`);
try {
  // Aviso já anunciado no celular (para não repetir ao editar ou ao publicar um rascunho).
  db.exec('ALTER TABLE avisos ADD COLUMN notificado_em TEXT');
} catch {
  /* coluna já existe */
}

const BUNDLE = { associados: 'br.org.uppa.associados', financeiro: 'br.org.uppa.financeiro' };
// Endereços dos serviços (os testes apontam para servidores falsos).
const FCM_URL = process.env.UPPA_PUSH_FCM_URL || 'https://fcm.googleapis.com';
const APNS_URL = process.env.UPPA_PUSH_APNS_URL || 'https://api.push.apple.com';
const DIA_VENCIMENTO_PADRAO = 10;

const gravar = db.prepare('INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor');
const apagar = db.prepare('DELETE FROM config WHERE chave = ?');
const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const mesAno = (competencia) => competencia.split('-').reverse().join('/');
const resumo = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

function contaFcm(c = lerConfig()) {
  try {
    const j = JSON.parse(c.push_fcm || 'null');
    return j?.client_email && j?.private_key && j?.project_id ? j : null;
  } catch {
    return null;
  }
}
const apnsDe = (c = lerConfig()) => (c.push_apns_chave && c.push_apns_key_id && c.push_apns_team_id ? { chave: c.push_apns_chave, keyId: c.push_apns_key_id, teamId: c.push_apns_team_id } : null);
export const diaVencimento = (c = lerConfig()) => {
  const d = Number(c.push_dia_vencimento);
  return Number.isInteger(d) && d >= 1 && d <= 28 ? d : DIA_VENCIMENTO_PADRAO;
};

// ---------------- Configuração (Ajustes do Financeiro) ----------------
export function lerPush() {
  const c = lerConfig();
  const fcm = contaFcm(c);
  const apns = apnsDe(c);
  const contar = db.prepare('SELECT COUNT(*) n FROM aparelhos a JOIN sessoes s ON s.token = a.sessao AND s.expira_em > ? WHERE a.tipo = ?');
  return {
    fcm: fcm ? { projeto: fcm.project_id, conta: fcm.client_email } : null,
    apns: apns ? { key_id: apns.keyId, team_id: apns.teamId } : null,
    dia_vencimento: diaVencimento(c),
    aparelhos: { socios: contar.get(agora(), 'socio').n, equipe: contar.get(agora(), 'usuario').n },
  };
}

/** Grava a configuração. Chave em branco = manter a guardada; `remover_*` apaga. */
export function gravarPush(d = {}) {
  if (d.fcm_json) {
    let j;
    try {
      j = JSON.parse(d.fcm_json);
    } catch {
      throw erro(400, 'O arquivo do Firebase não é um JSON válido. Use o arquivo baixado em Contas de serviço → Gerar nova chave privada.');
    }
    if (j.type !== 'service_account' || !j.client_email || !j.private_key || !j.project_id)
      throw erro(400, 'Este não é o arquivo da conta de serviço do Firebase (precisa ter project_id, client_email e private_key).');
    try {
      crypto.createPrivateKey(j.private_key);
    } catch {
      throw erro(400, 'A chave privada do arquivo do Firebase está danificada. Gere uma nova chave.');
    }
    gravar.run('push_fcm', JSON.stringify({ project_id: j.project_id, client_email: j.client_email, private_key: j.private_key, token_uri: j.token_uri || 'https://oauth2.googleapis.com/token' }));
    tokenGoogle = null;
  } else if (d.remover_fcm) apagar.run('push_fcm');

  if (d.remover_apns) {
    for (const k of ['push_apns_chave', 'push_apns_key_id', 'push_apns_team_id']) apagar.run(k);
  } else {
    const keyId = String(d.apns_key_id ?? '').trim().toUpperCase();
    const teamId = String(d.apns_team_id ?? '').trim().toUpperCase();
    if (d.apns_p8) {
      try {
        const k = crypto.createPrivateKey(String(d.apns_p8));
        if (k.asymmetricKeyType !== 'ec') throw new Error();
      } catch {
        throw erro(400, 'O arquivo .p8 da Apple não é uma chave válida.');
      }
      gravar.run('push_apns_chave', String(d.apns_p8).trim());
      tokenApple = null;
    }
    if (keyId || teamId) {
      if (!/^[A-Z0-9]{10}$/.test(keyId)) throw erro(400, 'O Key ID da Apple tem 10 letras e números.');
      if (!/^[A-Z0-9]{10}$/.test(teamId)) throw erro(400, 'O Team ID da Apple tem 10 letras e números.');
      gravar.run('push_apns_key_id', keyId);
      gravar.run('push_apns_team_id', teamId);
      tokenApple = null;
    }
  }

  if (d.dia_vencimento !== undefined) {
    const dia = Number(d.dia_vencimento);
    if (!Number.isInteger(dia) || dia < 1 || dia > 28) throw erro(400, 'O dia do vencimento vai de 1 a 28.');
    gravar.run('push_dia_vencimento', String(dia));
  }
  return lerPush();
}

// ---------------- Aparelhos ----------------
/** O app avisa o endereço de push deste aparelho (a cada entrada no app: o endereço pode mudar). */
export function registrarAparelho({ tipo, refId, sessao, app }, corpo = {}) {
  const token = String(corpo.token ?? '').trim();
  const plataforma = corpo.plataforma;
  if (!token || token.length > 4096) throw erro(400, 'Endereço de push inválido.');
  if (!['android', 'ios'].includes(plataforma)) throw erro(400, 'Plataforma inválida.');
  db.prepare(
    `INSERT INTO aparelhos (token, tipo, ref_id, sessao, plataforma, app, criado_em, visto_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(token) DO UPDATE SET tipo = excluded.tipo, ref_id = excluded.ref_id, sessao = excluded.sessao, plataforma = excluded.plataforma, app = excluded.app, visto_em = excluded.visto_em`,
  ).run(token, tipo, refId, sessao, plataforma, app, agora(), agora());
}

/** Ao sair do app (ou ao excluir a conta), o aparelho para de receber. */
export const esquecerSessao = (sessao) => db.prepare('DELETE FROM aparelhos WHERE sessao = ?').run(sessao);
export const esquecerDono = (tipo, refId) => db.prepare('DELETE FROM aparelhos WHERE tipo = ? AND ref_id = ?').run(tipo, refId);

/** Aparelhos com a sessão ainda válida. `filtro` é um trecho SQL sobre a (aparelhos). */
function aparelhos(filtro, ...params) {
  return db
    .prepare(`SELECT a.token, a.plataforma, a.app FROM aparelhos a JOIN sessoes s ON s.token = a.sessao AND s.expira_em > ? AND s.provisoria = 0 WHERE ${filtro}`)
    .all(agora(), ...params);
}
const doSocio = (socioId) => aparelhos("a.tipo = 'socio' AND a.ref_id = ?", socioId);
const deTodosOsSocios = () => aparelhos("a.tipo = 'socio' AND a.ref_id IN (SELECT id FROM socios WHERE status = 'ativo')");
const daEquipe = (papeis) =>
  papeis
    ? aparelhos(`a.tipo = 'usuario' AND a.ref_id IN (SELECT id FROM usuarios WHERE papel IN (${papeis.map(() => '?').join(',')}))`, ...papeis)
    : aparelhos("a.tipo = 'usuario'");

// ---------------- Envio ----------------
let tokenGoogle = null; // { valor, ate }
async function acessoGoogle(conta) {
  if (tokenGoogle && tokenGoogle.ate > Date.now()) return tokenGoogle.valor;
  const agoraS = Math.floor(Date.now() / 1000);
  const cabecalho = b64url({ alg: 'RS256', typ: 'JWT' });
  const corpo = b64url({ iss: conta.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: conta.token_uri, iat: agoraS, exp: agoraS + 3600 });
  const assinatura = crypto.sign('RSA-SHA256', Buffer.from(`${cabecalho}.${corpo}`), conta.private_key).toString('base64url');
  const r = await fetch(process.env.UPPA_PUSH_TOKEN_URL || conta.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cabecalho}.${corpo}.${assinatura}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`o Google recusou a chave do Firebase (${j.error_description || j.error || r.status})`);
  tokenGoogle = { valor: j.access_token, ate: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 5 * 60e3 };
  return tokenGoogle.valor;
}

let tokenApple = null; // { valor, ate }
function acessoApple(apns) {
  if (tokenApple && tokenApple.ate > Date.now()) return tokenApple.valor;
  const cabecalho = b64url({ alg: 'ES256', kid: apns.keyId });
  const corpo = b64url({ iss: apns.teamId, iat: Math.floor(Date.now() / 1000) });
  const assinatura = crypto.sign('sha256', Buffer.from(`${cabecalho}.${corpo}`), { key: apns.chave, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  // A Apple aceita o mesmo token por até 1 hora (e recusa se for trocado mais de uma vez a cada 20 minutos).
  tokenApple = { valor: `${cabecalho}.${corpo}.${assinatura}`, ate: Date.now() + 40 * 60e3 };
  return tokenApple.valor;
}

/** Resultado de um envio: ok, ou erro; `invalido` = o aparelho não existe mais (desinstalou o app). */
async function enviarAndroid(conta, token, msg) {
  const acesso = await acessoGoogle(conta);
  const r = await fetch(`${FCM_URL}/v1/projects/${encodeURIComponent(conta.project_id)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${acesso}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.titulo, body: msg.texto },
        data: { rota: msg.rota },
        android: { priority: 'high', notification: { channel_id: 'uppa', icon: 'ic_stat_uppa', color: '#1F6FB2', ...(msg.agrupar ? { tag: msg.agrupar } : {}) } },
      },
    }),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  const codigo = j.error?.details?.find((x) => x.errorCode)?.errorCode || j.error?.status;
  return { ok: false, invalido: r.status === 404 || codigo === 'UNREGISTERED' || (codigo === 'INVALID_ARGUMENT' && /token/i.test(j.error?.message ?? '')), erro: j.error?.message || `erro ${r.status}` };
}

let conexaoApple = null;
function sessaoApple() {
  if (conexaoApple && !conexaoApple.closed && !conexaoApple.destroyed) return conexaoApple;
  conexaoApple = http2.connect(APNS_URL);
  conexaoApple.on('error', () => {
    conexaoApple = null;
  });
  conexaoApple.unref();
  return conexaoApple;
}

function enviarIphone(apns, token, app, msg) {
  return new Promise((resolve) => {
    let req;
    try {
      req = sessaoApple().request({
        ':method': 'POST',
        ':path': `/3/device/${token}`,
        authorization: `bearer ${acessoApple(apns)}`,
        'apns-topic': BUNDLE[app],
        'apns-push-type': 'alert',
        'apns-priority': '10',
        ...(msg.agrupar ? { 'apns-collapse-id': msg.agrupar } : {}),
      });
    } catch (e) {
      return resolve({ ok: false, erro: e.message });
    }
    let status = 0;
    let corpo = '';
    req.setTimeout(15000, () => req.close(http2.constants.NGHTTP2_CANCEL));
    req.on('response', (h) => (status = Number(h[':status'])));
    req.on('data', (c) => (corpo += c));
    req.on('end', () => {
      if (status === 200) return resolve({ ok: true });
      let motivo = '';
      try {
        motivo = JSON.parse(corpo).reason ?? '';
      } catch {
        /* sem corpo */
      }
      resolve({ ok: false, invalido: status === 410 || ['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'].includes(motivo), erro: motivo || `erro ${status || 'de conexão'}` });
    });
    req.on('error', (e) => resolve({ ok: false, erro: e.message }));
    req.end(JSON.stringify({ aps: { alert: { title: msg.titulo, body: msg.texto }, sound: 'default', ...(msg.agrupar ? { 'thread-id': msg.agrupar } : {}) }, rota: msg.rota }));
  });
}

/**
 * Envia a notificação para os aparelhos. Sem as chaves configuradas, não faz nada (e diz o motivo).
 * Aparelhos que não existem mais saem da lista. Devolve um resumo para a tela de teste.
 */
export async function enviarPush(lista, msg) {
  const c = lerConfig();
  const fcm = contaFcm(c);
  const apns = apnsDe(c);
  const resultados = await Promise.all(
    lista.map(async (a) => {
      try {
        if (a.plataforma === 'android') return fcm ? await enviarAndroid(fcm, a.token, msg) : { ok: false, erro: 'falta a chave do Firebase em Ajustes' };
        return apns ? await enviarIphone(apns, a.token, a.app, msg) : { ok: false, erro: 'falta a chave da Apple em Ajustes' };
      } catch (e) {
        return { ok: false, erro: e.message };
      }
    }),
  );
  const tirar = db.prepare('DELETE FROM aparelhos WHERE token = ?');
  lista.forEach((a, i) => resultados[i].invalido && tirar.run(a.token));
  return lista.map((a, i) => ({ plataforma: a.plataforma, app: a.app, ok: resultados[i].ok, erro: resultados[i].erro }));
}

// Envio em segundo plano: a resposta da tela não espera o push (e um erro não derruba nada).
const disparar = (lista, msg) => {
  if (!lista.length) return;
  enviarPush(lista, msg)
    .then((r) => {
      const falhas = r.filter((x) => !x.ok);
      if (falhas.length) console.error(`Push "${msg.titulo}": ${falhas.length} de ${r.length} não enviados (${[...new Set(falhas.map((f) => f.erro))].join('; ')})`);
    })
    .catch((e) => console.error('Push falhou:', e));
};

// ---------------- Quando avisar ----------------
/** Aviso publicado (pela diretoria ou pela rotina das datas da causa): todos os sócios ativos. Uma vez só por aviso. */
export function avisarAvisoNovo(avisoId) {
  const a = db.prepare('SELECT id, titulo, texto, publicado, notificado_em FROM avisos WHERE id = ?').get(avisoId);
  if (!a || !a.publicado || a.notificado_em) return;
  db.prepare('UPDATE avisos SET notificado_em = ? WHERE id = ?').run(agora(), a.id);
  disparar(deTodosOsSocios(), { titulo: resumo(a.titulo, 65), texto: resumo(a.texto, 140), rota: '/', agrupar: `aviso-${a.id}` });
}

/** Mensagem da diretoria para um sócio. O texto não aparece na notificação: é privado. */
export function avisarMensagemDaDiretoria(socioId) {
  disparar(doSocio(socioId), { titulo: 'Nova mensagem da UPPA', texto: 'A diretoria escreveu para você. Toque para ler.', rota: '/mensagens', agrupar: 'mensagens' });
}

/** Mensagem de um sócio: toda a equipe do Financeiro. */
export function avisarMensagemDeSocio(socioId) {
  const s = db.prepare('SELECT nome FROM socios WHERE id = ?').get(socioId);
  if (!s) return;
  disparar(daEquipe(), { titulo: 'Mensagem de sócio', texto: `${s.nome} escreveu para a diretoria. Toque para responder.`, rota: `/socios/${socioId}?aba=mensagens`, agrupar: `mensagem-${socioId}` });
}

/** Inscrição nova pelo app: quem pode autorizar (presidência, administradores e diretoria). */
export function avisarInscricaoNova(socioId) {
  const s = db.prepare('SELECT nome, categoria FROM socios WHERE id = ?').get(socioId);
  if (!s) return;
  const categoria = s.categoria ? rotulo(CATEGORIAS, s.categoria) : 'categoria não informada';
  disparar(daEquipe(['admin', 'presidente', 'diretoria']), { titulo: 'Nova inscrição pelo app', texto: `${s.nome} — ${categoria}. Toque para conferir e autorizar.`, rota: '/socios?status=pendente', agrupar: 'inscricoes' });
}

/** Botão "Enviar teste para mim" em Ajustes: vai para os aparelhos de quem apertou. */
export async function testarPush(usuarioId) {
  const lista = aparelhos("a.tipo = 'usuario' AND a.ref_id = ?", usuarioId);
  if (!lista.length) throw erro(400, 'Nenhum celular seu está registrado. Entre no app UPPA Financeiro instalado no celular, permita as notificações e tente de novo.');
  return enviarPush(lista, { titulo: 'Teste da UPPA', texto: 'As notificações no celular estão funcionando.', rota: '/config' });
}

/**
 * Lembretes de mensalidade, uma vez por mês cada, para cada sócio (rotinas_feitas guarda quem já recebeu):
 *  - nos 3 dias antes do vencimento: "vence no dia X";
 *  - depois do vencimento: "venceu e está em aberto".
 * Só para mensalidade pendente do mês (quem já informou o pagamento ou é isento não recebe) e só depois das 9h.
 * Mensalidade gerada no meio da janela (lote da tesouraria) ou celular registrado depois também recebem:
 * só conta como avisado quem tinha um celular para receber.
 */
export function rodarLembretesMensalidade(data = hoje(), hora = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Boa_Vista', hour: 'numeric', hourCycle: 'h23' }))) {
  if (hora < 9) return [];
  const dia = Number(data.slice(8, 10));
  const venc = diaVencimento();
  const competencia = data.slice(0, 7);
  const etapa = dia > venc ? 'venceu' : dia >= venc - 3 ? 'antes' : null;
  if (!etapa) return [];
  const prefixo = `lembrete:${competencia}:${etapa}:`;
  const socios = transacao(() => {
    const ids = db
      .prepare(
        `SELECT m.socio_id FROM mensalidades m JOIN socios s ON s.id = m.socio_id AND s.status = 'ativo'
         WHERE m.competencia = ? AND m.status = 'pendente' AND m.valor > 0 AND NOT EXISTS (SELECT 1 FROM rotinas_feitas WHERE chave = ? || m.socio_id)
           AND EXISTS (SELECT 1 FROM aparelhos a JOIN sessoes x ON x.token = a.sessao AND x.expira_em > ? AND x.provisoria = 0 WHERE a.tipo = 'socio' AND a.ref_id = m.socio_id)`,
      )
      .all(competencia, prefixo, agora())
      .map((r) => r.socio_id);
    const marcar = db.prepare('INSERT INTO rotinas_feitas (chave, feito_em) VALUES (?, ?)');
    for (const id of ids) marcar.run(`${prefixo}${id}`, agora());
    return ids;
  });
  const msg =
    etapa === 'antes'
      ? { titulo: 'Mensalidade da UPPA', texto: `A mensalidade de ${mesAno(competencia)} vence no dia ${venc}. Toque para pagar pelo Pix.` }
      : { titulo: 'Mensalidade em aberto', texto: `A mensalidade de ${mesAno(competencia)} venceu no dia ${venc} e ainda está em aberto. Toque para pagar pelo Pix.` };
  for (const id of socios) disparar(doSocio(id), { ...msg, rota: '/mensalidades', agrupar: `mensalidade-${competencia}` });
  return socios;
}

/** Roda ao ligar o servidor e a cada 15 minutos (como a rotina das datas da causa). */
export function iniciarLembretes() {
  const rodar = () => {
    try {
      const socios = rodarLembretesMensalidade();
      if (socios.length) console.log(`Lembrete de mensalidade: ${socios.length} sócio(s)`);
    } catch (e) {
      console.error('Lembrete de mensalidade falhou:', e);
    }
  };
  rodar();
  setInterval(rodar, 15 * 60e3).unref();
}
