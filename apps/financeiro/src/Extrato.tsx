// Mensalidades → Importar extrato do Sicredi (1.21.0): lê o PDF do extrato, acha o sócio de cada Pix pelo CPF
// e propõe a baixa (regras em server/extrato.mjs). Nada é gravado até a confirmação.
import { useEffect, useState } from 'react';
import { Carregando, Icone, useAcao, useToast } from '@shared/ui';
import { dataBr, dinheiro, mesCurto } from '@shared/formato';
import { api } from './api';

type Mes = { competencia: string; valor: number; novo: boolean };
type Item = {
  chave: string;
  data: string;
  nome: string;
  valor: number;
  documento: 'CPF' | 'CNPJ';
  situacao: 'lancar' | 'resolver' | 'feito';
  socio: { id: number; matricula: number | null; nome: string } | null;
  como?: string;
  motivo?: string;
  feito?: string;
  resolvido?: boolean;
  meses?: Mes[];
  avisos?: string[];
  marcado?: boolean;
};
type Leitura = {
  conta: { associado: string; cooperativa: string; conta: string };
  periodo: { de: string; ate: string } | null;
  itens: Item[];
  outras: { data: string; descricao: string; valor: number }[];
};

// A leitura fica guardada enquanto o app está aberto: abrir a ficha de um sócio e voltar não perde nada.
let guardado: { arquivo: File; leitura: Leitura; marcados: string[] } | null = null;

/** "jun/26 a set/26, nov/26" — meses seguidos viram uma faixa. */
function faixas(meses: Mes[]) {
  const c = meses.map((m) => m.competencia).sort();
  const partes: string[] = [];
  for (let i = 0; i < c.length; ) {
    let j = i;
    const seguinte = (a: string, b: string) => {
      const [x, y] = a.split('-').map(Number);
      return (y === 12 ? `${x + 1}-01` : `${x}-${String(y + 1).padStart(2, '0')}`) === b;
    };
    while (j + 1 < c.length && seguinte(c[j], c[j + 1])) j++;
    partes.push(j - i >= 2 ? `${mesCurto(c[i])} a ${mesCurto(c[j])}` : c.slice(i, j + 1).map(mesCurto).join(', '));
    i = j + 1;
  }
  return partes.join(', ');
}

const soma = (l: Item[]) => l.reduce((t, i) => t + (i.meses ? i.meses.reduce((s, m) => s + m.valor, 0) : i.valor), 0);

export function Extrato() {
  const [arquivo, setArquivo] = useState<File | null>(guardado?.arquivo ?? null);
  const [leitura, setLeitura] = useState<Leitura | null>(guardado?.leitura ?? null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set(guardado?.marcados ?? []));
  const { ocupado, rodar } = useAcao();
  const toast = useToast();

  useEffect(() => {
    guardado = arquivo && leitura ? { arquivo, leitura, marcados: [...marcados] } : null;
  }, [arquivo, leitura, marcados]);

  const analisar = async (f: File) => {
    const r = await api.post<Leitura>('/admin/extrato/ler', f);
    setArquivo(f);
    setLeitura(r);
    setMarcados(new Set(r.itens.filter((i) => i.situacao === 'lancar' && i.marcado).map((i) => i.chave)));
  };

  const lancar = leitura?.itens.filter((i) => i.situacao === 'lancar') ?? [];
  const resolver = leitura?.itens.filter((i) => i.situacao === 'resolver') ?? [];
  const feitos = leitura?.itens.filter((i) => i.situacao === 'feito') ?? [];
  const escolhidos = lancar.filter((i) => marcados.has(i.chave));
  const total = soma(escolhidos);

  const confirmar = () => {
    const n = escolhidos.length;
    if (!n || !arquivo) return;
    if (!confirm(`Lançar ${n} ${n === 1 ? 'pagamento' : 'pagamentos'} (${dinheiro(total)})? As mensalidades ficam pagas e as receitas entram no Caixa na data de cada Pix.`)) return;
    void rodar(async () => {
      const r = await api.post<{ pix: number; meses: number; total: number }>('/admin/extrato/lancar', {
        itens: escolhidos.map((i) => ({ chave: i.chave, data: i.data, valor: i.valor, nome: i.nome, socio_id: i.socio!.id, meses: i.meses!.map((m) => m.competencia) })),
      });
      toast(`${r.meses} ${r.meses === 1 ? 'mensalidade paga' : 'mensalidades pagas'}, ${dinheiro(r.total)} no Caixa.`);
      await analisar(arquivo);
    });
  };

  const marcarResolvido = (i: Item) => {
    const obs = prompt('Marcar como resolvido. O que foi feito com este Pix? (opcional, ex.: doação lançada no Caixa)', '');
    if (obs === null || !arquivo) return;
    void rodar(async () => {
      await api.post('/admin/extrato/resolvido', { chave: i.chave, data: i.data, valor: i.valor, nome: i.nome, socio_id: i.socio?.id, obs });
      await analisar(arquivo);
    }, 'Marcado como resolvido.');
  };

  const reabrir = (i: Item) => {
    if (!arquivo) return;
    void rodar(async () => {
      await api.post('/admin/extrato/reabrir', { chave: i.chave });
      await analisar(arquivo);
    }, 'O Pix voltou para "Para resolver".');
  };

  const alternar = (chave: string) => {
    const n = new Set(marcados);
    if (n.has(chave)) n.delete(chave);
    else n.add(chave);
    setMarcados(n);
  };

  return (
    <>
      <div className="topo">
        <a className="btn ghost sm" href="#/mensalidades" aria-label="Voltar para Mensalidades">
          <Icone nome="voltar" />
        </a>
        <h1>Importar extrato do Sicredi</h1>
      </div>

      <div className="card stack" style={{ marginBottom: 12 }}>
        <p style={{ margin: 0 }}>
          No internet banking ou no app do Sicredi, baixe o <b>extrato da conta em PDF</b> (o mês inteiro ou só alguns dias) e escolha o arquivo aqui. O sistema acha o sócio de cada Pix pelo CPF de quem pagou e
          propõe a baixa. <b>Nada é gravado até você confirmar.</b>
        </p>
        <p className="muted small" style={{ margin: 0 }}>
          Regras: o Pix paga os meses terminando no mês em que foi feito (R$ 40 com mensalidade de R$ 10 = 4 meses); mês já pago é pulado; o que passar do último mês pago da planilha antiga vai para os meses
          seguintes. Pode ler o mesmo extrato de novo: o que já foi lançado não entra duas vezes.
        </p>
        <div className="row">
          <label className={`btn ${leitura ? 'sec' : ''}`} aria-disabled={ocupado}>
            <Icone nome="enviar" /> {leitura ? 'Ler outro extrato' : 'Escolher o PDF do extrato'}
            <input
              type="file"
              accept="application/pdf,.pdf"
              hidden
              disabled={ocupado}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void rodar(() => analisar(f));
              }}
            />
          </label>
          {arquivo && <span className="muted small">{arquivo.name}</span>}
        </div>
        {ocupado && <Carregando />}
      </div>

      {leitura && (
        <>
          <p className="muted small">
            Conta {leitura.conta.conta || '—'} (cooperativa {leitura.conta.cooperativa || '—'})
            {leitura.periodo ? ` · ${dataBr(leitura.periodo.de)} a ${dataBr(leitura.periodo.ate)}` : ''} · {leitura.itens.length} Pix recebidos, {dinheiro(leitura.itens.reduce((t, i) => t + i.valor, 0))}
          </p>
          <div className="grid-cards" style={{ marginBottom: 12 }}>
            <div className="card stat">
              <span className="l">Para lançar</span>
              <span className="v">{lancar.length}</span>
            </div>
            <div className="card stat">
              <span className="l">Já no sistema</span>
              <span className="v" style={{ color: 'var(--ok)' }}>
                {feitos.length}
              </span>
            </div>
            <div className="card stat">
              <span className="l">Para resolver à mão</span>
              <span className="v" style={{ color: resolver.length ? 'var(--warn)' : undefined }}>
                {resolver.length}
              </span>
            </div>
          </div>

          <div className="card stack" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Para lançar</h2>
            {lancar.length === 0 ? (
              <div className="empty">Nada novo para lançar neste extrato.</div>
            ) : (
              <>
                <p className="muted small" style={{ margin: 0 }}>
                  Confira e desmarque o que não for mensalidade. Os itens com aviso vêm desmarcados.
                </p>
                <ul className="list">
                  {lancar.map((i) => (
                    <li key={i.chave} style={{ alignItems: 'flex-start' }}>
                      <label className="check sp">
                        <input type="checkbox" checked={marcados.has(i.chave)} onChange={() => alternar(i.chave)} />
                        <span className="stack" style={{ gap: 4 }}>
                          <span>
                            <b>{i.socio!.nome}</b>
                            {i.socio!.matricula ? <span className="muted small"> · mat. {i.socio!.matricula}</span> : null}
                          </span>
                          <span className="muted small">
                            Pix de {i.nome} em {dataBr(i.data)} · <span className="num">{dinheiro(i.valor)}</span> · achado pelo {i.como}
                          </span>
                          <span className="small">
                            Paga {i.meses!.length === 1 ? 'o mês' : `${i.meses!.length} meses`}: <b>{faixas(i.meses!)}</b>
                          </span>
                          {i.avisos!.map((a) => (
                            <span key={a} className="alert warn small">
                              {a}
                            </span>
                          ))}
                        </span>
                      </label>
                      <a className="btn ghost sm" href={`#/socios/${i.socio!.id}`}>
                        Ficha
                      </a>
                    </li>
                  ))}
                </ul>
                <div className="acoes">
                  <button className="btn ok" disabled={ocupado || !escolhidos.length} onClick={confirmar}>
                    <Icone nome="check" /> Lançar {escolhidos.length} {escolhidos.length === 1 ? 'pagamento' : 'pagamentos'} · {dinheiro(total)}
                  </button>
                </div>
              </>
            )}
          </div>

          {resolver.length > 0 && (
            <div className="card stack" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>Para resolver à mão</h2>
              <p className="muted small" style={{ margin: 0 }}>
                O sistema não conseguiu decidir sozinho. Resolva pela ficha do sócio (Receber, ou Lançar mensalidade do mês) ou no Caixa, e depois toque em “Já resolvi” para o Pix sair desta lista.
              </p>
              <ul className="list">
                {resolver.map((i) => (
                  <li key={i.chave} style={{ alignItems: 'flex-start' }}>
                    <div className="sp stack" style={{ gap: 4 }}>
                      <span>
                        <b>{i.nome}</b> <span className="muted small">({i.documento})</span>
                      </span>
                      <span className="muted small">
                        {dataBr(i.data)} · <span className="num">{dinheiro(i.valor)}</span>
                        {i.socio ? ` · ${i.socio.nome}${i.socio.matricula ? ` (mat. ${i.socio.matricula})` : ''}` : ''}
                      </span>
                      <span className="small">{i.motivo}</span>
                    </div>
                    <div className="acoes">
                      {i.socio && (
                        <a className="btn ghost sm" href={`#/socios/${i.socio.id}`}>
                          Ficha
                        </a>
                      )}
                      <button className="btn sec sm" disabled={ocupado} onClick={() => marcarResolvido(i)}>
                        Já resolvi
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {feitos.length > 0 && (
            <details className="card" style={{ marginBottom: 12 }}>
              <summary>
                <b>Já no sistema ({feitos.length})</b> <span className="muted small">— não entram de novo</span>
              </summary>
              <ul className="list">
                {feitos.map((i) => (
                  <li key={i.chave}>
                    <div className="sp">
                      <span>
                        {dataBr(i.data)} · {i.nome} · <span className="num">{dinheiro(i.valor)}</span>
                        {i.socio ? <span className="muted"> → {i.socio.nome}</span> : null}
                      </span>
                      <div className="muted small">{i.feito}</div>
                    </div>
                    {i.resolvido && (
                      <button className="btn ghost sm" disabled={ocupado} onClick={() => reabrir(i)}>
                        Reabrir
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {leitura.outras.length > 0 && (
            <div className="card stack">
              <h2 style={{ margin: 0 }}>Outras entradas</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Não são Pix e não entram nas mensalidades. Se for doação ou outra receita, lance no Caixa.
              </p>
              <ul className="list">
                {leitura.outras.map((o, n) => (
                  <li key={n}>
                    <span className="sp">
                      {dataBr(o.data)} · {o.descricao}
                    </span>
                    <span className="num">{dinheiro(o.valor)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}
