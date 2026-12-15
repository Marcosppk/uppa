import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import '@shared/estilo.css';
import './app.css';
import { ToastProvider, useRota, Icone, Carregando, ir, useToast } from '@shared/ui';
import { ligarPush, desligarPush, type PushRecebido } from '@shared/push';
import { api, type Eu } from './api';
import { Boasvindas } from './Boasvindas';
// As telas de dentro do app carregam só quando abertas: a tela de entrada fica bem mais leve.
const Inicio = lazy(() => import('./Inicio').then((m) => ({ default: m.Inicio })));
const Carteirinha = lazy(() => import('./Carteirinha').then((m) => ({ default: m.Carteirinha })));
const Verificar = lazy(() => import('./Carteirinha').then((m) => ({ default: m.Verificar })));
const VerificarCracha = lazy(() => import('./Carteirinha').then((m) => ({ default: m.VerificarCracha })));
const MinhasMensalidades = lazy(() => import('./MinhasMensalidades').then((m) => ({ default: m.MinhasMensalidades })));
const MeusDados = lazy(() => import('./MeusDados').then((m) => ({ default: m.MeusDados })));
const Sala = lazy(() => import('./acolhimento/Sala').then((m) => ({ default: m.Sala })));
const Jogo = lazy(() => import('./acolhimento/Sala').then((m) => ({ default: m.Jogo })));
import { AvisoNovaVersao, VERSAO } from '@shared/versao';
import { APPLE_ID_ASSOCIADOS } from '@shared/lojas.js';
import { passosAssociados } from './tour';
// Tour do primeiro acesso e "o que há de novo": só baixados quando há algo a mostrar.
const Recepcao = lazy(() => import('@shared/Recepcao'));
import { aplicarCampanha } from '@shared/campanhas';
const Agenda = lazy(() => import('./Agenda').then((m) => ({ default: m.Agenda })));
const Mensagens = lazy(() => import('./Mensagens').then((m) => ({ default: m.Mensagens })));
import { aplicarPreferencias, PularParaConteudo } from '@shared/acessibilidade';
import { horaDoConvite, lojaDoApp, pedirEstrelasApple, registrarDiaDeUso } from './avaliar';
// Convite para avaliar o app na loja: raro, então só é baixado quando for aparecer.
const ConviteAvaliacao = lazy(() => import('./Avaliacao').then((m) => ({ default: m.ConviteAvaliacao })));

aplicarPreferencias();
// Aberto como "/associados" (sem a barra): acerta o endereço sem recarregar — os links "#/…" contam com a barra.
if (location.pathname === '/associados') history.replaceState(null, '', `/associados/${location.search}${location.hash}`);
aplicarCampanha(true);
// Já logado: busca os dados e baixa a tela inicial ao mesmo tempo, em vez de um depois do outro.
if (api.token()) {
  api.adiantar('/associado/me');
  if (!location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) {
    void import('./Inicio');
    api.adiantar('/associado/avisos');
    api.adiantar('/associado/agenda/proximos');
  }
}

const MENU = [
  { r: '/', ico: 'inicio', t: 'Início' },
  { r: '/carteirinha', ico: 'cartao', t: 'Carteirinha' },
  { r: '/mensalidades', ico: 'mensal', t: 'Mensalidades' },
  { r: '/acolhimento', ico: 'coracao', t: 'Acolhimento' },
  { r: '/dados', ico: 'perfil', t: 'Meus dados' },
];

function App() {
  const rota = useRota();
  const [logado, setLogado] = useState(!!api.token());
  const [eu, setEu] = useState<Eu | null>(null);
  const [erro, setErro] = useState('');
  const [recepcaoFeita, setRecepcaoFeita] = useState(false);
  const [refazerTour, setRefazerTour] = useState(false);
  // "Fazer o tour do app de novo" (Meus dados → Sobre o app).
  useEffect(() => {
    const tour = () => {
      ir('/');
      setRefazerTour(true);
      setRecepcaoFeita(false);
    };
    window.addEventListener('uppa-tour', tour);
    return () => window.removeEventListener('uppa-tour', tour);
  }, []);

  const carregar = useCallback(() => {
    setErro('');
    return api
      .get<Eu>('/associado/me')
      .then((e) => {
        aplicarCampanha(e.associacao.campanhas);
        setEu(e);
      })
      .catch((e) => {
        // Sessão do primeiro acesso sem a senha trocada, ou acesso vencido (a busca adiantada pode
        // responder antes de a tela estar ouvindo o "uppa-sair"): volta para o login.
        if (e.status === 403 || e.status === 401) {
          api.gravarToken(null);
          setLogado(false);
        } else setErro(e.message);
      });
  }, []);

  useEffect(() => {
    if (logado) carregar();
    else setEu(null);
  }, [logado, carregar]);

  // Notificações no celular (app instalado): liga depois de entrar, já com a senha própria criada.
  const conectado = !!eu;
  useEffect(() => {
    if (conectado) void ligarPush((d) => api.post('/associado/aparelho', d));
  }, [conectado]);
  // Notificação que chega com o app aberto: aviso rápido e dados atualizados (ex.: mensagens não lidas).
  const toast = useToast();
  useEffect(() => {
    const chegou = (e: Event) => {
      const { titulo, texto, jaMostrada } = (e as CustomEvent<PushRecebido>).detail;
      if (!jaMostrada) toast(texto ? `${titulo}: ${texto}` : titulo);
      if (api.token()) void carregar();
    };
    window.addEventListener('uppa-push', chegou);
    return () => window.removeEventListener('uppa-push', chegou);
  }, [toast, carregar]);

  useEffect(() => {
    const sair = () => setLogado(false);
    window.addEventListener('uppa-sair', sair);
    return () => window.removeEventListener('uppa-sair', sair);
  }, []);

  const [caminho, consulta] = rota.split('?');
  const [base, param] = caminho.split('/').filter(Boolean);

  const recepcaoAberta = !!eu && !recepcaoFeita && (refazerTour || !eu.socio.tour_visto || eu.socio.versao_vista !== VERSAO);
  // Convite para avaliar o app na loja (avaliar.ts): conta os dias de uso e, na hora certa, aparece no Início,
  // uma vez por abertura do app e sem disputar a tela com o tour, o "o que há de novo" ou os parabéns do dia.
  const [convite, setConvite] = useState<'aberto' | 'fechado' | null>(null);
  useEffect(() => {
    if (conectado) registrarDiaDeUso();
  }, [conectado]);
  const podeConvidar = !!eu && eu.socio.status === 'ativo' && !eu.comemoracoes.length && !base && !recepcaoAberta && !recepcaoFeita && convite === null;
  useEffect(() => {
    if (!podeConvidar || !horaDoConvite()) return;
    const t = setTimeout(() => {
      if (lojaDoApp() === 'ios') {
        void pedirEstrelasApple();
        setConvite('fechado');
      } else setConvite('aberto');
    }, 2500);
    return () => clearTimeout(t);
  }, [podeConvidar]);

  if (base === 'cracha')
    return (
      <Suspense fallback={<Carregando />}>
        <VerificarCracha codigo={param ?? ''} />
      </Suspense>
    );
  if (base === 'verificar')
    return (
      <Suspense fallback={<Carregando />}>
        <Verificar codigo={param ?? ''} />
      </Suspense>
    );

  const entrar = (token: string, lembrar = true) => {
    api.gravarToken(token, lembrar);
    setLogado(true);
    setEu(null);
    ir('/');
  };

  // Link de cadastro (#/inscricao?convite=...): abre direto a ficha, mesmo com alguém já logado neste aparelho.
  if (base === 'inscricao') return <Boasvindas key={rota} inicial="inscricao" convite={new URLSearchParams(consulta).get('convite') ?? undefined} aoEntrar={entrar} />;

  if (!logado) return <Boasvindas aoEntrar={entrar} />;

  const sair = async () => {
    desligarPush();
    await api.post('/associado/sair').catch(() => {});
    api.gravarToken(null);
    setLogado(false);
    ir('/');
  };

  if (!eu)
    return erro ? (
      <div className="app">
        <div className="alert bad">{erro}</div>
        <button className="btn" style={{ marginTop: 12 }} onClick={carregar}>
          Tentar de novo
        </button>
      </div>
    ) : (
      <Carregando />
    );

  // Dentro de uma atividade da sala de acolhimento a barra some, para a criança não sair sem querer.
  if (base === 'acolhimento' && param)
    return (
      <main className="app sala-jogo" id="conteudo" tabIndex={-1}>
        <Suspense fallback={<Carregando />}>
          <Jogo key={param} id={param} />
        </Suspense>
      </main>
    );

  const atual = `/${base ?? ''}`;
  let pagina;
  if (base === 'carteirinha') pagina = <Carteirinha eu={eu} />;
  else if (base === 'mensalidades') pagina = <MinhasMensalidades eu={eu} aoMudar={carregar} />;
  else if (base === 'acolhimento') pagina = <Sala />;
  else if (base === 'agenda') pagina = <Agenda />;
  else if (base === 'mensagens') pagina = <Mensagens aoLer={carregar} />;
  else if (base === 'dados') pagina = <MeusDados eu={eu} aoMudar={carregar} aoSair={sair} />;
  else pagina = <Inicio eu={eu} />;

  return (
    <>
      <PularParaConteudo />
      {convite === 'aberto' && (
        <Suspense fallback={null}>
          <ConviteAvaliacao aoFechar={() => setConvite('fechado')} />
        </Suspense>
      )}
      {recepcaoAberta && (
        <Suspense fallback={null}>
          <Recepcao
            key={String(refazerTour)}
            tourVisto={!!eu.socio.tour_visto}
            versaoVista={eu.socio.versao_vista}
            refazerTour={refazerTour}
            passos={passosAssociados(eu.socio.nome)}
            marcar={(v) => api.post('/associado/visto', v)}
            aoFim={() => {
              setRecepcaoFeita(true);
              setRefazerTour(false);
            }}
          />
        </Suspense>
      )}
      <main className="app" id="conteudo" tabIndex={-1}>
        <Suspense fallback={<Carregando />}>{pagina}</Suspense>
      </main>
      <nav className="tabbar" aria-label="Menu principal">
        {MENU.map((m) => (
          <a key={m.r} href={`#${m.r}`} aria-current={atual === m.r ? 'page' : undefined}>
            <Icone nome={m.ico} className="" />
            {m.t}
          </a>
        ))}
      </nav>
    </>
  );
}

createRoot(document.getElementById('raiz')!).render(
  <ToastProvider>
    <App />
    <AvisoNovaVersao appleId={APPLE_ID_ASSOCIADOS} />
  </ToastProvider>,
);
