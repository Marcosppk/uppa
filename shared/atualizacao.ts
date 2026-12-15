// Versão nova na loja, para o app instalado (Android e iPhone). A resposta vem da própria Play Store ou App Store
// (plugin @capawesome/capacitor-app-update), e não da versão do servidor: o servidor muda de versão até quando a
// mudança é só no site, e aí a loja não teria nada novo para baixar.
// Sem dependências, para poder ser testado direto no Node.

/** O que o plugin responde e que importa aqui (AppUpdateInfo). */
export interface InfoDaLoja {
  updateAvailability: number;
  availableVersionName?: string;
  availableVersionCode?: string;
}

/** AppUpdateAvailability do plugin: 2 = tem versão nova; 3 = atualização começada e não terminada (Android). */
const DISPONIVEL = 2;
const EM_ANDAMENTO = 3;

/** Resultados de performImmediateUpdate (AppUpdateResultCode) em que não vale abrir a loja: aceitou ou desistiu. */
export const ATUALIZOU_OU_DESISTIU = [0, 1];

/**
 * versionCode do Android de volta ao nome da versão: 1230004 vira 1.23.0.
 * Segue a conta de scripts/preparar-android.mjs: ((maior*100 + menor)*100 + correção)*100 + compilação.
 */
export function nomeDoVersionCode(codigo?: string): string | null {
  const n = Number(codigo);
  if (!Number.isInteger(n) || n < 1000000) return null;
  const semCompilacao = Math.floor(n / 100);
  const correcao = semCompilacao % 100;
  const menor = Math.floor(semCompilacao / 100) % 100;
  const maior = Math.floor(semCompilacao / 10000);
  return `${maior}.${menor}.${correcao}`;
}

/**
 * A versão nova que a loja oferece, ou null se não há nenhuma ou se o usuário já tocou em "Agora não" nela.
 * `chave` identifica a versão para lembrar o "Agora não"; `versao` é o nome para mostrar (null se a loja não disse).
 */
export function versaoNaLoja(info: InfoDaLoja, dispensada: string | null): { versao: string | null; chave: string } | null {
  if (info.updateAvailability !== DISPONIVEL && info.updateAvailability !== EM_ANDAMENTO) return null;
  const versao = info.availableVersionName || nomeDoVersionCode(info.availableVersionCode);
  const chave = versao || info.availableVersionCode || 'nova';
  return chave === dispensada ? null : { versao, chave };
}
