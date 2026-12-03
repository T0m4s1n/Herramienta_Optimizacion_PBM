<#
.SYNOPSIS
  Copia los secretos de un archivo .env local a Secrets Manager (wordy/prod/app y,
  si viene SOURCE_DATABASE_URL, wordy/prod/db-import). Solo toca las claves
  conocidas; el resto del archivo se ignora. Los valores nunca se imprimen.

.EXAMPLE
  .\infra\aws\scripts\set-app-secrets.ps1 -EnvFile backend\.env.production
#>
param(
  [Parameter(Mandatory = $true)][string]$EnvFile,
  [string]$Region = "us-east-1",
  [string]$AwsProfile = "",
  [string]$ProjectName = "wordy",
  [string]$EnvName = "prod"
)

$ErrorActionPreference = "Stop"
$awsArgs = @("--region", $Region)
if ($AwsProfile) { $awsArgs += @("--profile", $AwsProfile) }

$appKeys = @("SECRET_KEY", "AI_API_KEY", "GOOGLE_OAUTH_CLIENT_SECRET", "GITHUB_OAUTH_CLIENT_SECRET", "SEMANTIC_SCHOLAR_API_KEY")
$importKeys = @("SOURCE_DATABASE_URL")

if (-not (Test-Path $EnvFile)) { throw "No existe $EnvFile" }
$values = @{}
foreach ($line in Get-Content $EnvFile -Encoding UTF8) {
  if ($line -match '^\s*(#|$)') { continue }
  if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$') {
    $v = $Matches[2]
    if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) {
      $v = $v.Substring(1, $v.Length - 2)
    }
    $values[$Matches[1]] = $v
  }
}

function Update-Secret([string]$secretId, [string[]]$keys) {
  $found = $keys | Where-Object { $values.ContainsKey($_) }
  if (-not $found) { Write-Host "  $secretId sin cambios (no hay claves en el archivo)"; return }

  $current = aws secretsmanager get-secret-value @awsArgs --secret-id $secretId --query SecretString --output text | ConvertFrom-Json
  $merged = [ordered]@{}
  foreach ($p in $current.PSObject.Properties) { $merged[$p.Name] = $p.Value }
  foreach ($k in $found) { $merged[$k] = $values[$k] }

  $tmp = New-TemporaryFile
  try {
    # Archivo temporal para que los valores no aparezcan en la linea de comandos.
    [IO.File]::WriteAllText($tmp, ($merged | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
    aws secretsmanager put-secret-value @awsArgs --secret-id $secretId --secret-string "file://$tmp" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Fallo put-secret-value en $secretId" }
  } finally { Remove-Item $tmp -Force }
  Write-Host ("  {0}: actualizadas {1}" -f $secretId, ($found -join ", ")) -ForegroundColor Green
}

Update-Secret "$ProjectName/$EnvName/app" $appKeys
Update-Secret "$ProjectName/$EnvName/db-import" $importKeys
Write-Host "Listo. Las tareas ECS leen los secretos al arrancar: redespliega (o fuerza un nuevo deployment) para aplicarlos."
