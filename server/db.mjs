// Banco de dados SQLite (módulo nativo node:sqlite). Um único arquivo guarda tudo
// o que os dois apps compartilham: sócios, pessoas autistas, mensalidades, caixa e avisos.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const arquivo = process.env.UPPA_DB || path.resolve('data', 'uppa.db');
if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });

export const db = new DatabaseSync(arquivo);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS socios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  matricula INTEGER UNIQUE,
  status TEXT NOT NULL DEFAULT 'pendente',          -- pendente | ativo | inativo
  inscrito_em TEXT NOT NULL,                        -- data/hora da inscrição (ISO)
  email TEXT,
  nome TEXT NOT NULL,
  profissao TEXT,
  cpf TEXT UNIQUE,                                  -- só dígitos
  endereco TEXT,
  telefone TEXT,
  renda_familiar TEXT,
  categoria TEXT,                                   -- pai_mae | autista | familiar | apoiador
  dependente_nome TEXT,
  dependente_cpf TEXT,
  qtd_autistas INTEGER,
  atividade_remunerada TEXT,
  participacao_economica TEXT,
  recebe_bpc INTEGER,
  valor_mensal REAL NOT NULL DEFAULT 10,
  isencao TEXT,                                     -- null | dependente | diretoria | outro
  autoriza_imagem INTEGER,
  ciente_estatuto INTEGER,
  ciente_documentos INTEGER,
  documentos TEXT,                                  -- links dos PDFs enviados
  controle_planilha TEXT,                           -- texto original de "Controle de Contribuição"
  observacoes TEXT,
  senha_hash TEXT,
  atualizado_em TEXT
);
CREATE TABLE IF NOT EXISTS autistas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  socio_id INTEGER NOT NULL REFERENCES socios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  nascimento TEXT,                                  -- AAAA-MM-DD
  nascimento_texto TEXT,                            -- como veio da planilha, quando não deu para ler
  idade_informada TEXT
);
CREATE TABLE IF NOT EXISTS mensalidades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  socio_id INTEGER NOT NULL REFERENCES socios(id) ON DELETE CASCADE,
  competencia TEXT NOT NULL,                        -- AAAA-MM
  valor REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente',          -- pendente | informada | paga | isenta
  pago_em TEXT,
  forma TEXT,                                       -- pix | dinheiro | transferencia | outro
  informado_em TEXT,
  informado_obs TEXT,
  lancamento_id INTEGER,
  UNIQUE (socio_id, competencia)
);
CREATE TABLE IF NOT EXISTS lancamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL,                               -- receita | despesa
  categoria TEXT NOT NULL,
  descricao TEXT,
  valor REAL NOT NULL,
  data TEXT NOT NULL,                               -- AAAA-MM-DD
  socio_id INTEGER REFERENCES socios(id) ON DELETE SET NULL,
  mensalidade_id INTEGER,
  criado_por TEXT,
  criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS avisos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  publicado INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  papel TEXT NOT NULL DEFAULT 'tesoureiro'          -- admin | presidente | diretoria | tesoureiro
);
CREATE TABLE IF NOT EXISTS sessoes (
  token TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,                               -- admin | socio
  ref_id INTEGER NOT NULL,
  expira_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS config (
  chave TEXT PRIMARY KEY,
  valor TEXT
);
`);

// Colunas acrescentadas depois da primeira versão (o ALTER falha quando a coluna já existe).
for (const sql of [
  // Sessão aberta com a senha padrão: só serve para o sócio criar a própria senha.
  'ALTER TABLE sessoes ADD COLUMN provisoria INTEGER NOT NULL DEFAULT 0',
  // Inscrição feita por link de convite: quem convidou (texto guardado na hora) e o código usado.
  'ALTER TABLE socios ADD COLUMN convidado_por TEXT',
  'ALTER TABLE socios ADD COLUMN convite TEXT',
  // Data de nascimento do sócio (para os parabéns no aniversário). AAAA-MM-DD.
  'ALTER TABLE socios ADD COLUMN nascimento TEXT',
  // Pagamento com cartão pelo Mercado Pago (1.7): total cobrado (mensalidade + taxa) e identificadores.
  'ALTER TABLE mensalidades ADD COLUMN cartao_total REAL',
  'ALTER TABLE mensalidades ADD COLUMN mp_preferencia TEXT',
  'ALTER TABLE mensalidades ADD COLUMN mp_pagamento TEXT',
  // Pix do Sicredi (1.8): cobrança imediata da mensalidade e o identificador do Pix recebido.
  'ALTER TABLE mensalidades ADD COLUMN pix_txid TEXT',
  'ALTER TABLE mensalidades ADD COLUMN pix_copia TEXT',
  'ALTER TABLE mensalidades ADD COLUMN pix_expira TEXT',
  'ALTER TABLE mensalidades ADD COLUMN pix_e2e TEXT',
  // Tour do primeiro acesso e "o que há de novo" (1.10): guardados por pessoa, valem em qualquer aparelho.
  'ALTER TABLE socios ADD COLUMN tour_visto INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE socios ADD COLUMN versao_vista TEXT',
  "ALTER TABLE socios ADD COLUMN forma_pagamento TEXT NOT NULL DEFAULT 'pix'",
  'ALTER TABLE usuarios ADD COLUMN tour_visto INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE usuarios ADD COLUMN versao_vista TEXT',
  'ALTER TABLE usuarios ADD COLUMN cargo TEXT',
  // Primeiro acesso no Financeiro (1.15.2): entra com a senha padrão e é obrigado a criar a sua.
  'ALTER TABLE usuarios ADD COLUMN trocar_senha INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE usuarios ADD COLUMN email TEXT',
]) {
  try {
    db.exec(sql);
  } catch {
    /* coluna já existe */
  }
}

// Links de cadastro: cada sócio ou usuário do Financeiro tem o seu código.
db.exec(`
CREATE TABLE IF NOT EXISTS convites (
  codigo TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,                               -- socio | admin
  ref_id INTEGER NOT NULL,
  usos INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL,
  UNIQUE (tipo, ref_id)
);
-- Rotinas automáticas já feitas (ex.: aviso do Dia do Orgulho Autista de 2027), para não repetir.
-- Anexos dos avisos (imagens e arquivos de texto), guardados no próprio banco.
CREATE TABLE IF NOT EXISTS aviso_anexos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso_id INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL,
  tamanho INTEGER NOT NULL,
  dados BLOB NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rotinas_feitas (
  chave TEXT PRIMARY KEY,
  feito_em TEXT NOT NULL
);
-- Foto do sócio (perfil e carteirinha): uma por sócio, já reduzida no aparelho.
-- "Esqueci minha senha": um código por conta (só o hash), com validade e tentativas.
CREATE TABLE IF NOT EXISTS recuperacoes (
  tipo TEXT NOT NULL,                               -- socio | admin
  ref_id INTEGER NOT NULL,
  codigo_hash TEXT NOT NULL,
  expira_em TEXT NOT NULL,
  tentativas INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tipo, ref_id)
);
-- Foto do crachá da equipe do Financeiro.
CREATE TABLE IF NOT EXISTS usuario_fotos (
  usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  dados BLOB NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS socio_fotos (
  socio_id INTEGER PRIMARY KEY REFERENCES socios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  dados BLOB NOT NULL,
  atualizado_em TEXT NOT NULL
);
-- Laudos e documentos do sócio (foto ou PDF).
CREATE TABLE IF NOT EXISTS socio_documentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  socio_id INTEGER NOT NULL REFERENCES socios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,                               -- laudo | identidade | residencia | beneficio | outro
  descricao TEXT,
  nome TEXT NOT NULL,
  mime TEXT NOT NULL,
  tamanho INTEGER NOT NULL,
  dados BLOB NOT NULL,
  enviado_por TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
-- Calendário de eventos da associação.
CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  descricao TEXT,
  data TEXT NOT NULL,                               -- AAAA-MM-DD
  hora_inicio TEXT,                                 -- HH:MM
  hora_fim TEXT,
  local TEXT,
  publicado INTEGER NOT NULL DEFAULT 1,
  criado_por TEXT,
  criado_em TEXT NOT NULL
);
-- Mensagens privadas entre a diretoria e cada sócio.
CREATE TABLE IF NOT EXISTS mensagens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  socio_id INTEGER NOT NULL REFERENCES socios(id) ON DELETE CASCADE,
  de TEXT NOT NULL,                                 -- diretoria | socio
  autor TEXT NOT NULL,
  texto TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  lida_em TEXT
);
CREATE INDEX IF NOT EXISTS mensagens_socio ON mensagens (socio_id, criado_em);
-- Buscas por sócio, aviso, mês e data não varrem a tabela inteira (e apagar um sócio fica rápido).
CREATE INDEX IF NOT EXISTS autistas_socio ON autistas (socio_id);
CREATE INDEX IF NOT EXISTS documentos_socio ON socio_documentos (socio_id);
CREATE INDEX IF NOT EXISTS anexos_aviso ON aviso_anexos (aviso_id);
CREATE INDEX IF NOT EXISTS mensalidades_competencia ON mensalidades (competencia);
CREATE INDEX IF NOT EXISTS lancamentos_data ON lancamentos (data);
`);

const padrao = {
  nome_associacao: 'UPPA-RR — União de Pais e Pessoas Autistas de Roraima',
  email_associacao: 'uppa.rr.2017@gmail.com',
  valor_ate_2sm: '10',
  valor_acima_2sm: '20',
  pix_chave: '',
  pix_nome: 'UPPA RR',
  pix_cidade: 'BOA VISTA',
};
const insConfig = db.prepare('INSERT OR IGNORE INTO config (chave, valor) VALUES (?, ?)');
for (const [k, v] of Object.entries(padrao)) insConfig.run(k, v);

export function lerConfig() {
  return Object.fromEntries(db.prepare('SELECT chave, valor FROM config').all().map((r) => [r.chave, r.valor]));
}

// Transações aninhadas viram SAVEPOINTs (a importação chama funções que já abrem transação).
let nivel = 0;
export function transacao(fn) {
  if (db.isTransaction) {
    const nome = `sp${++nivel}`;
    db.exec(`SAVEPOINT ${nome}`);
    try {
      const r = fn();
      db.exec(`RELEASE ${nome}`);
      return r;
    } catch (e) {
      db.exec(`ROLLBACK TO ${nome}; RELEASE ${nome}`);
      throw e;
    } finally {
      nivel--;
    }
  }
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const agora = () => new Date().toISOString();
export const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Boa_Vista' });
export const competenciaAtual = () => hoje().slice(0, 7);
