// Versão dos apps: o número vem do package.json na hora de compilar (__VERSAO__) e o servidor informa a dele em /api/saude.
// Quando o servidor já está numa versão mais nova do que a do app aberto, aparece o aviso para atualizar.
// Só no navegador: no app da loja (iPhone/Android) recarregar não traz a versão nova; ela chega pela App Store ou Play Store.
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { urlApi } from './api';

declare const __VERSAO__: string;
export const VERSAO = __VERSAO__;

/** true se a versão `a` (ex.: 1.20.0) for mais nova que `b`. */
export function maisNova(a: string, b: string) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

export function AvisoNovaVersao() {
  const [nova, setNova] = useState<string | null>(null);
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const conferir = () =>
      fetch(urlApi('/api/saude'), { cache: 'no-store' })
        .then((r) => r.json())
        .then((r: { versao?: string }) => r.versao && maisNova(r.versao, VERSAO) && setNova(r.versao))
        .catch(() => {});
    conferir();
    const t = setInterval(conferir, 10 * 60e3);
    const voltou = () => document.visibilityState === 'visible' && conferir();
    document.addEventListener('visibilitychange', voltou);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', voltou);
    };
  }, []);
  if (!nova) return null;
  return (
    <div className="nova-versao" role="status">
      <span className="sp">
        Saiu a versão <b>{nova}</b> do app.
      </span>
      <button className="btn sm" onClick={() => location.reload()}>
        Atualizar agora
      </button>
    </div>
  );
}
