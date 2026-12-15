// Convite para avaliar o UPPA Associados na loja. Só no app instalado: no navegador não há o que avaliar.
// - Android: a tela "Avalie o UPPA Associados" (Avaliacao.tsx), depois de 3 dias de uso.
// - iPhone: no mesmo momento, o pedido de estrelas da própria Apple. A regra 5.6.1 da App Store não aceita
//   janela própria pedindo avaliação, e quem decide se o pedido aparece é o iPhone (no máximo 3 vezes por ano).
// O que já aconteceu fica guardado no aparelho.
import { Capacitor } from '@capacitor/core';
import { hojeIso } from '@shared/formato';

const CHAVE = 'uppa-avaliacao';
/** Dias diferentes de uso antes do primeiro convite. */
const DIAS_DE_USO = 3;
/** "Agora não": convida de novo depois deste tanto de dias. */
const ADIAR_DIAS = 30;
/** iPhone: intervalo entre um pedido e o próximo (a Apple já limita a 3 por ano). */
const INTERVALO_APPLE = 120;

interface Estado {
  /** Dias (AAAA-MM-DD) em que o app foi aberto com o sócio conectado, até juntar os 3. */
  dias: string[];
  /** Foi avaliar ou disse que já avaliou: não convida mais. */
  feito?: boolean;
  /** Não convida antes deste dia (AAAA-MM-DD). */
  voltar?: string;
}

function ler(): Estado {
  try {
    const e = JSON.parse(localStorage.getItem(CHAVE) ?? '');
    if (e && Array.isArray(e.dias)) return e;
  } catch {
    /* nada guardado ainda */
  }
  return { dias: [] };
}

function gravar(e: Estado) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(e));
  } catch {
    /* sem espaço no aparelho: convida de novo depois, sem problema */
  }
}

const daquiA = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('sv-SE');
};

/** Loja de onde veio o app instalado; null no navegador. */
export function lojaDoApp(): 'android' | 'ios' | null {
  const p = Capacitor.getPlatform();
  return p === 'android' || p === 'ios' ? p : null;
}

/** Conta o dia de hoje como dia de uso (chamado quando o sócio entra no app). */
export function registrarDiaDeUso() {
  const e = ler();
  const hoje = hojeIso();
  if (e.feito || e.dias.length >= DIAS_DE_USO || e.dias.includes(hoje)) return;
  gravar({ ...e, dias: [...e.dias, hoje] });
}

/** Já é hora de convidar? */
export function horaDoConvite() {
  if (!lojaDoApp()) return false;
  const e = ler();
  return !e.feito && e.dias.length >= DIAS_DE_USO && (!e.voltar || hojeIso() >= e.voltar);
}

/** "Agora não" (ou fechou a tela): convida de novo daqui a 30 dias. */
export const adiarConvite = (dias = ADIAR_DIAS) => gravar({ ...ler(), voltar: daquiA(dias) });

/** Foi avaliar ou já tinha avaliado: não convida mais. */
export const conviteFeito = () => gravar({ ...ler(), feito: true });

/** iPhone: pede as estrelas pela própria Apple. Não dá para saber se apareceu; o próximo pedido fica para daqui a 120 dias. */
export async function pedirEstrelasApple() {
  adiarConvite(INTERVALO_APPLE);
  try {
    const { InAppReview } = await import('@capacitor-community/in-app-review');
    await InAppReview.requestReview();
  } catch {
    /* o iPhone não mostrou: fica para o próximo pedido */
  }
}
