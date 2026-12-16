<#
.SYNOPSIS
    Eigenia Airlock <-> Malcolm v26.12.0 Turnkey Docker Controller (Windows PowerShell)

.DESCRIPTION
    Default `up` launches the custom 23-container OT-Complete Malcolm profile tailored for Eigenia Airlock:
      - NO Keycloak, NO NetBox, NO NetBox-Postgres
      - Live multi-lab bridge capture (`zeek-live` + `suricata-live` + `arkime-live`) across
        `airlock_net`, `purdue_l1_plc`, `purdue_l2_hmi`, and `purdue_l3_ops`
      - Offline PCAP upload pipeline (`upload` + `pcap-monitor` + offline `zeek` + offline `suricata` + `arkime`)
      - Cleartext vendor/supplier file carving & malware/entropy inspection (`ZEEK_EXTRACTOR_MODE=all` ->
        `filescan` + `strelka-frontend`/`manager`/`backend` + `freq` + `valkey`/`valkey-cache`)
      - Airlock RFC-5424 SIEM correlation (`filebeat` TCP/UDP :5514 + internal `malcolm-syslog` bridge alias)
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet('bootstrap', 'sync-bridges', 'up', 'up-ot', 'up-lite', 'up-ids', 'up-full', 'status', 'logs', 'down', 'stop', 'config-check')]
    [string]$Action = 'status',

    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$MalcolmDir = Join-Path $RepoRoot 'docker\malcolm'
$StackDir = Join-Path $MalcolmDir 'stack'
$ComposeBase = Join-Path $StackDir 'docker-compose.yml'
$ComposeOverlay = Join-Path $MalcolmDir 'docker-compose.airlock-overlay.yml'
$AirlockEnv = Join-Path $RepoRoot 'docker\.env'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# 23-container OT-Complete profile (drops keycloak, netbox, postgres, and duplicate pcap-capture)
$OtCompleteServices = @(
    'opensearch',
    'dashboards-helper',
    'dashboards',
    'logstash',
    'filebeat',
    'arkime',
    'arkime-live',
    'zeek',
    'zeek-live',
    'suricata',
    'suricata-live',
    'pcap-monitor',
    'upload',
    'valkey',
    'valkey-cache',
    'strelka-frontend',
    'strelka-manager',
    'strelka-backend',
    'filescan',
    'freq',
    'api',
    'htadmin',
    'nginx-proxy'
)

$LiteServices = @(
    'opensearch',
    'dashboards-helper',
    'dashboards',
    'logstash',
    'filebeat',
    'arkime',
    'arkime-live',
    'zeek-live',
    'pcap-monitor',
    'api',
    'htadmin',
    'nginx-proxy'
)

function Get-AirlockEnvValue([string]$Key, [string]$Fallback) {
    if (Test-Path $AirlockEnv) {
        $match = Select-String -Path $AirlockEnv -Pattern "^${Key}=(.*)$" | Select-Object -Last 1
        if ($match) {
            $val = $match.Matches[0].Groups[1].Value.Trim()
            if ($val.Length -gt 0) { return $val }
        }
    }
    return $Fallback
}

function Set-EnvFileKey([string]$FilePath, [string]$Key, [string]$Value) {
    $lines = if (Test-Path $FilePath) { [System.Collections.Generic.List[string]](Get-Content $FilePath) } else { [System.Collections.Generic.List[string]]::new() }
    $updated = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match "^${Key}=") {
            $lines[$i] = "${Key}=${Value}"
            $updated = $true
        }
    }
    if (-not $updated) { $lines.Add("${Key}=${Value}") }
    [System.IO.File]::WriteAllText($FilePath, (($lines -join "`n") + "`n"), $Utf8NoBom)
}

function Get-LabBridgeList {
    $nets = @(docker network ls --format "{{.ID}}|{{.Name}}" | Where-Object { $_ -match '(airlock_net|purdue_l1_plc|purdue_l2_hmi|purdue_l3_ops)$' })
    $bridges = foreach ($entry in $nets) {
        $parts = $entry -split '\|', 2
        "br-$($parts[0].Substring(0, [Math]::Min(12, $parts[0].Length)))"
    }
    if (-not $bridges -or $bridges.Count -eq 0) { return 'docker0' }
    return (($bridges | Select-Object -Unique) -join ',')
}

function Get-DockerMemGiB {
    $memBytes = [int64](docker info --format "{{.MemTotal}}")
    return [Math]::Round($memBytes / 1GB, 1)
}

function Set-MalcolmTuning([string]$Mode) {
    $memGiB = Get-DockerMemGiB
    $osHeap = if ($memGiB -ge 48) { '8g' } else { '4g' }
    $lsHeap = if ($memGiB -ge 48) { '3g' } else { '2g' }

    Set-EnvFileKey (Join-Path $StackDir 'config\process.env')       'PUID' '1000'
    Set-EnvFileKey (Join-Path $StackDir 'config\process.env')       'PGID' '1000'
    Set-EnvFileKey (Join-Path $StackDir 'config\auth-common.env')   'NGINX_AUTH_MODE' 'basic'
    Set-EnvFileKey (Join-Path $StackDir 'config\auth-common.env')   'ROLE_BASED_ACCESS' 'false'
    Set-EnvFileKey (Join-Path $StackDir 'config\pcap-capture.env')  'PCAP_IFACE_TWEAK' 'false'
    Set-EnvFileKey (Join-Path $StackDir 'config\pcap-capture.env')  'PCAP_ENABLE_NETSNIFF' 'false'
    Set-EnvFileKey (Join-Path $StackDir 'config\pcap-capture.env')  'PCAP_ENABLE_TCPDUMP' 'false'

    # Live multi-bridge OT capture + non-standard lab Modbus/ICS ports
    Set-EnvFileKey (Join-Path $StackDir 'config\zeek-live.env')     'ZEEK_LIVE_CAPTURE' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\arkime-live.env')   'ARKIME_LIVE_CAPTURE' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\zeek.env')          'ZEEK_PORTS_MODBUS' '502/tcp,5020/tcp,5021/tcp,5022/tcp,5023/tcp'
    Set-EnvFileKey (Join-Path $StackDir 'config\zeek.env')          'ZEEK_DISABLE_BEST_GUESS_ICS' 'false'

    # Offline PCAP upload pipeline (analyze uploaded PCAPs; skip rotated live PCAPs to prevent duplicate events)
    Set-EnvFileKey (Join-Path $StackDir 'config\zeek-offline.env')     'ZEEK_AUTO_ANALYZE_PCAP_FILES' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\zeek-offline.env')     'ZEEK_ROTATED_PCAP' 'false'
    Set-EnvFileKey (Join-Path $StackDir 'config\suricata-offline.env') 'SURICATA_AUTO_ANALYZE_PCAP_FILES' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\suricata-offline.env') 'SURICATA_ROTATED_PCAP' 'false'
    Set-EnvFileKey (Join-Path $StackDir 'config\arkime-offline.env')   'ARKIME_AUTO_ANALYZE_PCAP_FILES' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\arkime-offline.env')   'ARKIME_ROTATED_PCAP' 'false'

    # Polling watchers for reliable file detection across Windows Docker Desktop mounts
    Set-EnvFileKey (Join-Path $StackDir 'config\upload-common.env') 'PCAP_PIPELINE_POLLING' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\filebeat.env')      'FILEBEAT_WATCHER_POLLING' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\filebeat.env')      'FILEBEAT_SYSLOG_TCP_LISTEN' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\filebeat.env')      'FILEBEAT_SYSLOG_TCP_PORT' '5514'
    Set-EnvFileKey (Join-Path $StackDir 'config\filebeat.env')      'FILEBEAT_SYSLOG_UDP_LISTEN' 'true'
    Set-EnvFileKey (Join-Path $StackDir 'config\filebeat.env')      'FILEBEAT_SYSLOG_UDP_PORT' '5514'

    # JVM sizing adapted automatically to current Docker VM memory
    Set-EnvFileKey (Join-Path $StackDir 'config\opensearch.env') 'OPENSEARCH_JAVA_OPTS' "-server -Xmx${osHeap} -Xms${osHeap} -Xss256k -XX:-HeapDumpOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom -Dlog4j.formatMsgNoLookups=true"
    Set-EnvFileKey (Join-Path $StackDir 'config\logstash.env')   'LS_JAVA_OPTS' "-server -Xmx${lsHeap} -Xms${lsHeap} -Xss2048k -XX:-HeapDumpOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom -Dlog4j.formatMsgNoLookups=true"

    if ($Mode -eq 'ot-complete') {
        # No Keycloak, No NetBox — YES Live Suricata, YES Offline Zeek/Suricata/Upload, YES Strelka/Filescan/Freq file carving
        Set-EnvFileKey (Join-Path $StackDir 'config\suricata-live.env') 'SURICATA_LIVE_CAPTURE' 'true'
        Set-EnvFileKey (Join-Path $StackDir 'config\zeek.env')          'ZEEK_EXTRACTOR_MODE' 'all'
        Set-EnvFileKey (Join-Path $StackDir 'config\pipeline.env')      'PIPELINE_DISABLED' 'false'
        Set-EnvFileKey (Join-Path $StackDir 'config\netbox-common.env') 'NETBOX_MODE' 'disabled'
        Set-EnvFileKey (Join-Path $StackDir 'config\logstash.env')      'LOGSTASH_NETBOX_ENRICHMENT_DATASETS' ''
    } elseif ($Mode -eq 'full') {
        Set-EnvFileKey (Join-Path $StackDir 'config\suricata-live.env') 'SURICATA_LIVE_CAPTURE' 'true'
        Set-EnvFileKey (Join-Path $StackDir 'config\zeek.env')          'ZEEK_EXTRACTOR_MODE' 'all'
        Set-EnvFileKey (Join-Path $StackDir 'config\pipeline.env')      'PIPELINE_DISABLED' 'false'
        Set-EnvFileKey (Join-Path $StackDir 'config\netbox-common.env') 'NETBOX_MODE' 'local'
        Set-EnvFileKey (Join-Path $StackDir 'config\logstash.env')      'LOGSTASH_NETBOX_ENRICHMENT_DATASETS' 'default,ics'
    } else {
        Set-EnvFileKey (Join-Path $StackDir 'config\suricata-live.env') 'SURICATA_LIVE_CAPTURE' 'false'
        Set-EnvFileKey (Join-Path $StackDir 'config\zeek.env')          'ZEEK_EXTRACTOR_MODE' 'none'
        Set-EnvFileKey (Join-Path $StackDir 'config\pipeline.env')      'PIPELINE_DISABLED' 'true'
        Set-EnvFileKey (Join-Path $StackDir 'config\netbox-common.env') 'NETBOX_MODE' 'disabled'
        Set-EnvFileKey (Join-Path $StackDir 'config\logstash.env')      'LOGSTASH_NETBOX_ENRICHMENT_DATASETS' ''
    }
}

function Connect-AirlockSiemBridge {
    $airlockNets = @(docker network ls --format "{{.Name}}" | Where-Object { $_ -match 'airlock_net$' })
    if ($airlockNets.Count -eq 0) { return }
    $fbId = (Invoke-MalcolmCompose @('ps', '-q', 'filebeat') 2>$null)
    $nxId = (Invoke-MalcolmCompose @('ps', '-q', 'nginx-proxy') 2>$null)
    foreach ($net in $airlockNets) {
        if ($fbId) {
            docker network connect --alias malcolm-syslog $net $fbId.Trim() 2>$null | Out-Null
            $global:LASTEXITCODE = 0
        }
        if ($nxId) {
            docker network connect --alias malcolm-portal $net $nxId.Trim() 2>$null | Out-Null
            $global:LASTEXITCODE = 0
        }
    }
}

function Disconnect-AirlockSiemBridge {
    $airlockNets = @(docker network ls --format "{{.Name}}" | Where-Object { $_ -match 'airlock_net$' })
    if ($airlockNets.Count -eq 0) { return }
    $fbId = (Invoke-MalcolmCompose @('ps', '-q', 'filebeat') 2>$null)
    $nxId = (Invoke-MalcolmCompose @('ps', '-q', 'nginx-proxy') 2>$null)
    foreach ($net in $airlockNets) {
        if ($fbId) { docker network disconnect -f $net $fbId.Trim() 2>$null | Out-Null; $global:LASTEXITCODE = 0 }
        if ($nxId) { docker network disconnect -f $net $nxId.Trim() 2>$null | Out-Null; $global:LASTEXITCODE = 0 }
    }
}

function Sync-MalcolmBridges {
    $ifaces = Get-LabBridgeList
    $pcapEnv = Join-Path $StackDir 'config\pcap-capture.env'
    if (Test-Path $pcapEnv) {
        Set-EnvFileKey $pcapEnv 'PCAP_IFACE' $ifaces
        Write-Host "[airlock-malcolm] Configured PCAP_IFACE=$ifaces" -ForegroundColor Cyan
    }
}

function Invoke-MalcolmBootstrap {
    $adminUser = Get-AirlockEnvValue 'MALCOLM_ADMIN_USERNAME' (Get-AirlockEnvValue 'AIRLOCK_BOOTSTRAP_ADMIN_USERNAME' 'admin')
    $adminPass = Get-AirlockEnvValue 'MALCOLM_ADMIN_PASSWORD' (Get-AirlockEnvValue 'AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD' 'AirlockAdmin!2026')
    $httpsPort = Get-AirlockEnvValue 'MALCOLM_HTTPS_PORT' '9443'
    $syslogPort = Get-AirlockEnvValue 'MALCOLM_SYSLOG_PORT' '5514'

    Write-Host "[airlock-malcolm] Bootstrapping Malcolm v26.12.0 env files, TLS certs, and Basic Auth..." -ForegroundColor Cyan

    $bashScript = @'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends openssl apache2-utils >/dev/null
pip install --quiet --root-user-action=ignore --no-cache-dir "ruamel.yaml>=0.18" "python-dotenv>=1.0" "requests>=2.31" "psutil>=5.9" "colorama>=0.4.6" "distro==1.9.0"
useradd -M -u 1000 -s /bin/bash malcolm || true
printf '#!/bin/sh\necho "Docker version 27.0.0"\n' > /usr/local/bin/docker && chmod +x /usr/local/bin/docker

touch /malcolm/.opensearch.primary.curlrc /malcolm/.opensearch.secondary.curlrc
touch /malcolm/opensearch/opensearch.keystore
touch /malcolm/nginx/htpasswd /malcolm/nginx/nginx_ldap.conf /malcolm/htadmin/metadata
cp -n /malcolm/arkime/etc/wise.ini.example /malcolm/arkime/etc/wise.ini || true
mkdir -p /malcolm/zeek-logs/live/spool /malcolm/zeek-logs/processed /malcolm/zeek-logs/current \
         /malcolm/zeek-logs/extract_files/filescan /malcolm/zeek-logs/upload \
         /malcolm/zeek/intel/Google /malcolm/zeek/intel/Mandiant /malcolm/zeek/intel/MISP /malcolm/zeek/intel/STIX \
         /malcolm/pcap/arkime-live /malcolm/pcap/processed /malcolm/pcap/upload/tmp/spool /malcolm/pcap/upload/variants \
         /malcolm/suricata-logs/live /malcolm/opensearch/nodes
touch /malcolm/zeek/intel/__load__.zeek /malcolm/zeek/custom/__load__.zeek

python3 /malcolm/scripts/install.py \
  --non-interactive \
  --skip-splash \
  --configure true \
  --defaults \
  -f /malcolm/docker-compose.yml \
  -e /malcolm/config

OPENSSL_HASH="$(openssl passwd -6 "$MALCOLM_ADMIN_PASS")"
HTPASSWD_HASH="$(htpasswd -nbB "$MALCOLM_ADMIN_USER" "$MALCOLM_ADMIN_PASS" | cut -d: -f2)"
ARKIME_SECRET="$(openssl rand -hex 24)"

python3 -c 'import os, sys, runpy; sys.path.insert(0, "/malcolm/scripts"); os.geteuid = lambda: 1000; os.getuid = lambda: 1000; runpy.run_path("/malcolm/scripts/control.py", run_name="__main__")' \
  -f /malcolm/docker-compose.yml \
  -e /malcolm/config \
  --auth-noninteractive \
  --auth-method basic \
  --auth-admin-username "$MALCOLM_ADMIN_USER" \
  --auth-admin-password-openssl "$OPENSSL_HASH" \
  --auth-admin-password-htpasswd "$HTPASSWD_HASH" \
  --auth-arkime-password "$ARKIME_SECRET" \
  --auth-generate-webcerts true \
  --auth-generate-fwcerts true \
  --auth-generate-netbox-passwords true \
  --auth-generate-valkey-password true \
  --auth-generate-postgres-password true \
  --auth-generate-opensearch-internal-creds true \
  --auth-generate-keycloak-db-password true

if [[ ! -f /malcolm/nginx/certs/dhparam.pem ]]; then
  openssl dhparam -out /malcolm/nginx/certs/dhparam.pem 2048 >/dev/null 2>&1
fi
'@ -replace "`r`n", "`n"

    docker run --rm `
        -e "MALCOLM_ADMIN_USER=$adminUser" `
        -e "MALCOLM_ADMIN_PASS=$adminPass" `
        -v "${StackDir}:/malcolm" `
        -w /malcolm `
        python:3.12-slim `
        bash -c $bashScript
    if ($LASTEXITCODE -ne 0) { throw "Malcolm containerized bootstrap failed." }

    Set-MalcolmTuning 'ot-complete'
    Sync-MalcolmBridges
    Write-Host "[airlock-malcolm] Bootstrap complete!" -ForegroundColor Green
    Write-Host "  Malcolm Portal : https://127.0.0.1:$httpsPort (Basic Auth user: $adminUser)"
    Write-Host "  PCAP Upload UI : https://127.0.0.1:$httpsPort/upload/ (SFTP: 127.0.0.1:8022)"
    Write-Host "  Syslog Ingest  : 127.0.0.1:$syslogPort & malcolm-syslog:$syslogPort"
}

function Invoke-MalcolmCompose([string[]]$ComposeArgs) {
    $env:MALCOLM_HTTPS_PORT = Get-AirlockEnvValue 'MALCOLM_HTTPS_PORT' '9443'
    $env:MALCOLM_OPENSEARCH_PORT = Get-AirlockEnvValue 'MALCOLM_OPENSEARCH_PORT' '9200'
    $env:MALCOLM_SYSLOG_PORT = Get-AirlockEnvValue 'MALCOLM_SYSLOG_PORT' '5514'

    docker compose -p airlock-malcolm `
        --project-directory $StackDir `
        -f $ComposeBase `
        -f $ComposeOverlay `
        --profile malcolm `
        @ComposeArgs
}

function Ensure-Bootstrapped {
    if (-not (Test-Path (Join-Path $StackDir 'config\opensearch.env')) -or -not (Test-Path (Join-Path $StackDir 'nginx\certs\dhparam.pem'))) {
        Invoke-MalcolmBootstrap
    }
}

switch ($Action) {
    'bootstrap' {
        Invoke-MalcolmBootstrap
    }
    'sync-bridges' {
        Ensure-Bootstrapped
        Sync-MalcolmBridges
        Connect-AirlockSiemBridge
        $running = Invoke-MalcolmCompose @('ps', '-q', 'zeek-live') 2>$null
        if ($running) {
            Write-Host "[airlock-malcolm] Hot-recreating live capture sensors (zeek-live, arkime-live, suricata-live)..." -ForegroundColor Cyan
            $suriRunning = Invoke-MalcolmCompose @('ps', '-q', 'suricata-live') 2>$null
            $targets = if ($suriRunning) { @('zeek-live', 'arkime-live', 'suricata-live') } else { @('zeek-live', 'arkime-live') }
            Invoke-MalcolmCompose (@('up', '-d') + $targets)
        }
    }
    { $_ -in @('up', 'up-ot') } {
        Ensure-Bootstrapped
        Set-MalcolmTuning 'ot-complete'
        Sync-MalcolmBridges
        Write-Host "[airlock-malcolm] Starting 23-Container Airlock OT-Complete Malcolm Suite (No Keycloak, No NetBox)..." -ForegroundColor Cyan
        Invoke-MalcolmCompose (@('up', '-d') + $OtCompleteServices)
        Connect-AirlockSiemBridge
    }
    'up-lite' {
        Ensure-Bootstrapped
        Set-MalcolmTuning 'lite'
        Sync-MalcolmBridges
        Write-Host "[airlock-malcolm] Starting 12-Container Lab-Lite Malcolm OT Stack..." -ForegroundColor Cyan
        Invoke-MalcolmCompose (@('up', '-d') + $LiteServices)
        Connect-AirlockSiemBridge
    }
    'up-ids' {
        Ensure-Bootstrapped
        Set-MalcolmTuning 'lite'
        Set-EnvFileKey (Join-Path $StackDir 'config\suricata-live.env') 'SURICATA_LIVE_CAPTURE' 'true'
        Sync-MalcolmBridges
        Write-Host "[airlock-malcolm] Starting 13-Container Lab-Lite + Suricata Live IDS..." -ForegroundColor Cyan
        Invoke-MalcolmCompose (@('up', '-d') + $LiteServices + @('suricata-live'))
        Connect-AirlockSiemBridge
    }
    'up-full' {
        Ensure-Bootstrapped
        Set-MalcolmTuning 'full'
        Sync-MalcolmBridges
        Write-Host "[airlock-malcolm] Starting Full 27-Container Upstream Malcolm Suite..." -ForegroundColor Cyan
        Invoke-MalcolmCompose @('up', '-d')
        Connect-AirlockSiemBridge
    }
    'config-check' {
        Ensure-Bootstrapped
        Invoke-MalcolmCompose @('config', '--services')
    }
    { $_ -in @('down', 'stop') } {
        Write-Host "[airlock-malcolm] Disconnecting SIEM bridge & stopping Malcolm containers..." -ForegroundColor Yellow
        Disconnect-AirlockSiemBridge
        Invoke-MalcolmCompose @('down')
    }
    'logs' {
        Invoke-MalcolmCompose (@('logs', '-f') + $ExtraArgs)
    }
    'status' {
        Write-Host "=== Active Airlock & Purdue Virtual Lab Bridges ===" -ForegroundColor Cyan
        $nets = @(docker network ls --format "{{.ID}}|{{.Name}}" | Where-Object { $_ -match '(airlock_net|purdue_l1_plc|purdue_l2_hmi|purdue_l3_ops)$' })
        if ($nets.Count -eq 0) {
            Write-Host "  (No Airlock/Purdue lab networks currently up)"
        } else {
            foreach ($n in $nets) {
                $p = $n -split '\|', 2
                Write-Host ("  {0,-34} -> br-{1}" -f $p[1], $p[0].Substring(0, 12))
            }
        }
        $pcapEnv = Join-Path $StackDir 'config\pcap-capture.env'
        if (Test-Path $pcapEnv) {
            Select-String -Path $pcapEnv -Pattern '^PCAP_IFACE=' | ForEach-Object { Write-Host "  Configured $($_.Line)" }
        }
        Write-Host "`n=== Malcolm Containers (project: airlock-malcolm) ===" -ForegroundColor Cyan
        if (Test-Path (Join-Path $StackDir 'config\opensearch.env')) {
            Invoke-MalcolmCompose @('ps')
        } else {
            Write-Host "  (Not yet bootstrapped)"
        }
    }
}
