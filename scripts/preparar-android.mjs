// Prepara o projeto Android (Gradle) de um dos apps para ir à Play Store.
// Uso: node scripts/preparar-android.mjs associados|financeiro
// Roda na compilação na nuvem (codemagic.yaml), depois de "npm run build:<app>". Também funciona no Windows.
// A pasta apps/<app>/android não vai para o git: é recriada aqui a cada compilação, sempre do mesmo jeito.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = process.argv[2];
if (!['associados', 'financeiro'].includes(app)) {
  console.error('Uso: node scripts/preparar-android.mjs associados|financeiro');
  process.exit(1);
}
const pastaApp = path.join(raiz, 'apps', app);
const pastaAndroid = path.join(pastaApp, 'android');
const rodar = (cmd) => execSync(cmd, { cwd: pastaApp, stdio: 'inherit' });

// 1. Projeto Android (Capacitor) e cópia do app já compilado (dist/<app>) para dentro dele.
if (!fs.existsSync(pastaAndroid)) rodar('npx cap add android');
rodar('npx cap sync android');

// 2. Ícone e telas de abertura com o logo da UPPA (geradas por scripts/gerar-imagens-android.ps1).
fs.cpSync(path.join(raiz, 'assets/android/res'), path.join(pastaAndroid, 'app/src/main/res'), { recursive: true });

// Não pedimos a permissão de câmera de propósito: sem ela, "tirar foto" num anexo abre o app de câmera do
// próprio Android, que não precisa de permissão nenhuma. O mesmo vale para gravar vídeo (sem microfone).

// 2b. Notificações no celular (push), pelo Firebase. O google-services.json (baixado no console do Firebase,
//     com os dois apps da UPPA) fica em assets/android/ ou vem na variável GOOGLE_SERVICES_JSON (texto ou base64).
//     Sem ele o app compila e funciona, só não recebe notificações.
const destinoServicos = path.join(pastaAndroid, 'app', 'google-services.json');
const arquivoServicos = path.join(raiz, 'assets/android/google-services.json');
const varServicos = process.env.GOOGLE_SERVICES_JSON?.trim();
if (fs.existsSync(arquivoServicos)) fs.copyFileSync(arquivoServicos, destinoServicos);
else if (varServicos) fs.writeFileSync(destinoServicos, varServicos.startsWith('{') ? varServicos : Buffer.from(varServicos, 'base64').toString('utf8'));
if (fs.existsSync(destinoServicos)) {
  const pacote = JSON.parse(fs.readFileSync(path.join(pastaApp, 'capacitor.config.json'), 'utf8')).appId;
  const servicos = JSON.parse(fs.readFileSync(destinoServicos, 'utf8'));
  if (!servicos.client?.some((c) => c.client_info?.android_client_info?.package_name === pacote)) {
    console.error(`google-services.json não tem o app ${pacote}: adicione-o no projeto do Firebase e baixe o arquivo de novo.`);
    process.exit(1);
  }
} else if (process.env.CM_KEYSTORE_PATH) {
  // Versão assinada (loja) sem Firebase: o app fecharia ao ligar as notificações. Não deixa sair.
  console.error('Falta o google-services.json do Firebase (assets/android/ ou GOOGLE_SERVICES_JSON). Veja NOTIFICACOES.md.');
  process.exit(1);
} else console.warn('AVISO: sem google-services.json — este app Android não recebe notificações e fecha ao entrar na conta (veja NOTIFICACOES.md). Serve só para conferir a compilação.');

// Ícone, cor e canal padrão das notificações, e a permissão de mostrar notificações (Android 13+).
const caminhoManifest = path.join(pastaAndroid, 'app/src/main/AndroidManifest.xml');
let manifest = fs.readFileSync(caminhoManifest, 'utf8');
if (!manifest.includes('default_notification_icon')) {
  manifest = manifest.replace(
    /(<application[^>]*>)/,
    `$1
        <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/ic_stat_uppa" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/uppa_notificacao" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="uppa" />`,
  );
}
if (!manifest.includes('android.permission.POST_NOTIFICATIONS'))
  manifest = manifest.replace('</manifest>', '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n</manifest>');
fs.writeFileSync(caminhoManifest, manifest);

// 3. Versão (a mesma do package.json), número da compilação e assinatura.
//    O número cresce sempre: 1.19.3 na compilação 4 da Codemagic vira 1190304 (o Google exige que só aumente).
const { version } = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8'));
const [maior, menor, correcao] = version.split('.').map(Number);
const compilacao = Number(process.env.BUILD_NUMBER || process.env.PROJECT_BUILD_NUMBER || 0) % 100;
const versionCode = ((maior * 100 + menor) * 100 + correcao) * 100 + compilacao;

const caminhoGradle = path.join(pastaAndroid, 'app', 'build.gradle');
let gradle = fs
  .readFileSync(caminhoGradle, 'utf8')
  .replace(/versionCode \d+/, `versionCode ${versionCode}`)
  .replace(/versionName "[^"]*"/, `versionName "${version}"`);

// A Codemagic (android_signing no codemagic.yaml) entrega a chave de envio nestas variáveis.
// Sem elas (num PC qualquer), o .aab sai sem assinatura e serve só para conferir se compila.
if (process.env.CM_KEYSTORE_PATH && !gradle.includes('signingConfigs')) {
  gradle = gradle
    .replace(
      /buildTypes \{/,
      `signingConfigs {
        release {
            storeFile file(System.getenv("CM_KEYSTORE_PATH"))
            storePassword System.getenv("CM_KEYSTORE_PASSWORD")
            keyAlias System.getenv("CM_KEY_ALIAS")
            keyPassword System.getenv("CM_KEY_PASSWORD")
        }
    }
    buildTypes {`,
    )
    .replace(/release \{\s*minifyEnabled false/, 'release {\n            signingConfig signingConfigs.release\n            minifyEnabled false');
}
fs.writeFileSync(caminhoGradle, gradle);

console.log(`Android pronto: ${app} versão ${version} (versionCode ${versionCode})`);
