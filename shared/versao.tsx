// Versão dos apps: o número vem do package.json na hora de compilar (__VERSAO__).
// Aviso de versão nova, de dois jeitos:
// - no navegador: o servidor informa a versão dele em /api/saude; se for mais nova, "Atualizar agora" recarrega a página;
// - no app instalado (iPhone/Android): recarregar não adianta, porque as telas vêm dentro do app. Aí quem diz se há
//   versão nova é a própria loja (shared/atualizacao.ts), e "Atualizar" atualiza pela Play Store ou abre a App Store.
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { urlApi } from './api';
import { ATUALIZOU_OU_DESISTIU, versaoNaLoja } from './atualizacao';

declare const __VERSAO__: string;
export const VERSAO = __VERSAO__;

/** true se a versão `a` (ex.: 1.20.0) for mais nova que `b`. */
export function maisNova(a: string, b: string) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

/** Versão da loja em que o usuário tocou "Agora não": o aviso só volta na versão seguinte. Fica no aparelho. */
const CHAVE_DISPENSADA = 'uppa-atualizacao-dispensada';
/** A loja é consultada no máximo de hora em hora (ao abrir o app, ao voltar para ele e com ele aberto). */
const INTERVALO_LOJA = 60 * 60e3;
const INTERVALO_SITE = 10 * 60e3;

type Novidade = { onde: 'site'; versao: string } | { onde: 'loja'; versao: string | null; chave: string };

function lerDispensada() {
  try {
    return localStorage.getItem(CHAVE_DISPENSADA);
  } catch {
    return null;
  }
}

// Atenção: o objeto do plugin (AppUpdate) nunca pode ser o resultado de uma promessa (`.then(m => m.AppUpdate)` ou
// `return AppUpdate` numa função async). O JavaScript procuraria um `.then` nele, e o Capacitor trata isso como
// chamada ao celular ("AppUpdate.then() is not implemented"). Por isso cada função faz o próprio `await import`.
async function consultarLoja() {
  const { AppUpdate } = await import('@capawesome/capacitor-app-update');
  return AppUpdate.getAppUpdateInfo({ country: 'br' });
}

/** Android: atualiza pela Play Store por cima do app; se não der, abre a página da loja. iPhone: abre a App Store. */
async function abrirAtualizacao(appleId: string) {
  const { AppUpdate } = await import('@capawesome/capacitor-app-update');
  if (Capacitor.getPlatform() === 'android') {
    // Jeito oficial do Google: a Play Store atualiza por cima do app e ele reinicia já na versão nova.
    const r = await AppUpdate.performImmediateUpdate().catch(() => null);
    if (r && ATUALIZOU_OU_DESISTIU.includes(r.code)) return;
    await AppUpdate.openAppStore();
  } else {
    // A Apple não atualiza por dentro do app: abre a página dele na App Store, com o botão Atualizar.
    await AppUpdate.openAppStore({ appId: appleId });
  }
}

/** `appleId`: o número do app na App Store (shared/lojas.js), para o botão "Atualizar" no iPhone. */
export function AvisoNovaVersao({ appleId }: { appleId: string }) {
  const [nova, setNova] = useState<Novidade | null>(null);
  const [abrindo, setAbrindo] = useState(false);

  useEffect(() => {
    let ultimaLoja = 0;
    const conferir = () => {
      // Decidido a cada consulta (e não uma vez só) porque o app instalado e o site usam o mesmo código.
      if (Capacitor.isNativePlatform()) {
        if (Date.now() - ultimaLoja < INTERVALO_LOJA) return;
        ultimaLoja = Date.now();
        consultarLoja()
          .then((info) => {
            const v = versaoNaLoja(info, lerDispensada());
            setNova(v && { onde: 'loja', ...v });
          })
          // App instalado fora da loja, sem internet ou loja sem resposta: fica sem aviso.
          .catch(() => {});
        return;
      }
      fetch(urlApi('/api/saude'), { cache: 'no-store' })
        .then((r) => r.json())
        .then((r: { versao?: string }) => r.versao && maisNova(r.versao, VERSAO) && setNova({ onde: 'site', versao: r.versao }))
        .catch(() => {});
    };
    conferir();
    const t = setInterval(conferir, INTERVALO_SITE);
    const voltou = () => document.visibilityState === 'visible' && conferir();
    document.addEventListener('visibilitychange', voltou);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', voltou);
    };
  }, []);

  if (!nova) return null;

  if (nova.onde === 'site') {
    return (
      <div className="nova-versao" role="status">
        <span className="sp">
          Saiu a versão <b>{nova.versao}</b> do app.
        </span>
        <button className="btn sm" onClick={() => location.reload()}>
          Atualizar agora
        </button>
      </div>
    );
  }

  const dispensar = () => {
    try {
      localStorage.setItem(CHAVE_DISPENSADA, nova.chave);
    } catch {
      /* sem espaço no aparelho: o aviso volta na próxima consulta */
    }
    setNova(null);
  };

  const atualizar = async () => {
    setAbrindo(true);
    try {
      await abrirAtualizacao(appleId);
    } catch {
      /* loja indisponível: o aviso continua para tentar de novo */
    } finally {
      setAbrindo(false);
    }
  };

  return (
    <div className="nova-versao" role="status">
      <span className="sp">{nova.versao ? <>Saiu a versão <b>{nova.versao}</b> do app.</> : 'Tem versão nova do app na loja.'}</span>
      <button className="btn ghost sm" onClick={dispensar}>
        Agora não
      </button>
      <button className="btn sm" onClick={atualizar} disabled={abrindo}>
        Atualizar
      </button>
    </div>
  );
}
