// Importação do extrato do Sicredi em PDF (1.21.0): Financeiro → Mensalidades → Importar extrato do Sicredi.
// O Pix feito digitando a chave não diz ao sistema quem pagou (a API do Sicredi não traz o pagador), mas o extrato em
// PDF traz o CPF e o nome. Aqui o PDF é lido, cada "RECEBIMENTO PIX" é cruzado com os sócios e vira uma proposta de
// baixa, pelas regras combinadas com a tesouraria em 14/12/2026:
//  - o Pix paga (valor ÷ mensalidade) meses, terminando no mês do Pix; mês já pago ou isento é pulado para trás;
//  - não volta antes do último mês pago da planilha antiga; o que sobrar vai para os meses seguintes;
//  - o lançamento no caixa fica na data do Pix.
// Nada é gravado sem a confirmação de quem importa. Cada Pix lançado (ou marcado como resolvido) fica em extrato_pix
// para não entrar duas vezes; um Pix que já teve baixa por outro caminho (Pix automático, comprovante, "Já paguei")
// é reconhecido pelos lançamentos do sócio perto da data.
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import express from 'express';
import { db, agora, transacao } from './db.mjs';
import { erro } from './util.mjs';
import { fazerCopia } from './backup.mjs';

db.exec(`
CREATE TABLE IF NOT EXISTS extrato_pix (
  chave TEXT PRIMARY KEY,                           -- resumo de data + CPF/CNPJ + valor + ordem no dia (o CPF não fica guardado)
  data TEXT NOT NULL,                               -- AAAA-MM-DD (data do extrato)
  valor REAL NOT NULL,
  nome TEXT,                                        -- nome como aparece no extrato
  socio_id INTEGER REFERENCES socios(id) ON DELETE SET NULL,
  situacao TEXT NOT NULL,                           -- lancado | resolvido
  lancamentos TEXT,                                 -- ids dos lançamentos criados (JSON)
  obs TEXT,
  criado_por TEXT,
  criado_em TEXT NOT NULL
);
`);

// ---------------------------------------------------------------- Leitura do PDF
// O extrato do Sicredi sai do iText com fontes padrão (WinAnsi): cada célula da tabela é um "x y Tm (texto) Tj".
// O saldo de cada linha é conferido contra o anterior + o valor: se não fechar, a leitura é recusada.

const WINANSI = { 0x80: '€', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—' };

function textoPdf(literal) {
  const s = literal.slice(1, -1);
  let r = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\\') {
      r += WINANSI[c.charCodeAt(0)] ?? c;
      continue;
    }
    const n = s[++i];
    if (n === undefined) break;
    if (/[0-7]/.test(n)) {
      let o = n;
      while (o.length < 3 && /[0-7]/.test(s[i + 1] ?? '')) o += s[++i];
      const cod = parseInt(o, 8);
      r += WINANSI[cod] ?? String.fromCharCode(cod);
    } else if (n === '\r') {
      if (s[i + 1] === '\n') i++;
    } else if (n !== '\n') {
      r += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[n] ?? n;
    }
  }
  return r;
}

/** Conteúdo de cada stream do PDF (descompactado quando for o caso). */
function conteudos(buf) {
  const s = buf.toString('latin1');
  const out = [];
  let i = 0;
  for (;;) {
    const k = s.indexOf('stream', i);
    if (k < 0) break;
    if (s.startsWith('end', k - 3)) {
      i = k + 6;
      continue;
    }
    let ini = k + 6;
    if (s[ini] === '\r') ini++;
    if (s[ini] === '\n') ini++;
    const fim = s.indexOf('endstream', ini);
    if (fim < 0) break;
    let dados = buf.subarray(ini, fim);
    try {
      dados = zlib.inflateSync(dados);
    } catch {
      /* stream sem compressão */
    }
    const t = dados.toString('latin1');
    if (/\bBT\b/.test(t) && /T[jJ]/.test(t)) out.push(t);
    i = fim + 9;
  }
  return out;
}

const STR = String.raw`\((?:\\[\s\S]|[^\\)])*\)`;
const NUM = String.raw`(-?[\d.]+)`;
const OPS = new RegExp(
  String.raw`(${STR})\s*Tj|\[((?:${STR}|[^\]])*)\]\s*TJ|${NUM}\s+${NUM}\s+${NUM}\s+${NUM}\s+${NUM}\s+${NUM}\s+Tm|${NUM}\s+${NUM}\s+T[dD]|\bBT\b`,
  'g',
);

/** Textos com a posição (x, y) de uma página. */
function textosDaPagina(conteudo) {
  const itens = [];
  let x = 0, y = 0, lx = 0, ly = 0;
  for (const m of conteudo.matchAll(OPS)) {
    if (m[0] === 'BT') {
      x = y = lx = ly = 0;
    } else if (m[3] !== undefined) {
      lx = x = Number(m[7]);
      ly = y = Number(m[8]);
    } else if (m[9] !== undefined) {
      lx += Number(m[9]);
      ly += Number(m[10]);
      x = lx;
      y = ly;
    } else {
      const t = m[1] !== undefined ? textoPdf(m[1]) : [...m[2].matchAll(new RegExp(STR, 'g'))].map((p) => textoPdf(p[0])).join('');
      if (t.trim()) itens.push({ x, y, t: t.replace(/\s+/g, ' ').trim() });
    }
  }
  return itens;
}

const numeroBr = (t) => {
  const m = /^(-?)([\d.]+),(\d{2})$/.exec(String(t ?? '').replace(/\s|R\$/g, ''));
  return m ? Number(`${m[1]}${m[2].replace(/\./g, '')}.${m[3]}`) : NaN;
};
const dataIso = (br) => br.split('/').reverse().join('-');

/** Lê o PDF do extrato: conta, período e as linhas (data, descrição, documento, valor, saldo). */
export function lerExtrato(buf) {
  if (!Buffer.isBuffer(buf) || buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw erro(400, 'Envie o extrato em PDF.');
  const paginas = conteudos(buf).map(textosDaPagina);
  // Linhas: textos com a mesma altura, da esquerda para a direita.
  const linhas = [];
  for (const itens of paginas) {
    const porY = new Map();
    for (const it of itens) {
      const k = Math.round(it.y * 2) / 2;
      if (!porY.has(k)) porY.set(k, []);
      porY.get(k).push(it);
    }
    for (const k of [...porY.keys()].sort((a, b) => b - a)) linhas.push(porY.get(k).sort((a, b) => a.x - b.x));
  }
  const juntar = (l) => l.map((i) => i.t).join(' ');
  const cab = linhas.find((l) => /^Data$/i.test(l[0]?.t) && l.some((i) => /^Descri/i.test(i.t)) && l.some((i) => /^Valor/i.test(i.t)));
  const xDe = (re, padrao) => cab?.find((i) => re.test(i.t))?.x ?? padrao;
  // Limites das colunas pela posição do cabeçalho (os valores são alinhados à direita e começam antes do título).
  const limites = [xDe(/^Descri/i, 98) - 3, xDe(/^Documento/i, 368) - 3, xDe(/^Valor/i, 445) - 20, xDe(/^Saldo/i, 502) - 3];
  const coluna = (x) => limites.findIndex((l) => x < l) === -1 ? 4 : limites.findIndex((l) => x < l);

  const texto = linhas.map(juntar).join('\n');
  const conta = {
    associado: /Associado:\s*(.+)/.exec(texto)?.[1]?.trim() ?? '',
    cooperativa: /Cooperativa:\s*(\S+)/.exec(texto)?.[1] ?? '',
    conta: /Conta:\s*(\S+)/.exec(texto)?.[1] ?? '',
  };
  const per = /Per[ií]odo de (\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/.exec(texto);
  const periodo = per ? { de: dataIso(per[1]), ate: dataIso(per[2]) } : null;

  let saldoAnterior = NaN;
  const movimentos = [];
  for (const l of linhas) {
    const cel = ['', '', '', '', ''];
    for (const it of l) {
      const c = coluna(it.x);
      cel[c] = cel[c] ? `${cel[c]} ${it.t}` : it.t;
    }
    if (/^SALDO ANTERIOR$/i.test(cel[1])) {
      saldoAnterior = numeroBr(cel[4]);
      continue;
    }
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(cel[0])) continue;
    const valor = numeroBr(cel[3]);
    if (Number.isNaN(valor)) continue;
    movimentos.push({ data: dataIso(cel[0]), descricao: cel[1], documento: cel[2], valor, saldo: numeroBr(cel[4]) });
  }
  if (!movimentos.length) throw erro(422, 'Não encontrei lançamentos neste PDF. Envie o extrato da conta do Sicredi em PDF (Extrato → Exportar PDF).');

  // Conferência: cada saldo = saldo anterior + valor. Se não fechar, alguma linha foi mal lida.
  let saldo = Number.isNaN(saldoAnterior) ? movimentos[0].saldo - movimentos[0].valor : saldoAnterior;
  for (const [i, m] of movimentos.entries()) {
    saldo = Math.round((saldo + m.valor) * 100) / 100;
    if (!Number.isNaN(m.saldo)) {
      if (Math.abs(saldo - m.saldo) > 0.005) throw erro(422, `Não consegui ler o extrato com segurança: o saldo não fecha na linha ${i + 1} (${m.data.split('-').reverse().join('/')}, ${m.descricao}). Nada foi lançado.`);
      saldo = m.saldo;
    }
  }
  return { conta, periodo, movimentos };
}

// ---------------------------------------------------------------- Cruzamento com os sócios

const sem = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const digitos = (t) => String(t ?? '').replace(/\D/g, '');
const PARTICULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
const palavras = (t) => sem(t).replace(/\([^)]*\)/g, ' ').replace(/[^a-z ]/g, ' ').split(/\s+/).filter((p) => p && !PARTICULAS.has(p));

/** O nome do extrato (cortado em 20 letras, às vezes com iniciais) bate com o nome completo? */
export function nomeBate(doExtrato, completo) {
  const a = palavras(doExtrato);
  const b = palavras(completo);
  if (a.length < 2 || !b.length || a[0] !== b[0]) return false;
  let j = 1;
  for (let i = 1; i < a.length; i++) {
    const ultima = i === a.length - 1;
    while (j < b.length && !(b[j] === a[i] || (a[i].length === 1 && b[j].startsWith(a[i])) || (ultima && b[j].startsWith(a[i])))) j++;
    if (j >= b.length) return false;
    j++;
  }
  return true;
}

const somaMes = (comp, n) => {
  let [a, m] = comp.split('-').map(Number);
  m += n;
  while (m < 1) { m += 12; a--; }
  while (m > 12) { m -= 12; a++; }
  return `${a}-${String(m).padStart(2, '0')}`;
};
const somaDias = (data, n) => new Date(Date.parse(`${data}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mesBr = (comp) => comp.split('-').reverse().join('/');
const dinheiro = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const chaveDoPix = (p, ordem) => crypto.createHash('sha256').update(`${p.data}|${p.doc}|${p.valor.toFixed(2)}|${ordem}`).digest('hex').slice(0, 32);
// Ordem em que as datas perto do Pix são procuradas nos lançamentos (o extrato mostra o Pix do fim de semana na segunda).
const PERTO = [0, -1, 1, -2, 2, -3, 3, -4, 4, 5, 6, 7];

/** Lê o extrato e devolve a proposta de baixa de cada Pix recebido (nada é gravado). */
export function analisarExtrato(buf) {
  const { conta, periodo, movimentos } = lerExtrato(buf);

  // Pix recebidos (com CPF ou CNPJ de quem pagou) e as outras entradas, só para conferência.
  const pix = [];
  const outras = [];
  const vistos = new Map();
  for (const m of movimentos) {
    // CNPJ (14 dígitos) antes do CPF (11): senão o CNPJ de um MEI seria lido como CPF + "nome" começando com números.
    const r = /^RECEBIMENTO PIX\s+(\d{14}|\d{11})\b\s*(.*)$/i.exec(m.descricao);
    if (r && m.valor > 0) {
      const p = { data: m.data, doc: r[1], nome: r[2].replace(/^[\d./-]+\s*/, '').trim() || r[2].trim(), valor: m.valor };
      const base = `${p.data}|${p.doc}|${p.valor.toFixed(2)}`;
      const ordem = (vistos.get(base) ?? 0) + 1;
      vistos.set(base, ordem);
      p.chave = chaveDoPix(p, ordem);
      pix.push(p);
    } else if (m.valor > 0) outras.push({ data: m.data, descricao: m.descricao, valor: m.valor });
  }

  const socios = db.prepare('SELECT id, matricula, nome, cpf, dependente_nome, dependente_cpf, valor_mensal, isencao, status, inscrito_em FROM socios').all();
  const porId = new Map(socios.map((s) => [s.id, s]));
  const porCpf = new Map(socios.filter((s) => digitos(s.cpf)).map((s) => [digitos(s.cpf), s]));
  const porCpfDep = new Map(socios.filter((s) => digitos(s.dependente_cpf)).map((s) => [digitos(s.dependente_cpf), s]));
  const nomes = [
    ...socios.map((s) => ({ id: s.id, nome: s.nome, tipo: 'sócio' })),
    ...socios.filter((s) => s.dependente_nome).map((s) => ({ id: s.id, nome: s.dependente_nome, tipo: 'dependente' })),
    ...db.prepare('SELECT socio_id AS id, nome FROM autistas').all().map((a) => ({ ...a, tipo: 'pessoa autista' })),
  ];
  const acharSocio = (p) => {
    let s = porCpf.get(p.doc);
    if (s) return { s, como: 'CPF do sócio', confiavel: true };
    s = porCpfDep.get(p.doc);
    if (s) return { s, como: `CPF do dependente (${s.dependente_nome})`, confiavel: true };
    const achados = nomes.filter((n) => nomeBate(p.nome, n.nome));
    const ids = [...new Set(achados.map((n) => n.id))];
    if (ids.length === 1) {
      const n = achados[0];
      const quem = n.tipo === 'sócio' ? 'o nome do sócio' : `${n.tipo === 'dependente' ? 'o dependente' : 'a pessoa autista'} ${n.nome.replace(/\s*\([^)]*\)\s*/g, ' ').trim()}`;
      return { s: porId.get(n.id), como: `nome parecido com ${quem}`, confiavel: false };
    }
    if (ids.length > 1) return { s: null, motivo: `O nome bate com mais de um sócio (${ids.map((i) => porId.get(i).nome).join(', ')}). Confira e dê a baixa pela ficha do sócio.` };
    return { s: null, motivo: 'Nenhum sócio com este CPF ou nome. Pode ser doação ou alguém da família pagando com outro nome.' };
  };

  // O que já foi importado antes (e ainda tem lançamento no caixa) não entra de novo.
  const existe = db.prepare('SELECT 1 FROM lancamentos WHERE id = ?');
  const importados = new Map();
  const usados = new Set();
  for (const r of db.prepare('SELECT * FROM extrato_pix').all()) {
    const ids = JSON.parse(r.lancamentos || '[]');
    if (r.situacao === 'lancado' && ids.length && !ids.some((id) => existe.get(id))) continue; // estornado depois
    importados.set(r.chave, r);
    ids.forEach((id) => usados.add(id));
  }

  const lancDoSocio = new Map();
  const lancamentos = (socioId) => {
    if (!lancDoSocio.has(socioId))
      lancDoSocio.set(
        socioId,
        db.prepare("SELECT l.id, l.data, l.valor, m.competencia FROM lancamentos l LEFT JOIN mensalidades m ON m.id = l.mensalidade_id WHERE l.socio_id = ? AND l.tipo = 'receita' AND l.categoria = 'Mensalidade' ORDER BY l.id").all(socioId),
      );
    return lancDoSocio.get(socioId);
  };
  const mensDoSocio = new Map();
  const mensalidades = (socioId) => {
    if (!mensDoSocio.has(socioId)) mensDoSocio.set(socioId, new Map(db.prepare('SELECT competencia, valor, status, lancamento_id FROM mensalidades WHERE socio_id = ?').all(socioId).map((m) => [m.competencia, m])));
    return mensDoSocio.get(socioId);
  };

  const itens = pix.map((p) => ({ chave: p.chave, data: p.data, nome: p.nome, valor: p.valor, documento: p.doc.length === 14 ? 'CNPJ' : 'CPF', _p: p }));

  // 1) Já no sistema: importado antes, ou com baixa já registrada (lançamentos do sócio perto da data somando o valor).
  for (const it of [...itens].sort((a, b) => (a.data < b.data ? -1 : 1))) {
    const imp = importados.get(it.chave);
    if (imp) {
      it.situacao = 'feito';
      it.resolvido = imp.situacao === 'resolvido';
      it.feito = imp.situacao === 'resolvido' ? `Marcado como resolvido${imp.obs ? `: ${imp.obs}` : ''} (${imp.criado_por ?? ''})` : `Importado antes por ${imp.criado_por ?? 'alguém'}`;
      if (imp.socio_id && porId.get(imp.socio_id)) it.socio = porId.get(imp.socio_id);
      continue;
    }
    const a = acharSocio(it._p);
    Object.assign(it, { socio: a.s, como: a.como, confiavel: a.confiavel, motivo: a.motivo });
    if (!a.s) continue;
    const mensal = Number(a.s.valor_mensal) || 0;
    const lista = lancamentos(a.s.id);
    for (const d of PERTO) {
      const dia = somaDias(it.data, d);
      const doDia = lista.filter((l) => l.data === dia && !usados.has(l.id));
      const pegos = [];
      let soma = 0;
      for (const l of doDia) if (soma + l.valor <= it.valor + 0.005) { pegos.push(l); soma += l.valor; }
      const sobra = Math.round((it.valor - soma) * 100) / 100;
      // A sobra conta como "fora do caixa" se for menor que um mês. O mês é o valor do lançamento, e não o
      // valor atual do sócio, porque o sócio pode ter ficado isento ou mudado de valor depois da baixa.
      const umMes = Math.max(mensal, ...pegos.map((l) => l.valor));
      if (pegos.length && (sobra < 0.005 || sobra < umMes - 0.005)) {
        pegos.forEach((l) => usados.add(l.id));
        it.situacao = 'feito';
        const meses = [...new Set(pegos.map((l) => l.competencia).filter(Boolean))].sort().map(mesBr);
        it.feito = `Baixa já registrada em ${dia.split('-').reverse().join('/')}${meses.length ? ` (${meses.join(', ')})` : ''}${sobra >= 0.005 ? `; ${dinheiro(sobra)} ficaram fora do caixa` : ''}`;
        break;
      }
    }
  }

  // 2) Proposta para os outros: do Pix mais novo para o mais antigo, cada um pega os meses livres terminando no mês dele.
  const ocupados = new Set();
  for (const it of [...itens].sort((a, b) => (a.data > b.data ? -1 : 1))) {
    if (it.situacao) continue;
    const s = it.socio;
    if (!s) {
      it.situacao = 'resolver';
      continue;
    }
    const mensal = Number(s.valor_mensal) || 0;
    const resolver = (motivo) => Object.assign(it, { situacao: 'resolver', motivo });
    if (s.status !== 'ativo') { resolver(`O sócio está ${s.status === 'pendente' ? 'aguardando aprovação' : 'inativo'}. Confira antes de dar a baixa pela ficha.`); continue; }
    if (s.isencao || mensal <= 0) { resolver('O sócio é isento de mensalidade.'); continue; }
    if (it.valor < mensal - 0.005) { resolver(`Valor menor que a mensalidade do sócio (${dinheiro(mensal)}).`); continue; }

    const ms = mensalidades(s.id);
    const livre = (c) => !ocupados.has(`${s.id}:${c}`) && (!ms.has(c) || ['pendente', 'informada'].includes(ms.get(c).status));
    // Piso: último mês pago que veio da planilha antiga (sem lançamento no caixa).
    const piso = [...ms.values()].filter((m) => m.status === 'paga' && !m.lancamento_id).map((m) => m.competencia).sort().pop() ?? '';
    const k = Math.floor((it.valor + 0.005) / mensal);
    const sobra = Math.round((it.valor - k * mensal) * 100) / 100;
    const mesPix = it.data.slice(0, 7);
    const meses = [];
    for (let c = mesPix, n = 0; meses.length < k && n < 24 && c > piso; c = somaMes(c, -1), n++) if (livre(c)) meses.push(c);
    for (let c = somaMes(mesPix, 1), n = 0; meses.length < k && n < 24; c = somaMes(c, 1), n++) if (c > piso && livre(c)) meses.push(c);
    if (meses.length < k) { resolver('Não achei meses livres para este pagamento.'); continue; }
    meses.sort();
    meses.forEach((c) => ocupados.add(`${s.id}:${c}`));

    const avisos = [];
    if (!it.confiavel) avisos.push(`O CPF de quem pagou não está no cadastro; achei pelo ${it.como}. Confira se é deste sócio.`);
    if (sobra >= 0.005) avisos.push(`O Pix não fecha meses inteiros: ${dinheiro(sobra)} ficam fora do caixa.`);
    const inscricao = String(s.inscrito_em ?? '').slice(0, 7);
    if (inscricao && meses[0] < inscricao) avisos.push(`Inclui meses antes da inscrição (${mesBr(inscricao)}).`);
    if (ms.get(mesPix)?.status === 'isenta') avisos.push(`O mês do Pix (${mesBr(mesPix)}) está isento para este sócio.`);
    const diferente = meses.filter((c) => ms.has(c) && Math.abs(ms.get(c).valor - mensal) > 0.005);
    if (diferente.length) avisos.push(`A mensalidade de ${diferente.map(mesBr).join(', ')} tem outro valor no sistema.`);
    Object.assign(it, {
      situacao: 'lancar',
      meses: meses.map((c) => ({ competencia: c, valor: ms.get(c)?.valor ?? mensal, novo: !ms.has(c) })),
      sobra,
      avisos,
      marcado: avisos.length === 0,
    });
  }

  return {
    conta,
    periodo,
    itens: itens.map(({ _p, socio, ...it }) => ({ ...it, socio: socio ? { id: socio.id, matricula: socio.matricula, nome: socio.nome } : null })),
    outras,
  };
}

// ---------------------------------------------------------------- Gravação

const CHAVE = /^[0-9a-f]{32}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const COMP = /^\d{4}-\d{2}$/;

function jaImportado(chave) {
  const r = db.prepare('SELECT * FROM extrato_pix WHERE chave = ?').get(chave);
  if (!r) return false;
  const ids = JSON.parse(r.lancamentos || '[]');
  return !(r.situacao === 'lancado' && ids.length && !ids.some((id) => db.prepare('SELECT 1 FROM lancamentos WHERE id = ?').get(id)));
}

/** Dá baixa nos meses escolhidos de cada Pix (cria o mês que ainda não existe, como em "Lançar mensalidade do mês"). */
export function lancarExtrato(itens, usuario, darBaixa) {
  if (!Array.isArray(itens) || !itens.length) throw erro(400, 'Escolha pelo menos um pagamento.');
  for (const it of itens) {
    if (!CHAVE.test(it?.chave ?? '') || !DATA.test(it.data ?? '') || !(Number(it.valor) > 0) || !Array.isArray(it.meses) || !it.meses.length || !it.meses.every((c) => COMP.test(c)) || new Set(it.meses).size !== it.meses.length)
      throw erro(400, 'Dados do pagamento inválidos.');
  }
  fazerCopia('antes');
  const quem = `Extrato Sicredi — ${usuario}`;
  let meses = 0;
  let total = 0;
  transacao(() => {
    for (const it of itens) {
      if (jaImportado(it.chave)) throw erro(409, `O Pix de ${it.nome ?? ''} em ${it.data.split('-').reverse().join('/')} já foi importado. Leia o extrato de novo.`);
      const s = db.prepare('SELECT * FROM socios WHERE id = ?').get(it.socio_id);
      if (!s) throw erro(404, 'Sócio não encontrado.');
      const ids = [];
      let soma = 0;
      for (const comp of [...it.meses].sort()) {
        let m = db.prepare('SELECT * FROM mensalidades WHERE socio_id = ? AND competencia = ?').get(s.id, comp);
        if (!m) {
          if (s.isencao || !(s.valor_mensal > 0)) throw erro(409, `${s.nome} é isento de mensalidade.`);
          db.prepare("INSERT INTO mensalidades (socio_id, competencia, valor, status) VALUES (?, ?, ?, 'pendente')").run(s.id, comp, s.valor_mensal);
          m = db.prepare('SELECT * FROM mensalidades WHERE socio_id = ? AND competencia = ?').get(s.id, comp);
        }
        if (!['pendente', 'informada'].includes(m.status)) throw erro(409, `A mensalidade ${mesBr(comp)} de ${s.nome} já está ${m.status}. Leia o extrato de novo.`);
        soma += m.valor;
        if (soma > Number(it.valor) + 0.005) throw erro(400, `Os meses escolhidos para ${s.nome} passam do valor do Pix.`);
        darBaixa(m.id, { forma: 'pix', data: it.data, usuario: quem });
        ids.push(db.prepare('SELECT lancamento_id FROM mensalidades WHERE id = ?').get(m.id).lancamento_id);
        meses++;
      }
      total += soma;
      db.prepare("INSERT OR REPLACE INTO extrato_pix (chave, data, valor, nome, socio_id, situacao, lancamentos, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, 'lancado', ?, ?, ?)")
        .run(it.chave, it.data, Number(it.valor), String(it.nome ?? '').slice(0, 60), s.id, JSON.stringify(ids), usuario, agora());
    }
  });
  return { pix: itens.length, meses, total: Math.round(total * 100) / 100 };
}

export function rotasExtrato({ adm, rota, darBaixa }) {
  adm.post('/extrato/ler', express.raw({ type: () => true, limit: '8mb' }), rota((req) => analisarExtrato(req.body)));
  adm.post('/extrato/lancar', rota((req) => lancarExtrato(req.body?.itens, req.usuario.nome, darBaixa)));
  // "Já resolvi": o Pix some da lista "Para resolver" nas próximas leituras (ex.: doação, ou baixa feita à mão).
  adm.post('/extrato/resolvido', rota((req) => {
    const { chave, data, valor, nome, socio_id, obs } = req.body ?? {};
    if (!CHAVE.test(chave ?? '') || !DATA.test(data ?? '') || !(Number(valor) > 0)) throw erro(400, 'Dados inválidos.');
    if (jaImportado(chave)) throw erro(409, 'Este Pix já está registrado.');
    db.prepare("INSERT OR REPLACE INTO extrato_pix (chave, data, valor, nome, socio_id, situacao, obs, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, 'resolvido', ?, ?, ?)")
      .run(chave, data, Number(valor), String(nome ?? '').slice(0, 60), Number(socio_id) || null, String(obs ?? '').trim().slice(0, 200) || null, req.usuario.nome, agora());
  }));
  adm.post('/extrato/reabrir', rota((req) => {
    db.prepare("DELETE FROM extrato_pix WHERE chave = ? AND situacao = 'resolvido'").run(String(req.body?.chave ?? ''));
  }));
}
