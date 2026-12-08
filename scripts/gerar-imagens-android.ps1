# Gera os ícones e as telas de abertura do Android a partir de assets/ios/icone-1024.png.
# Uso (no Windows): powershell -File scripts\gerar-imagens-android.ps1
# O resultado fica em assets/android/res e vai para o git. O scripts/preparar-android.mjs só copia essas imagens,
# então não é preciso rodar isto de novo, a não ser que o logo mude.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$raiz = Split-Path -Parent $PSScriptRoot
$logo = [System.Drawing.Image]::FromFile((Join-Path $raiz 'assets\ios\icone-1024.png'))
$saida = Join-Path $raiz 'assets\android\res'

function Salvar([int]$largura, [int]$altura, [double]$escala, [string]$arquivo, [bool]$transparente = $false) {
  $img = New-Object System.Drawing.Bitmap $largura, $altura
  $g = [System.Drawing.Graphics]::FromImage($img)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  if ($transparente) { $g.Clear([System.Drawing.Color]::Transparent) } else { $g.Clear([System.Drawing.Color]::White) }
  # O logo (quadrado, fundo branco) fica centralizado ocupando "escala" do lado menor.
  $lado = [int][Math]::Round([Math]::Min($largura, $altura) * $escala)
  $g.DrawImage($logo, [int](($largura - $lado) / 2), [int](($altura - $lado) / 2), $lado, $lado)
  $g.Dispose()
  $destino = Join-Path $saida $arquivo
  New-Item -ItemType Directory -Force (Split-Path $destino) | Out-Null
  $img.Save($destino, [System.Drawing.Imaging.ImageFormat]::Png)
  $img.Dispose()
}

# Ícones: legado (48 dp) e frente do ícone adaptativo (108 dp; o Android mostra só os 72 dp do meio).
$densidades = @{ mdpi = 1.0; hdpi = 1.5; xhdpi = 2.0; xxhdpi = 3.0; xxxhdpi = 4.0 }
foreach ($d in $densidades.Keys) {
  $f = $densidades[$d]
  Salvar ([int](48 * $f)) ([int](48 * $f)) 1.0 "mipmap-$d\ic_launcher.png"
  Salvar ([int](48 * $f)) ([int](48 * $f)) 1.0 "mipmap-$d\ic_launcher_round.png"
  Salvar ([int](108 * $f)) ([int](108 * $f)) 0.66 "mipmap-$d\ic_launcher_foreground.png"
}

# Telas de abertura: fundo branco com o logo no meio, sem esticar (mesmos tamanhos do modelo do Capacitor).
$aberturas = @{
  'drawable' = @(480, 320)
  'drawable-land-mdpi' = @(480, 320); 'drawable-land-hdpi' = @(800, 480); 'drawable-land-xhdpi' = @(1280, 720)
  'drawable-land-xxhdpi' = @(1600, 960); 'drawable-land-xxxhdpi' = @(1920, 1280)
  'drawable-port-mdpi' = @(320, 480); 'drawable-port-hdpi' = @(480, 800); 'drawable-port-xhdpi' = @(720, 1280)
  'drawable-port-xxhdpi' = @(960, 1600); 'drawable-port-xxxhdpi' = @(1280, 1920)
}
foreach ($pasta in $aberturas.Keys) {
  $t = $aberturas[$pasta]
  Salvar $t[0] $t[1] 0.6 "$pasta\splash.png"
}
$logo.Dispose()
Write-Host "Imagens do Android geradas em $saida"
