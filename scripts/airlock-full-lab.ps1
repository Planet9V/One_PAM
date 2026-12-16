<#
.SYNOPSIS
    Master Turnkey Builder, Provisioner & E2E Verifier for Eigenia Airlock + All 5 OT Labs + Malcolm v26.12.0 + Ollama

.DESCRIPTION
    Single command to build, boot, wire bridges, provision PAM access across all 5 Virtual OT Labs,
    exercise every piece of equipment through Airlock's gateways, and verify live packet capture +
    RFC-5424 SIEM correlation inside Malcolm OpenSearch.

.EXAMPLE
    .\scripts\airlock-full-lab.ps1 up        # Build/start Airlock + 5 Labs + 23-container Malcolm + provision + verify
    .\scripts\airlock-full-lab.ps1 provision # Re-run 5-lab asset, Vault, L7 listener, and 6-Gate provisioning
    .\scripts\airlock-full-lab.ps1 verify    # Run live equipment access tests via Airlock & verify Malcolm OpenSearch
    .\scripts\airlock-full-lab.ps1 status    # Display Ollama, Airlock, 5 Virtual OT Labs, Bridges, and Malcolm status
    .\scripts\airlock-full-lab.ps1 down      # Stop Malcolm + all 5 Virtual OT Labs + Airlock containers
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet('up', 'provision', 'verify', 'status', 'down')]
    [string]$Action = 'status',

    [switch]$SkipVerify
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$AirlockEnv = Join-Path $RepoRoot 'docker\.env'
$MalcolmScript = Join-Path $PSScriptRoot 'airlock-malcolm.ps1'
$VerifyPy = Join-Path $PSScriptRoot 'provision_and_verify_full_lab.py'

$AirlockComposeArgs = @(
    '-p', 'airlock',
    '-f', (Join-Path $RepoRoot 'docker\docker-compose.yml'),
    '-f', (Join-Path $RepoRoot 'docker\docker-compose.lab.yml'),
    '-f', (Join-Path $RepoRoot 'docker\docker-compose.labs-multi-sector.yml'),
    '-f', (Join-Path $RepoRoot 'docker\docker-compose.ot-twin.yml'),
    '--profile', 'ops',
    '--profile', 'rdp',
    '--profile', 'gateway',
    '--profile', 'twin-hmi',
    '--profile', 'twin-ews',
    '--env-file', $AirlockEnv
)

function Find-HostPython {
    if (Test-Path 'D:\Web_OneWay\.venv\Scripts\python.exe') { return 'D:\Web_OneWay\.venv\Scripts\python.exe' }
    if (Get-Command python -ErrorAction SilentlyContinue) { return (Get-Command python).Source }
    throw "Python 3 interpreter not found on PATH."
}

function Ensure-OllamaReady {
    Write-Host "[full-lab] Checking local GPU Ollama (http://127.0.0.1:11434)..." -ForegroundColor Cyan
    try {
        $tags = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 4
    } catch {
        if (Get-Command ollama -ErrorAction SilentlyContinue) {
            Start-Process -FilePath (Get-Command ollama).Source -ArgumentList 'serve' -WindowStyle Hidden
            Start-Sleep -Seconds 4
            $tags = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 8
        } else {
            Write-Warning "Ollama binary not found on PATH; AI Sentinel will use deterministic Tier-1 fallback."
            return
        }
    }
    $names = @($tags.models | ForEach-Object { $_.name })
    foreach ($reqModel in @('qwen3:8b', 'qwen3-embedding:4b')) {
        if ($names -notcontains $reqModel) {
            Write-Host "[full-lab] Pulling missing Ollama model $reqModel..." -ForegroundColor Yellow
            ollama pull $reqModel
        }
    }
    Write-Host "[full-lab] Ollama ready with qwen3:8b + qwen3-embedding:4b." -ForegroundColor Green
}

switch ($Action) {
    'up' {
        Ensure-OllamaReady

        Write-Host "`n[full-lab] 1/4 Building & starting Eigenia Airlock + All 5 Virtual OT Labs..." -ForegroundColor Cyan
        docker compose @AirlockComposeArgs up -d --build
        if ($LASTEXITCODE -ne 0) { throw "Airlock + 5 Labs docker compose up failed." }

        Write-Host "`n[full-lab] 2/4 Starting 23-Container Malcolm v26.12.0 OT-Complete Stack & tapping all 4 lab bridges..." -ForegroundColor Cyan
        & $MalcolmScript up

        # Restart onepam-api briefly if malcolm-syslog just joined airlock_net so async syslog writer connects immediately
        docker restart onepam-api | Out-Null

        $py = Find-HostPython
        if ($SkipVerify) {
            Write-Host "`n[full-lab] 3/4 Provisioning all 5 Virtual OT Labs & PAM access paths..." -ForegroundColor Cyan
            & $py $VerifyPy --provision-only
        } else {
            Write-Host "`n[full-lab] 3/4 Provisioning all 5 Virtual OT Labs, exercising equipment via Airlock & validating Malcolm OpenSearch..." -ForegroundColor Cyan
            & $py $VerifyPy
        }
    }
    'provision' {
        $py = Find-HostPython
        & $py $VerifyPy --provision-only
    }
    'verify' {
        & $MalcolmScript sync-bridges
        $py = Find-HostPython
        & $py $VerifyPy --verify-only
    }
    'status' {
        Write-Host "=== Ollama Local GPU AI ===" -ForegroundColor Cyan
        try {
            $tags = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 3
            $tags.models | Select-Object name, @{N='SizeGB';E={[math]::Round($_.size/1GB,2)}} | Format-Table -AutoSize
        } catch {
            Write-Host "  Ollama offline on :11434"
        }
        Write-Host "=== Eigenia Airlock + 5 Virtual OT Labs (project: airlock) ===" -ForegroundColor Cyan
        docker compose @AirlockComposeArgs ps
        Write-Host ""
        & $MalcolmScript status
    }
    'down' {
        Write-Host "[full-lab] Stopping 23-container Malcolm stack..." -ForegroundColor Yellow
        & $MalcolmScript down
        Write-Host "[full-lab] Stopping Eigenia Airlock + 5 Virtual OT Labs..." -ForegroundColor Yellow
        docker compose @AirlockComposeArgs down
    }
}
