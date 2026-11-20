// Cópias de segurança do banco (sócios, mensalidades, caixa, avisos e anexos).
// - Automática: uma por dia (o servidor confere a cada hora), verificada antes de ser guardada.
// - Manual: botão em Ajustes; e uma "antes" automática antes de cada importação da planilha.
// - Guarda as 14 diárias mais novas e a última de cada mês por 12 meses; manuais e "antes", as 20 mais novas.
// Pasta: UPPA_BACKUP_DIR, ou "copias" ao lado do banco. UPPA_BACKUP_EXTRA (opcional) recebe uma cópia de cada uma
// (por exemplo, uma pasta sincronizada com a nuvem ou um HD externo).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db, arquivo } from './db.mjs';
import { erro } from './util.mjs';

export const PASTA = process.env.UPPA_BACKUP_DIR || path.join(path.dirname(path.resolve(arquivo)), 'copias');
const EXTRA = process.env.UPPA_BACKUP_EXTRA || '';
const NOME = /^uppa-(auto|manual|antes)-(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})\.db$/;
const DIARIAS = 14;
const MENSAIS = 12;
const AVULSAS = 20;

const agoraLocal = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Boa_Vista' }); // "2026-11-05 14:03:22"

export function listarCopias() {
  if (!fs.existsSync(PASTA)) return [];
  return fs
    .readdirSync(PASTA)
    .map((nome) => {
      const m = NOME.exec(nome);
      if (!m) return null;
      return { nome, tipo: m[1], data: m[2], hora: `${m[3]}:${m[4]}`, tamanho: fs.statSync(path.join(PASTA, nome)).size };
    })
    .filter(Boolean)
    .sort((a, b) => (a.nome.slice(-21) < b.nome.slice(-21) ? 1 : -1));
}

/** Copia o banco com VACUUM INTO (cópia consistente mesmo com o sistema em uso) e confere a integridade. */
export function fazerCopia(tipo = 'manual') {
  fs.mkdirSync(PASTA, { recursive: true });
  // Nome pela hora (até o segundo); se já existir uma cópia nesse segundo, usa o segundo seguinte (nunca sobrescreve).
  let t = Date.now();
  let nome;
  do {
    nome = `uppa-${tipo}-${new Date(t).toLocaleString('sv-SE', { timeZone: 'America/Boa_Vista' }).replace(' ', '_').replace(/:/g, '')}.db`;
    t += 1000;
  } while (fs.existsSync(path.join(PASTA, nome)));
  const destino = path.join(PASTA, nome);
  const tmp = `${destino}.tmp`;
  fs.rmSync(tmp, { force: true });
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const teste = new DatabaseSync(tmp, { readOnly: true });
  const resultado = Object.values(teste.prepare('PRAGMA quick_check').get())[0];
  teste.close();
  if (resultado !== 'ok') {
    fs.rmSync(tmp, { force: true });
    throw erro(500, `A cópia não passou na verificação (${resultado}).`);
  }
  fs.renameSync(tmp, destino);
  if (EXTRA) {
    try {
      fs.mkdirSync(EXTRA, { recursive: true });
      fs.copyFileSync(destino, path.join(EXTRA, nome));
    } catch (e) {
      console.error('Cópia extra falhou:', e.message);
    }
  }
  limpar();
  return listarCopias().find((c) => c.nome === nome);
}

function limpar() {
  const todas = listarCopias();
  const manter = new Set();
  const auto = todas.filter((c) => c.tipo === 'auto');
  auto.slice(0, DIARIAS).forEach((c) => manter.add(c.nome));
  const meses = new Set();
  for (const c of auto) {
    const mes = c.data.slice(0, 7);
    if (!meses.has(mes) && meses.size < MENSAIS) {
      meses.add(mes);
      manter.add(c.nome);
    }
  }
  todas.filter((c) => c.tipo !== 'auto').slice(0, AVULSAS).forEach((c) => manter.add(c.nome));
  for (const c of todas) if (!manter.has(c.nome)) fs.rmSync(path.join(PASTA, c.nome), { force: true });
}

/** Caminho de uma cópia pelo nome (só nomes no formato das cópias; nada de caminhos). */
export function caminhoCopia(nome) {
  if (!NOME.test(String(nome))) throw erro(404, 'Cópia não encontrada.');
  const p = path.join(PASTA, nome);
  if (!fs.existsSync(p)) throw erro(404, 'Cópia não encontrada.');
  return p;
}

// Ao restaurar, ficam como estão: as sessões abertas (quem ainda existe na cópia continua conectado)
// e os códigos de "esqueci minha senha" (são apagados).
const NAO_RESTAURAR = new Set(['sessoes', 'recuperacoes']);
const nomeSql = (t) => `"${String(t).replace(/"/g, '""')}"`;

/**
 * Volta o banco para uma cópia, sem desligar o servidor:
 * 1) confere a cópia; 2) guarda o estado atual (cópia "antes", para poder desfazer);
 * 3) numa transação só, troca o conteúdo de cada tabela pelo da cópia (colunas novas ficam com o valor padrão).
 * Os ids nunca se repetem (AUTOINCREMENT), então quem existe na cópia é a mesma pessoa: a sessão dela continua;
 * a de quem não existe na cópia é encerrada.
 */
export function restaurarCopia(nome) {
  const origem = caminhoCopia(nome);
  const danificada = () => erro(400, 'Esta cópia está danificada e não pode ser usada.');
  let tabelasCopia;
  let teste;
  try {
    teste = new DatabaseSync(origem, { readOnly: true });
    const verificacao = Object.values(teste.prepare('PRAGMA quick_check').get())[0];
    if (verificacao !== 'ok') throw danificada();
    tabelasCopia = new Set(teste.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  } catch (e) {
    throw e?.status ? e : danificada(); // arquivo que nem é banco de dados
  } finally {
    teste?.close();
  }
  if (!tabelasCopia.has('socios') || !tabelasCopia.has('usuarios')) throw erro(400, 'Este arquivo não é uma cópia do UPPA.');

  const antes = fazerCopia('antes');
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`ATTACH DATABASE '${origem.replace(/'/g, "''")}' AS copia`);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const atuais = db.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
      for (const t of atuais) {
        if (NAO_RESTAURAR.has(t)) continue;
        db.exec(`DELETE FROM main.${nomeSql(t)}`);
        if (!tabelasCopia.has(t)) continue;
        const naCopia = new Set(db.prepare(`PRAGMA copia.table_info(${nomeSql(t)})`).all().map((c) => c.name));
        const colunas = db.prepare(`PRAGMA main.table_info(${nomeSql(t)})`).all().map((c) => c.name).filter((c) => naCopia.has(c)).map(nomeSql).join(', ');
        if (colunas) db.exec(`INSERT INTO main.${nomeSql(t)} (${colunas}) SELECT ${colunas} FROM copia.${nomeSql(t)}`);
      }
      // Contadores dos ids: os da cópia (os ids criados depois dela podem voltar a ser usados, por gente nova).
      db.exec('DELETE FROM main.sqlite_sequence');
      if (tabelasCopia.has('sqlite_sequence')) db.exec('INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM copia.sqlite_sequence');
      db.exec("DELETE FROM sessoes WHERE (tipo = 'admin' AND ref_id NOT IN (SELECT id FROM usuarios)) OR (tipo = 'socio' AND ref_id NOT IN (SELECT id FROM socios))");
      db.exec('DELETE FROM recuperacoes');
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  } finally {
    db.exec('DETACH DATABASE copia');
    db.exec('PRAGMA foreign_keys = ON');
  }
  const m = NOME.exec(nome);
  console.log(`Cópia restaurada: ${nome} (estado anterior guardado em ${antes.nome})`);
  return { restaurada: { nome, data: m[2], hora: `${m[3]}:${m[4]}` }, antes: antes.nome };
}

export function rotinaDeCopias() {
  const hoje = agoraLocal().slice(0, 10);
  if (!listarCopias().some((c) => c.tipo === 'auto' && c.data === hoje)) return fazerCopia('auto');
  return null;
}

/** Confere ao ligar o servidor (depois de 15 s) e a cada hora; faz a cópia do dia se ainda não existir. */
export function iniciarCopias() {
  if (arquivo === ':memory:') return;
  const rodar = () => {
    try {
      const c = rotinaDeCopias();
      if (c) console.log(`Cópia de segurança do dia: ${c.nome}`);
    } catch (e) {
      console.error('Cópia de segurança automática falhou:', e.message);
    }
  };
  setTimeout(rodar, 15e3).unref();
  setInterval(rodar, 60 * 60e3).unref();
}
