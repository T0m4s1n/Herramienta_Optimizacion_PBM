<#
.SYNOPSIS
  Despliega (una vez) el stack base de Wordy en AWS: ECR, secretos, OIDC de GitHub
  y los roles del pipeline. Despues de esto, todo lo demas lo hace GitHub Actions.

.EXAMPLE
  .\infra\aws\scripts\bootstrap.ps1
  .\infra\aws\scripts\bootstrap.ps1 -Region us-east-1 -GitHubOwner T0m4s1n -ConfigureGitHub
#>
param(
  [string]$Region = "us-east-1",
  [string]$AwsProfile = "",
  [string]$ProjectName = "wordy",
  [string]$EnvName = "prod",
  [string]$GitHubOwner = "T0m4s1n",
  [string]$GitHubRepo = "Herramienta_Optimizacion_PBM",
  [string]$GitHubEnvironment = "production",
  [string]$ApiBase = "https://api.wordy.lat",
  # Ademas de imprimirlas, crea las variables del environment de GitHub con `gh`.
  [switch]$ConfigureGitHub
)

$ErrorActionPreference = "Stop"
$template = Join-Path $PSScriptRoot "..\cloudformation\bootstrap.yaml"
$stack = "$ProjectName-$EnvName-bootstrap"
$awsArgs = @("--region", $Region)
if ($AwsProfile) { $awsArgs += @("--profile", $AwsProfile) }

Write-Host "Cuenta AWS:" -ForegroundColor Cyan
aws sts get-caller-identity @awsArgs --output table
if ($LASTEXITCODE -ne 0) { throw "Credenciales AWS invalidas. Ejecuta 'aws configure' o 'aws sso login'." }

# Solo puede existir un proveedor OIDC de GitHub por cuenta.
$accountId = aws sts get-caller-identity @awsArgs --query Account --output text
$oidcArn = "arn:aws:iam::${accountId}:oidc-provider/token.actions.githubusercontent.com"
$createOidc = "true"
# En Windows PowerShell 5.1, stderr de un exe + EAP=Stop lanza excepcion: se relaja aqui.
$ErrorActionPreference = "Continue"
$existingStackOidc = aws cloudformation describe-stack-resources @awsArgs --stack-name $stack `
  --logical-resource-id GitHubOidcProvider --query "StackResources[0].PhysicalResourceId" --output text 2>$null
aws iam get-open-id-connect-provider --open-id-connect-provider-arn $oidcArn @awsArgs 2>$null | Out-Null
$oidcExists = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = "Stop"
if ($oidcExists -and -not $existingStackOidc) {
  Write-Host "El proveedor OIDC de GitHub ya existe en la cuenta: se reutiliza." -ForegroundColor Yellow
  $createOidc = "false"
}

Write-Host "Desplegando $stack en $Region..." -ForegroundColor Cyan
aws cloudformation deploy @awsArgs `
  --stack-name $stack `
  --template-file $template `
  --capabilities CAPABILITY_NAMED_IAM `
  --no-fail-on-empty-changeset `
  --tags Project=$ProjectName Environment=$EnvName ManagedBy=manual `
  --parameter-overrides `
    ProjectName=$ProjectName EnvName=$EnvName `
    GitHubOwner=$GitHubOwner GitHubRepo=$GitHubRepo GitHubEnvironment=$GitHubEnvironment `
    CreateGitHubOidcProvider=$createOidc
if ($LASTEXITCODE -ne 0) { throw "Fallo el despliegue de $stack" }

$outputs = aws cloudformation describe-stacks @awsArgs --stack-name $stack --query "Stacks[0].Outputs" --output json | ConvertFrom-Json
$o = @{}; foreach ($x in $outputs) { $o[$x.OutputKey] = $x.OutputValue }

$vars = [ordered]@{
  AWS_REGION                 = $Region
  AWS_DEPLOY_ROLE_ARN        = $o.GitHubDeployRoleArn
  AWS_CFN_EXECUTION_ROLE_ARN = $o.CloudFormationExecutionRoleArn
  NEXT_PUBLIC_PBM_API_BASE   = $ApiBase
}

Write-Host "`nVariables de REPO para GitHub -> Settings -> Secrets and variables -> Actions -> Variables:" -ForegroundColor Green
$vars.GetEnumerator() | ForEach-Object { "  {0} = {1}" -f $_.Key, $_.Value }

# Requiere permisos de admin en el repo (crear variables y environments).
if ($ConfigureGitHub) {
  $repo = "$GitHubOwner/$GitHubRepo"
  $ErrorActionPreference = "Continue"
  gh api --method PUT "repos/$repo/environments/$GitHubEnvironment" 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "No se pudo crear el environment '$GitHubEnvironment' (falta admin); GitHub lo crea solo en el primer run." -ForegroundColor Yellow
  }
  $failed = $false
  foreach ($kv in $vars.GetEnumerator()) {
    gh variable set $kv.Key --repo $repo --body $kv.Value
    if ($LASTEXITCODE -ne 0) { $failed = $true }
  }
  $ErrorActionPreference = "Stop"
  if ($failed) {
    Write-Host "No se pudieron crear las variables en ${repo}: pide a un admin que las cree (valores arriba)." -ForegroundColor Yellow
  } else {
    Write-Host "Variables creadas en $repo." -ForegroundColor Green
  }
}

Write-Host "`nSiguiente paso: cargar los secretos de la app:" -ForegroundColor Cyan
Write-Host "  .\infra\aws\scripts\set-app-secrets.ps1 -EnvFile backend\.env.production -Region $Region"
Write-Host "Secreto app:       $($o.AppSecretArn)"
Write-Host "Secreto db-import: $($o.DbImportSecretArn)"
