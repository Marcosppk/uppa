# Publica no servidor da UPPA (C:\UPPA) a versão que está no package.json.
# Compila, guarda a versão em C:\UPPA\versoes\<versão> (para poder voltar depois) e ativa.
# Uso, na pasta do projeto:  powershell -ExecutionPolicy Bypass -File scripts\publicar.ps1
$ErrorActionPreference = 'Stop'
$projeto = Split-Path $PSScriptRoot -Parent
$versao = (Get-Content -LiteralPath "$projeto\package.json" -Raw | ConvertFrom-Json).version

Push-Location $projeto
try {
  # Instala o que estiver faltando (pacotes novos do package.json) antes de compilar.
  npm install --no-audit --no-fund
  if ($LASTEXITCODE) { throw 'Não foi possível instalar os pacotes; nada foi publicado.' }
  npm run build
  if ($LASTEXITCODE) { throw 'A compilação falhou; nada foi publicado.' }
} finally { Pop-Location }

$destino = "C:\UPPA\versoes\$versao"
foreach ($pasta in 'server', 'shared', 'dist') {
  robocopy "$projeto\$pasta" "$destino\$pasta" /MIR /NJH /NJS /NP /NFL /NDL | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Falha ao copiar $pasta." }
}
foreach ($arq in 'package.json', 'package-lock.json', 'LEIA-ME.md', 'CHANGELOG.md') {
  Copy-Item -LiteralPath "$projeto\$arq" -Destination $destino -Force
}
# Scripts de manutenção do servidor sempre na versão mais nova.
foreach ($arq in 'ativar-versao.ps1', 'restaurar-copia.ps1') {
  Copy-Item -LiteralPath "$PSScriptRoot\$arq" -Destination 'C:\UPPA\servico' -Force
}

& "$PSScriptRoot\ativar-versao.ps1" $versao

# Registra a publicação para a Grade Concordy Ltda acompanhar (todas as publicações deste PC ficam lá).
# Notas = itens da seção "## <versão>" do CHANGELOG.md.
try {
  $notas = @()
  $dentro = $false
  foreach ($l in [IO.File]::ReadAllLines("$projeto\CHANGELOG.md")) {
    if ($l -match '^## ') { if ($dentro) { break }; $dentro = $l -match ('^## ' + [regex]::Escape($versao) + '(\s|$)') }
    elseif ($dentro -and $l -match '^- (.+)') { $notas += $Matches[1].Trim() }
  }
  $pub = [ordered]@{
    quando = (Get-Date).ToUniversalTime().ToString('o'); app = 'UPPA Associados + Financeiro'; versao = $versao
    url = 'https://uppa.concordy.dev.br/financeiro/'; saude = 'https://uppa.concordy.dev.br/api/saude'
    pasta = $projeto; commit = "$(git -C $projeto rev-parse --short HEAD)".Trim(); notas = $notas; origem = 'projeto'
  }
  $pastaGrade = Join-Path $env:LOCALAPPDATA 'GradeConcordy'
  New-Item -ItemType Directory -Force $pastaGrade | Out-Null
  [IO.File]::AppendAllText("$pastaGrade\publicacoes.jsonl", ($pub | ConvertTo-Json -Compress) + "`n", (New-Object Text.UTF8Encoding $false))
  'Publicação registrada na Grade Concordy Ltda.'
} catch { Write-Warning "Não consegui registrar a publicação na Grade: $_" }
