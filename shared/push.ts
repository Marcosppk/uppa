// Notificações no celular (push), só no app instalado (no navegador não faz nada).
// Depois de entrar no app, pede a permissão uma vez, pega o endereço de push deste aparelho e avisa o servidor.
// Tocar na notificação abre a tela certa (o servidor manda a rota, como "/mensagens").
import { Capacitor } from '@capacitor/core';
import { ir } from './ui';

export interface PushRecebido {
  titulo: string;
  texto: string;
  rota?: string;
  /** No iPhone a própria notificação já aparece por cima do app (presentationOptions): não repetir na tela. */
  jaMostrada: boolean;
}

let ouvindo = false;
let registrar: ((token: string) => void) | null = null;
let ultimoToken: string | null = null;

/** Ouvintes do plugin: ligados uma vez, logo ao abrir o app (para não perder o toque que abriu o app fechado). */
async function ouvir() {
  if (ouvindo || !Capacitor.isNativePlatform()) return;
  ouvindo = true;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.addListener('registration', (t) => {
    ultimoToken = t.value;
    registrar?.(t.value);
  });
  await PushNotifications.addListener('registrationError', (e) => console.warn('Push: não foi possível registrar o aparelho', e.error));
  // Toque na notificação (com o app aberto, em segundo plano ou fechado).
  await PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
    const rota = a.notification.data?.rota;
    if (typeof rota === 'string' && rota.startsWith('/')) ir(rota);
  });
  // Chegou com o app aberto: no Android a notificação não aparece sozinha; a tela mostra um aviso rápido.
  await PushNotifications.addListener('pushNotificationReceived', (n) => {
    const detail: PushRecebido = { titulo: n.title ?? '', texto: n.body ?? '', rota: n.data?.rota, jaMostrada: Capacitor.getPlatform() === 'ios' };
    window.dispatchEvent(new CustomEvent<PushRecebido>('uppa-push', { detail }));
  });
}
void ouvir();

/**
 * Liga o push para quem acabou de entrar. `enviar` manda o endereço do aparelho para o servidor
 * (POST /associado/aparelho ou /admin/aparelho). Erros não atrapalham o uso do app.
 */
export async function ligarPush(enviar: (dados: { token: string; plataforma: string }) => Promise<unknown>) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await ouvir();
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const plataforma = Capacitor.getPlatform();
    // No iPhone só depois de ligar o push no identificador do app na Apple (compilação com VITE_PUSH_IOS=1):
    // sem isso, a permissão seria pedida à toa.
    if (plataforma === 'ios' && import.meta.env.VITE_PUSH_IOS !== '1') return;
    registrar = (token) => void enviar({ token, plataforma }).catch(() => {});
    if (plataforma === 'android') {
      // Canal das notificações da UPPA (aparece com este nome nas configurações do Android).
      await PushNotifications.createChannel({ id: 'uppa', name: 'Avisos da UPPA', description: 'Avisos, mensagens e lembretes de mensalidade', importance: 4, visibility: 0, vibration: true });
    }
    let p = await PushNotifications.checkPermissions();
    if (p.receive === 'prompt' || p.receive === 'prompt-with-rationale') p = await PushNotifications.requestPermissions();
    if (p.receive !== 'granted') return;
    // Já registrado nesta abertura (ex.: entrou de novo com outra conta): só avisa o servidor.
    if (ultimoToken) registrar(ultimoToken);
    await PushNotifications.register();
  } catch (e) {
    console.warn('Push indisponível:', e);
  }
}

/** Ao sair da conta: o servidor já esquece o aparelho; aqui só para de reenviar o endereço. */
export function desligarPush() {
  registrar = null;
}
