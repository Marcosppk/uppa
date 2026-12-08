# Gera o .aab assinado de um app da UPPA neste PC, sem a Codemagic.
# Uso, no PowerShell, na pasta do projeto:
#   powershell -ExecutionPolicy Bypass -File scripts\gerar-aab-local.ps1 associados
#   powershell -ExecutionPolicy Bypass -File scripts\gerar-aab-local.ps1 financeiro
# O script pede a senha da chave de envio (Documentos\uppa-upload.jks). A senha fica só na memória deste script.
# O .aab sai em Desktop\UPPA Android.
#
# Detalhes deste PC que o script contorna:
#  - o caminho do projeto tem acento ("Sócio") e o Android não aceita: a pasta é mapeada como unidade U: durante a compilação;
#  - a pasta temporária do Windows tem um caminho que o Java não consegue usar: usa C:\gtest;
#  - o Java do Android Studio é o 25, novo demais: usa o Java 21 em %USERPROFILE%\.jdks.
param([Parameter(Mandatory)][ValidateSet('associados', 'financeiro')][string]$app)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$jdk = Get-ChildItem "$env:USERPROFILE\.jdks" -Directory -Filter 'jdk-21*' | Select-Object -First 1
if (-not $jdk) { throw 'Java 21 não encontrado em %USERPROFILE%\.jdks' }
$chave = "$env:USERPROFILE\Documents\uppa-upload.jks"
if (-not (Test-Path $chave)) { throw "Chave de envio não encontrada: $chave" }
# Sem o arquivo do Firebase o app não recebe notificações: a versão da loja não sai sem ele (veja NOTIFICACOES.md).
if (-not (Test-Path (Join-Path $raiz 'assets\android\google-services.json'))) { throw 'Falta assets\android\google-services.json (Firebase). Veja NOTIFICACOES.md.' }

$segura = Read-Host 'Senha da chave de envio (uppa-upload.jks)' -AsSecureString
$senha = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura))

New-Item -ItemType Directory -Force C:\gtest | Out-Null
$env:TMP = 'C:\gtest'; $env:TEMP = 'C:\gtest'; $env:JAVA_TOOL_OPTIONS = '-Djava.io.tmpdir=C:/gtest'
$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:VITE_API_URL = 'https://uppa.concordy.dev.br'
$env:VITE_PUBLIC_URL = 'https://uppa.concordy.dev.br/associados'
$env:CM_KEYSTORE_PATH = $chave; $env:CM_KEY_ALIAS = 'uppa'
$env:CM_KEYSTORE_PASSWORD = $senha; $env:CM_KEY_PASSWORD = $senha

Push-Location $raiz
try {
  npm run "build:$app"
  if ($LASTEXITCODE) { throw 'Falha ao compilar o app web' }
  # Projeto Android recriado do zero, para a assinatura entrar sempre do mesmo jeito.
  Remove-Item -Recurse -Force "apps\$app\android" -ErrorAction SilentlyContinue
  node scripts/preparar-android.mjs $app
  if ($LASTEXITCODE) { throw 'Falha ao preparar o projeto Android' }
  if (Test-Path U:\) { subst U: /d | Out-Null }
  subst U: $raiz
  Push-Location "U:\apps\$app\android"
  try {
    .\gradlew.bat bundleRelease --no-daemon -q
    if ($LASTEXITCODE) { throw 'Falha ao gerar o .aab' }
  } finally { Pop-Location }
  $saida = Join-Path ([Environment]::GetFolderPath('Desktop')) 'UPPA Android'
  New-Item -ItemType Directory -Force $saida | Out-Null
  $versao = (Get-Content package.json | ConvertFrom-Json).version
  $destino = Join-Path $saida "uppa-$app-$versao.aab"
  Copy-Item "apps\$app\android\app\build\outputs\bundle\release\app-release.aab" $destino -Force
  Write-Host "Pronto: $destino" -ForegroundColor Green
} finally {
  Pop-Location
  subst U: /d 2>$null | Out-Null
  Remove-Item Env:CM_KEYSTORE_PASSWORD, Env:CM_KEY_PASSWORD -ErrorAction SilentlyContinue
}
