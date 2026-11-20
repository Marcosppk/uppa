// "Esqueci minha senha" nos dois apps: código de 6 números enviado para o e-mail do cadastro.
// - Sócio: pelo CPF. Equipe do Financeiro: pelo usuário (e o e-mail que a pessoa cadastrou em Ajustes).
// - A resposta é sempre a mesma, exista o CPF/usuário ou não: ser sócio da UPPA é informação sensível.
// - O código vale 15 minutos, aceita 5 tentativas e fica guardado só como hash. Um código por conta.
// - Ao criar a senha nova, todas as outras sessões daquela pessoa são encerradas.
import crypto from 'node:crypto';
import { db, agora } from './db.mjs';
import { erro, hashSenha, soDigitos } from './util.mjs';
import { enviarEmailPara, emailConfigurado } from './notificar.mjs';

const VALIDADE = 15 * 60e3;
const MAX_TENTATIVAS = 5;
const INTERVALO = 60e3; // entre dois códigos para a mesma conta
const POR_HORA = 5; // códigos por conta, por hora
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pedidos = new Map(); // "tipo:id" → horários dos últimos códigos

let segredo = '';
const hashCodigo = (tipo, id, codigo) => crypto.createHmac('sha256', segredo).update(`rec:${tipo}:${id}:${codigo}`).digest('hex');
const iguais = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Conta pelo CPF (app dos sócios) ou pelo usuário (Financeiro). */
function acharConta(app, ident) {
  if (app === 'associados') {
    const cpf = soDigitos(ident);
    if (cpf.length !== 11) throw erro(400, 'Digite o CPF completo.');
    const s = db.prepare('SELECT id, nome, email FROM socios WHERE cpf = ?').get(cpf);
    return s ? { tipo: 'socio', id: s.id, nome: s.nome, email: s.email } : null;
  }
  if (app === 'financeiro') {
    const login = String(ident ?? '').trim().toLowerCase();
    if (!login) throw erro(400, 'Digite o seu usuário.');
    const u = db.prepare('SELECT id, nome, email FROM usuarios WHERE login = ?').get(login);
    return u ? { tipo: 'admin', id: u.id, nome: u.nome, email: u.email } : null;
  }
  throw erro(400, 'App inválido.');
}

export function rotasRecuperar({ app, rota, segredo: s, contarTentativa, abrirSessao, validarSenha }) {
  segredo = s;

  app.post('/api/publico/recuperar/pedir', rota((req) => {
    const { app: qual, ident } = req.body ?? {};
    contarTentativa(`rec-pedir:${req.ip}`);
    if (!emailConfigurado()) throw erro(503, 'A recuperação de senha por e-mail ainda não foi ativada pela UPPA. Fale com a diretoria.');
    const conta = acharConta(qual, ident);
    if (conta && EMAIL_OK.test(conta.email ?? '')) {
      const chave = `${conta.tipo}:${conta.id}`;
      const agoraMs = Date.now();
      const ultimos = (pedidos.get(chave) ?? []).filter((t) => agoraMs - t < 3600e3);
      // Pedidos repetidos em sequência não geram outro e-mail (evita encher a caixa de alguém).
      if (!(ultimos.length && agoraMs - ultimos[ultimos.length - 1] < INTERVALO) && ultimos.length < POR_HORA) {
        ultimos.push(agoraMs);
        pedidos.set(chave, ultimos);
        const codigo = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
        db.prepare(
          `INSERT INTO recuperacoes (tipo, ref_id, codigo_hash, expira_em, tentativas) VALUES (?, ?, ?, ?, 0)
           ON CONFLICT (tipo, ref_id) DO UPDATE SET codigo_hash = excluded.codigo_hash, expira_em = excluded.expira_em, tentativas = 0`,
        ).run(conta.tipo, conta.id, hashCodigo(conta.tipo, conta.id, codigo), new Date(agoraMs + VALIDADE).toISOString());
        const nomeApp = qual === 'associados' ? 'UPPA Associados' : 'UPPA Financeiro';
        const primeiro = String(conta.nome).trim().split(/\s+/)[0];
        // Envia sem esperar: o tempo da resposta não pode denunciar se a conta existe.
        enviarEmailPara(
          conta.email,
          `Seu código para criar uma nova senha: ${codigo}`,
          `Olá, ${primeiro}!\n\nSeu código para criar uma nova senha no app ${nomeApp} é:\n\n    ${codigo}\n\nEle vale por 15 minutos. Digite o código no app, junto com a senha nova.\n\nSe não foi você que pediu, pode ignorar este e-mail: sua senha continua a mesma.\n\nUPPA Roraima — União de Pais e Pessoas Autistas`,
        ).catch((e) => console.error('[recuperar senha] e-mail não enviado:', e.message));
      }
    }
    return { ok: true };
  }));

  app.post('/api/publico/recuperar/trocar', rota((req) => {
    const { app: qual, ident, codigo, nova, lembrar } = req.body ?? {};
    contarTentativa(`rec-trocar:${req.ip}:${String(ident ?? '').replace(/\D/g, '') || ident}`);
    const conta = acharConta(qual, ident);
    const r = conta && db.prepare('SELECT * FROM recuperacoes WHERE tipo = ? AND ref_id = ?').get(conta.tipo, conta.id);
    const invalido = () => erro(400, 'Código inválido ou vencido. Peça um novo código.');
    if (!r || r.expira_em <= agora()) throw invalido();
    if (r.tentativas >= MAX_TENTATIVAS) {
      db.prepare('DELETE FROM recuperacoes WHERE tipo = ? AND ref_id = ?').run(conta.tipo, conta.id);
      throw invalido();
    }
    const cod = soDigitos(codigo);
    if (cod.length !== 6 || !iguais(hashCodigo(conta.tipo, conta.id, cod), r.codigo_hash)) {
      db.prepare('UPDATE recuperacoes SET tentativas = tentativas + 1 WHERE tipo = ? AND ref_id = ?').run(conta.tipo, conta.id);
      const restam = MAX_TENTATIVAS - r.tentativas - 1;
      throw erro(400, restam > 0 ? `Código incorreto. Você ainda tem ${restam} tentativa(s).` : 'Código incorreto. Peça um novo código.');
    }
    validarSenha(conta.tipo, nova);
    if (conta.tipo === 'socio') db.prepare('UPDATE socios SET senha_hash = ? WHERE id = ?').run(hashSenha(nova), conta.id);
    else db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE id = ?').run(hashSenha(nova), conta.id);
    db.prepare('DELETE FROM sessoes WHERE tipo = ? AND ref_id = ?').run(conta.tipo, conta.id);
    db.prepare('DELETE FROM recuperacoes WHERE tipo = ? AND ref_id = ?').run(conta.tipo, conta.id);
    pedidos.delete(`${conta.tipo}:${conta.id}`);
    return { token: abrirSessao(conta.tipo, conta.id, { lembrar: lembrar !== false }) };
  }));
}
