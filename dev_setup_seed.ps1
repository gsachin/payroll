#Requires -Version 5.1
<#
.SYNOPSIS
  Payroll ERP - dev machine setup for native Windows.

.DESCRIPTION
  Checks the machine, installs missing prerequisites with winget, starts a
  PostgreSQL 16 container in Docker Desktop on localhost:55440 (a non-default
  port that avoids common 3000/5432/55432/55433 conflicts; configurable with
  ERP_PG_PORT/ERP_WEB_PORT), creates .env with generated dev
  secrets if missing, runs Prisma migrations and seed (including one account
  for each user role), prints the seeded credentials, verifies the web app,
  starts the Next.js web server in the background (dev mode by default; use
  -WebMode start to serve the production build) and waits until it responds,
  starts a Cloudflare quick tunnel to the web port and prints its public URL,
  and installs/configures the Android SDK, runs Android unit tests and
  assembles the debug APK.

  The script is idempotent. It installs only missing prerequisites by default;
  use -Upgrade to upgrade managed tools and reinstall node_modules. It never
  deletes database data or overwrites an existing .env. A web server started
  by this script is tracked in .local\\web.pid and restarted on the next run;
  an already-running server on the port is reused after a health check.

.PARAMETER Check
  Report only; make no changes.

.PARAMETER Yes
  Assume yes for install prompts.

.PARAMETER Upgrade
  Upgrade managed tools and reinstall node_modules.

.PARAMETER SkipDb
  Do not start/use PostgreSQL, migrate/seed, or run DB tests.

.PARAMETER SkipWeb
  Do not start the Next.js web server or the Cloudflare quick tunnel.

.PARAMETER SkipAndroid
  Do not install or configure the Android SDK.

.PARAMETER SkipAndroidBuild
  Configure Android but do not run Gradle tests/build.

.PARAMETER WebMode
  Web server mode to launch in the background: dev (default, hot reload) or
  start (serve the production build from npm run build).

.PARAMETER WithEmulator
  Install an API 36 emulator image and create an AVD.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\dev_setup_seed.ps1 -Check

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\dev_setup_seed.ps1 -Yes
#>
[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Yes,
    [switch]$Upgrade,
    [switch]$SkipDb,
    [switch]$SkipWeb,
    [switch]$SkipAndroid,
    [switch]$SkipAndroidBuild,
    [ValidateSet("dev", "start")]
    [string]$WebMode = "dev",
    [switch]$WithEmulator
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$EnvFile = Join-Path $RootDir ".env"
$EnvExample = Join-Path $RootDir ".env.example"
$AndroidDir = Join-Path $RootDir "android"
$LocalDir = Join-Path $RootDir ".local"
$PgPort = if ($env:ERP_PG_PORT) { $env:ERP_PG_PORT } else { "55440" }
$WebPort = if ($env:ERP_WEB_PORT) { $env:ERP_WEB_PORT } else { "3100" }
$PgDatabase = if ($env:ERP_PG_DATABASE) { $env:ERP_PG_DATABASE } else { "erp" }
$PgUserLocal = if ($env:ERP_PG_USER) { $env:ERP_PG_USER } else { $env:USERNAME }
$ManagedDbUrl = "postgresql://$([uri]::EscapeDataString($PgUserLocal))@localhost:$PgPort/$PgDatabase"
$DockerContainer = if ($env:ERP_PG_CONTAINER) { $env:ERP_PG_CONTAINER } else { "payroll-postgres" }
$DockerImage = "postgres:16-alpine"
$DockerVolume = "payroll_pgdata"
$DemoPassword = if ($env:SEED_DEMO_PASSWORD) { $env:SEED_DEMO_PASSWORD } else { "Payroll@123" }
$CmdlineToolsVersion = if ($env:ANDROID_CMDLINE_TOOLS_VERSION) { $env:ANDROID_CMDLINE_TOOLS_VERSION } else { "11076708" }

$script:PgBin = $null
$script:PsqlExe = $null
$script:PgDumpExe = $null
$script:PgRestoreExe = $null
$script:SdkRoot = $null
$script:SdkManager = $null
$script:CompileSdk = "36"
$script:JavaHome = $null
$script:CloudflareUrl = $null
$script:WebPid = $null
$script:WebReused = $false

if ($PgPort -notmatch '^\d+$') {
    Write-Host "[error] ERP_PG_PORT must be a numeric TCP port." -ForegroundColor Red
    exit 1
}
if ($WebPort -notmatch '^\d+$') {
    Write-Host "[error] ERP_WEB_PORT must be a numeric TCP port." -ForegroundColor Red
    exit 1
}
$env:PORT = $WebPort
$env:ERP_WEB_PORT = $WebPort
if ($PgDatabase -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') {
    Write-Host "[error] ERP_PG_DATABASE must match [A-Za-z_][A-Za-z0-9_]*." -ForegroundColor Red
    exit 1
}

function Write-Section([string]$Text) {
    Write-Host ""
    Write-Host "== $Text ==" -ForegroundColor Cyan
}

function Write-Info([string]$Text) {
    Write-Host "[ok] $Text" -ForegroundColor Green
}

function Write-Warn([string]$Text) {
    Write-Host "[warn] $Text" -ForegroundColor Yellow
}

function Fail([string]$Text) {
    Write-Host "[error] $Text" -ForegroundColor Red
    exit 1
}

function Confirm-Action([string]$Text) {
    if ($Yes) { return $true }
    if (-not [Environment]::UserInteractive) {
        Fail "This step needs confirmation. Re-run with -Yes."
    }
    $answer = Read-Host "$Text [y/N]"
    return $answer -match '^(y|yes)$'
}

function Test-Command([string]$Name) {
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $user = [Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @()
    if ($machine) { $parts += $machine }
    if ($user) { $parts += $user }
    if ($parts.Count -gt 0) {
        $env:Path = ($parts -join ";")
    }
}

function Get-ToolVersion([string]$Name) {
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        switch ($Name) {
            "git" { return ((& git --version 2>&1) | Select-Object -First 1) }
            "curl.exe" { return ((& curl.exe --version 2>&1) | Select-Object -First 1) }
            "node" { return ((& node --version 2>&1) | Select-Object -First 1) }
            "npm" { return ("v" + ((& npm --version 2>&1) | Select-Object -First 1)) }
            "java" { return (& $env:ComSpec /d /c "java -version 2>&1" | Select-Object -First 1) }
            "psql" { return ((& psql --version 2>&1) | Select-Object -First 1) }
            "docker" { return ((& docker --version 2>&1) | Select-Object -First 1) }
            "adb" { return ((& adb version 2>&1) | Select-Object -First 1) }
            default { return "" }
        }
    } catch {
        return ""
    } finally {
        $ErrorActionPreference = $old
    }
}

function Show-MachineReport {
    Write-Section "Machine"
    $os = Get-CimInstance Win32_OperatingSystem
    $cpu = Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfLogicalProcessors -Sum
    $driveLetter = if ($env:SystemDrive) { $env:SystemDrive.Substring(0, 1) } else { "C" }
    $drive = Get-PSDrive -Name $driveLetter -ErrorAction SilentlyContinue
    $freeGb = if ($drive) { [math]::Round($drive.Free / 1GB, 1) } else { 0 }
    Write-Host ("Host:       {0}" -f $env:COMPUTERNAME)
    Write-Host ("User:       {0}" -f $env:USERNAME)
    Write-Host ("OS:         {0} {1} ({2})" -f $os.Caption, $os.Version, $os.OSArchitecture)
    Write-Host ("CPU cores:  {0}" -f $cpu.Sum)
    Write-Host ("Memory:     {0} GB" -f [math]::Round($os.TotalVisibleMemorySize / 1MB, 1))
    Write-Host ("Repo:       {0}" -f $RootDir)
    Write-Host ("Disk free:  {0} GB" -f $freeGb)
    if ($freeGb -lt 20) {
        Write-Warn "Less than 20 GB free. PostgreSQL data, node_modules, Android SDK and Gradle caches may not fit."
    }
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        Write-Info "Running elevated"
    } else {
        Write-Warn "Not elevated. Some winget installs may trigger a UAC prompt."
    }
    try {
        $null = Invoke-WebRequest -Uri "https://github.com" -Method Head -TimeoutSec 10 -UseBasicParsing
        Write-Info "Network: github.com reachable"
    } catch {
        Write-Warn "Network check failed. Installs and downloads may fail."
    }
}

function Find-Pg16Bin {
    $candidates = @()
    if ($env:PSQL_BIN) { $candidates += (Split-Path -Parent $env:PSQL_BIN) }
    $cmd = Get-Command "psql.exe" -ErrorAction SilentlyContinue
    if ($cmd) { $candidates += (Split-Path -Parent $cmd.Source) }
    if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles "PostgreSQL\16\bin") }
    if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} "PostgreSQL\16\bin") }
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        foreach ($dir in ($candidates | Select-Object -Unique)) {
            if (-not $dir) { continue }
            $psql = Join-Path $dir "psql.exe"
            if (Test-Path $psql) {
                $version = (& $psql --version 2>&1 | Out-String)
                if ($version -match '\s16\.') { return $dir }
            }
        }
    } finally {
        $ErrorActionPreference = $old
    }
    return $null
}

function Show-SoftwareReport {
    Write-Section "Installed software (relevant to this repo)"
    Write-Host ("{0,-14} {1,-52} {2}" -f "Tool", "Path", "Version")
    Write-Host ("{0,-14} {1,-52} {2}" -f "----", "----", "-------")
    foreach ($name in @("git", "curl.exe", "node", "npm", "java", "adb", "docker")) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) {
            $version = Get-ToolVersion $name
            Write-Host ("{0,-14} {1,-52} {2}" -f $name, $cmd.Source, $version)
        } else {
            Write-Host ("{0,-14} {1,-52} {2}" -f $name, "-", "MISSING")
        }
    }
    if (Test-Command "docker") {
        $dockerServer = (Invoke-Capture -FilePath "docker" -Arguments @("info", "--format", "{{.ServerVersion}}") -AllowFailure)
        if ($dockerServer.Code -eq 0) {
            Write-Host ("{0,-14} {1,-52} {2}" -f "docker-daemon", "Docker Desktop", ("v" + $dockerServer.Output))
        } else {
            Write-Host ("{0,-14} {1,-52} {2}" -f "docker-daemon", "Docker Desktop", "NOT RUNNING")
        }
    }
    $cloudflared = Get-CloudflaredExe
    if ($cloudflared) {
        $cfVersion = (Invoke-Capture -FilePath $cloudflared -Arguments @("--version") -AllowFailure).Output
        Write-Host ("{0,-14} {1,-52} {2}" -f "cloudflared", $cloudflared, $cfVersion)
    } else {
        Write-Host ("{0,-14} {1,-52} {2}" -f "cloudflared", "-", "MISSING (will download)")
    }
    $sdkManager = Find-SdkManagerPath
    if ($sdkManager) {
        Write-Host ("{0,-14} {1,-52} {2}" -f "sdkmanager", $sdkManager, "present")
    } else {
        Write-Host ("{0,-14} {1,-52} {2}" -f "sdkmanager", "-", "MISSING")
    }
}

function Get-CloudflaredExe {
    if (Test-Command "cloudflared") {
        $cmd = Get-Command "cloudflared" -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
    }
    $candidates = @()
    if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA "Programs\cloudflared\cloudflared.exe") }
    if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles "cloudflared\cloudflared.exe") }
    if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} "cloudflared\cloudflared.exe") }
    $candidates += (Join-Path $LocalDir "bin\cloudflared.exe")
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) { return $candidate }
    }
    return $null
}

function Ensure-Cloudflared {
    $exe = Get-CloudflaredExe
    if ($exe) { return $exe }
    Write-Warn "cloudflared is missing; downloading it into .local\bin."
    $binDir = Join-Path $LocalDir "bin"
    New-Item -ItemType Directory -Path $binDir -Force | Out-Null
    $target = Join-Path $binDir "cloudflared.exe"
    $asset = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "cloudflared-windows-arm64.exe" } else { "cloudflared-windows-amd64.exe" }
    $url = "https://github.com/cloudflare/cloudflared/releases/latest/download/$asset"
    Write-Info "Downloading $url"
    Invoke-WebRequest -Uri $url -OutFile $target -UseBasicParsing
    if (-not (Test-Path $target) -or (Get-Item $target).Length -le 0) {
        Write-Warn "Failed to download cloudflared from $url"
        return $null
    }
    return $target
}

function Start-DetachedProcess {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [Parameter(Mandatory = $true)][string]$OutLog,
        [Parameter(Mandatory = $true)][string]$ErrLog,
        [string]$WorkingDirectory = $RootDir
    )
    # ShellExecute (no Start-Process redirection) so the detached process does not
    # inherit the caller's stdout/stderr pipes and keep a pipeline open.
    $quoted = @('"' + $FilePath + '"')
    foreach ($argument in $Arguments) {
        if ($argument -match '[\s"]') {
            $quoted += ('"' + ($argument -replace '"', '\"') + '"')
        } else {
            $quoted += $argument
        }
    }
    $commandLine = ($quoted -join ' ') + (' > "' + $OutLog + '" 2> "' + $ErrLog + '"')
    return Start-Process -FilePath $env:ComSpec -ArgumentList ('/d /s /c "' + $commandLine + '"') -WorkingDirectory $WorkingDirectory -PassThru -WindowStyle Hidden
}

function Get-ListeningProcessIds([int]$Port) {
    $ids = @()
    $connections = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
    foreach ($connection in $connections) {
        if ($connection.OwningProcess -and ($ids -notcontains [int]$connection.OwningProcess)) {
            $ids += [int]$connection.OwningProcess
        }
    }
    return $ids
}

function Test-WebResponding([string]$Url) {
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $response = Invoke-WebRequest -Uri $Url -Method Get -TimeoutSec 5 -UseBasicParsing
        return ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $old
    }
}

function Stop-ManagedWebServer {
    $pidFile = Join-Path $LocalDir "web.pid"
    if (-not (Test-Path $pidFile)) { return }
    $pidText = (Get-Content -Path $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($pidText -match '^\d+$') {
        $oldPid = [int]$pidText
        $oldProc = Get-Process -Id $oldPid -ErrorAction SilentlyContinue
        $oldInfo = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $oldPid) -ErrorAction SilentlyContinue
        if ($oldProc -and $oldInfo -and ($oldInfo.CommandLine -match 'run-next\.mjs')) {
            Write-Info ("Stopping previous web server process (pid {0})" -f $oldPid)
            & taskkill.exe /PID $oldPid /T /F 2>&1 | Out-Null
            for ($i = 0; $i -lt 20; $i++) {
                Start-Sleep -Milliseconds 250
                if ((Get-ListeningProcessIds ([int]$WebPort)).Count -eq 0) { break }
            }
        }
    }
    Remove-Item -Path $pidFile -Force -ErrorAction SilentlyContinue
}

function Start-WebServer {
    Write-Section "Web server"
    if ($SkipWeb) {
        Write-Warn "Web server start skipped (-SkipWeb)."
        return
    }
    New-Item -ItemType Directory -Path $LocalDir -Force | Out-Null
    $healthUrl = "http://localhost:$WebPort/login"
    $listeners = @(Get-ListeningProcessIds ([int]$WebPort))
    if ($listeners.Count -gt 0) {
        $names = @()
        foreach ($ownedPid in $listeners) {
            $proc = Get-Process -Id $ownedPid -ErrorAction SilentlyContinue
            if ($proc) { $names += ("{0} (pid {1})" -f $proc.ProcessName, $ownedPid) }
        }
        $ownerText = if ($names.Count -gt 0) { $names -join ", " } else { "another process" }
        if (Test-WebResponding $healthUrl) {
            $script:WebPid = $listeners[0]
            $script:WebReused = $true
            Write-Warn ("Port {0} is already served by {1} and responds at {2}; reusing it (not managed by this script)." -f $WebPort, $ownerText, $healthUrl)
            return
        }
        Fail ("Port {0} is already in use by {1} and does not respond at {2}. Stop that process or set ERP_WEB_PORT to a free port." -f $WebPort, $ownerText, $healthUrl)
    }

    $mode = if ($WebMode -eq "start") { "start" } else { "dev" }
    $outLog = Join-Path $LocalDir "web.out.log"
    $errLog = Join-Path $LocalDir "web.err.log"
    foreach ($logFile in @($outLog, $errLog)) {
        if (Test-Path $logFile) { Remove-Item -Path $logFile -Force -ErrorAction SilentlyContinue }
    }
    $nodeCmd = Get-Command "node" -ErrorAction SilentlyContinue
    if (-not $nodeCmd) { Fail "node was not found on PATH." }
    Write-Info ("Starting web server ({0}) on http://localhost:{1}" -f $mode, $WebPort)
    $proc = Start-DetachedProcess -FilePath $nodeCmd.Source -Arguments @("scripts/run-next.mjs", $mode) -OutLog $outLog -ErrLog $errLog -WorkingDirectory $RootDir
    $pidFile = Join-Path $LocalDir "web.pid"
    Set-Content -Path $pidFile -Value $proc.Id -Encoding ascii

    $ready = $false
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 1
        if ($proc.HasExited) { break }
        if (Test-WebResponding $healthUrl) { $ready = $true; break }
    }
    if (-not $ready) {
        $errTail = if (Test-Path $errLog) { (Get-Content -Path $errLog -ErrorAction SilentlyContinue | Select-Object -Last 20) -join "`n" } else { "" }
        $outTail = if (Test-Path $outLog) { (Get-Content -Path $outLog -ErrorAction SilentlyContinue | Select-Object -Last 20) -join "`n" } else { "" }
        & taskkill.exe /PID $proc.Id /T /F 2>&1 | Out-Null
        Remove-Item -Path $pidFile -Force -ErrorAction SilentlyContinue
        Fail ("Web server did not become ready at {0} within 90s.`n--- .local\web.err.log ---`n{1}`n--- .local\web.out.log ---`n{2}" -f $healthUrl, $errTail, $outTail)
    }
    $script:WebPid = $proc.Id
    Write-Info ("Web server ready: {0} (pid {1}, {2} mode)" -f $healthUrl, $proc.Id, $mode)
}

function Start-CloudflareTunnel {
    Write-Section "Cloudflare tunnel"
    $script:CloudflareUrl = $null
    if ($SkipWeb) {
        Write-Warn "Cloudflare quick tunnel skipped because -SkipWeb was set."
        return
    }
    if (-not (Test-WebResponding ("http://localhost:{0}/login" -f $WebPort))) {
        Write-Warn ("Cloudflare quick tunnel skipped because nothing responds at http://localhost:{0}/login." -f $WebPort)
        return
    }
    try {
        $exe = Ensure-Cloudflared
    } catch {
        Write-Warn ("Cloudflared setup failed: " + $_.Exception.Message)
        return
    }
    if (-not $exe) {
        Write-Warn "cloudflared is unavailable; skipping Cloudflare quick tunnel."
        return
    }
    New-Item -ItemType Directory -Path $LocalDir -Force | Out-Null

    $pidFile = Join-Path $LocalDir "cloudflared.pid"
    if (Test-Path $pidFile) {
        $oldPidText = (Get-Content -Path $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
        if ($oldPidText -match '^\d+$') {
            $oldProc = Get-Process -Id ([int]$oldPidText) -ErrorAction SilentlyContinue
            $oldInfo = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f [int]$oldPidText) -ErrorAction SilentlyContinue
            if ($oldProc -and $oldInfo -and ($oldInfo.CommandLine -match 'cloudflared')) {
                Write-Info ("Stopping previous cloudflared process (pid {0})" -f $oldProc.Id)
                & taskkill.exe /PID $oldProc.Id /T /F 2>&1 | Out-Null
                Start-Sleep -Milliseconds 500
            }
        }
    }

    $outLog = Join-Path $LocalDir "cloudflared.out.log"
    $errLog = Join-Path $LocalDir "cloudflared.err.log"
    foreach ($logFile in @($outLog, $errLog)) {
        if (Test-Path $logFile) { Remove-Item -Path $logFile -Force -ErrorAction SilentlyContinue }
    }

    $targetUrl = "http://localhost:$WebPort"
    Write-Info "Starting cloudflared quick tunnel -> $targetUrl"
    $proc = Start-DetachedProcess -FilePath $exe -Arguments @("tunnel", "--url", $targetUrl, "--no-autoupdate") -OutLog $outLog -ErrLog $errLog -WorkingDirectory $RootDir

    $url = $null
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 1
        if ($proc.HasExited) { break }
        foreach ($logFile in @($outLog, $errLog)) {
            if (-not (Test-Path $logFile)) { continue }
            try {
                $text = Get-Content -Path $logFile -Raw -ErrorAction SilentlyContinue
            } catch {
                $text = $null
            }
            if ($text -and ($text -match 'https://[a-zA-Z0-9-]+\.trycloudflare\.com')) {
                $url = $Matches[0]
                break
            }
        }
        if ($url) { break }
    }

    if (-not $url) {
        Write-Warn ("Could not obtain a Cloudflare quick tunnel URL. Log: " + $errLog)
        if (-not $proc.HasExited) {
            & taskkill.exe /PID $proc.Id /T /F 2>&1 | Out-Null
        }
        return
    }

    Set-Content -Path $pidFile -Value $proc.Id -Encoding ascii
    Set-Content -Path (Join-Path $LocalDir "cloudflared.url") -Value $url -Encoding ascii
    $script:CloudflareUrl = $url
    Write-Info "Cloudflare URL: $url"
}

function Get-EnvValue([string]$Key) {
    if (-not (Test-Path $EnvFile)) { return "" }
    foreach ($line in (Get-Content -Path $EnvFile)) {
        $trim = $line.Trim()
        if ($trim -match ('^' + [regex]::Escape($Key) + '=(.*)$')) {
            $value = $Matches[1].Trim()
            if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
                $value = $value.Substring(1, $value.Length - 2)
            }
            return $value
        }
    }
    return ""
}

function Get-ConfiguredValue([string]$Key) {
    $processValue = [Environment]::GetEnvironmentVariable($Key, "Process")
    if (-not [string]::IsNullOrEmpty($processValue)) { return $processValue }
    return Get-EnvValue $Key
}

function Set-EnvValue([string]$Key, [string]$Value) {
    $lines = @()
    if (Test-Path $EnvFile) { $lines = @(Get-Content -Path $EnvFile) }
    $found = $false
    $out = @()
    foreach ($line in $lines) {
        if ($line -match ('^' + [regex]::Escape($Key) + '=')) {
            if (-not $found) {
                $out += ($Key + '="' + $Value + '"')
                $found = $true
            }
        } else {
            $out += $line
        }
    }
    if (-not $found) {
        $out += ($Key + '="' + $Value + '"')
    }
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllLines($EnvFile, [string[]]$out, $utf8NoBom)
}

function Import-EnvFile {
    if (-not (Test-Path $EnvFile)) { return }
    foreach ($line in (Get-Content -Path $EnvFile)) {
        $trim = $line.Trim()
        if (-not $trim -or $trim.StartsWith("#")) { continue }
        if ($trim -match '^([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
            $key = $Matches[1]
            $value = $Matches[2].Trim()
            if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
                $value = $value.Substring(1, $value.Length - 2)
            }
            if ([string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($key, "Process"))) {
                [Environment]::SetEnvironmentVariable($key, $value, "Process")
            }
        }
    }
}

function New-DevSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    return [Convert]::ToBase64String($bytes)
}

function Ensure-EnvFile {
    Write-Section "Local environment"
    $created = $false
    if (-not (Test-Path $EnvFile)) {
        Copy-Item -Path $EnvExample -Destination $EnvFile
        $created = $true
        Write-Info "Created .env from .env.example"
    } else {
        Write-Info "Using existing .env (not overwritten)"
    }

    $auth = Get-EnvValue "AUTH_SECRET"
    if ([string]::IsNullOrEmpty($auth) -or $auth -eq "replace-with-openssl-rand-base64-32") {
        Set-EnvValue "AUTH_SECRET" (New-DevSecret)
        Write-Info "Generated dev AUTH_SECRET in .env"
    }
    $pii = Get-EnvValue "PII_ENCRYPTION_KEY"
    if ([string]::IsNullOrEmpty($pii) -or $pii -eq "replace-with-openssl-rand-base64-32") {
        Set-EnvValue "PII_ENCRYPTION_KEY" (New-DevSecret)
        Write-Info "Generated dev PII_ENCRYPTION_KEY in .env"
    }
    if ($created) {
        Set-EnvValue "TARGET_DATABASE_URL" $ManagedDbUrl
        Write-Info "Configured TARGET_DATABASE_URL=$ManagedDbUrl"
    }
    if ([string]::IsNullOrEmpty((Get-EnvValue "SEED_DEMO_USERS"))) {
        Set-EnvValue "SEED_DEMO_USERS" "true"
        Write-Info "Enabled dev demo users for seeding (SEED_DEMO_USERS=true)"
    }
    if ([string]::IsNullOrEmpty((Get-EnvValue "SEED_DEMO_PASSWORD"))) {
        Set-EnvValue "SEED_DEMO_PASSWORD" $DemoPassword
        Write-Info "Set SEED_DEMO_PASSWORD for dev demo users"
    }
    $script:DemoPassword = Get-EnvValue "SEED_DEMO_PASSWORD"
    if ([string]::IsNullOrEmpty($DemoPassword)) { $script:DemoPassword = "Payroll@123" }
    Import-EnvFile
}

function Test-NodeVersionOk {
    if (-not (Test-Command "node")) { return $false }
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $version = (& node -p "process.versions.node" 2>&1 | Out-String).Trim()
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $old
    }
    if ($version -notmatch '^(\d+)\.(\d+)') { return $false }
    $major = [int]$Matches[1]
    $minor = [int]$Matches[2]
    return ($major -gt 20 -or ($major -eq 20 -and $minor -ge 19))
}

function Ensure-Winget {
    if (-not (Test-Command "winget")) {
        Fail "winget is required. Install App Installer from the Microsoft Store, then re-run."
    }
}

function Test-WingetInstalled([string]$Id) {
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $output = (& winget list --id $Id -e --accept-source-agreements 2>$null | Out-String)
        if ($LASTEXITCODE -ne 0) { return $false }
    } finally {
        $ErrorActionPreference = $old
    }
    return $output -match [regex]::Escape($Id)
}

function Install-WingetPackage([string]$Id, [string]$Label) {
    if (Test-WingetInstalled $Id) {
        if ($Upgrade) {
            $old = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            try {
                & winget upgrade --id $Id -e --source winget --accept-package-agreements --accept-source-agreements --silent | Out-Null
                if ($LASTEXITCODE -eq 0) { Write-Info "$Label upgraded" }
                else { Write-Info "$Label already current" }
            } finally {
                $ErrorActionPreference = $old
            }
        } else {
            Write-Info "$Label already installed"
        }
        Update-SessionPath
        return
    }
    if (-not (Confirm-Action "Install $Label with winget?")) {
        Fail "Install declined for $Label."
    }
    Write-Warn "Installing $Label"
    & winget install --id $Id -e --source winget --accept-package-agreements --accept-source-agreements --silent
    if ($LASTEXITCODE -ne 0) { Fail "winget failed to install $Label ($Id)." }
    Update-SessionPath
    if (-not (Test-WingetInstalled $Id)) {
        Fail "winget reported success but $Label ($Id) is not installed."
    }
    Write-Info "$Label installed"
}

function Ensure-WingetTool([string]$Command, [string]$Id, [string]$Label) {
    if (-not (Test-Command $Command)) {
        Install-WingetPackage $Id $Label
    } elseif ($Upgrade -and (Test-WingetInstalled $Id)) {
        Install-WingetPackage $Id $Label
    }
}

function Ensure-Node {
    if ((Test-Command "node") -and (Test-Command "npm") -and (Test-NodeVersionOk)) {
        Write-Info ("Node.js {0} already installed" -f ((& node --version 2>&1) | Out-String).Trim())
        return
    }
    Write-Warn "Node.js >=20.19 and npm are required (.nvmrc: 24)."
    Install-WingetPackage "OpenJS.NodeJS.LTS" "Node.js LTS"
    Update-SessionPath
    if (-not (Test-Command "node") -or -not (Test-Command "npm") -or -not (Test-NodeVersionOk)) {
        Fail "Node.js >=20.19 and npm are required after installation."
    }
}

function Install-BasePrereqs {
    Write-Section "Base prerequisites"
    Ensure-Winget
    Ensure-WingetTool "git" "Git.Git" "Git"
    Ensure-WingetTool "curl.exe" "cURL.cURL" "curl"
    Ensure-Node
    Update-SessionPath
}

function Validate-BasePrereqs {
    Write-Section "Validate base prerequisites"
    $missing = @()
    foreach ($name in @("git", "node", "npm")) {
        if (Test-Command $name) {
            Write-Info ("{0}: {1}" -f $name, (Get-ToolVersion $name))
        } else {
            Write-Warn "$name is still missing"
            $missing += $name
        }
    }
    if (-not (Test-NodeVersionOk)) {
        Write-Warn "Node.js >=20.19 is required"
        $missing += "node-version"
    }
    if ($missing.Count -gt 0) { Fail ("Base prerequisites are incomplete: " + ($missing -join ", ")) }
}

function Invoke-External {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @()
    )
    Write-Host ("+ {0} {1}" -f $FilePath, ($Arguments -join " "))
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        Fail ("Command failed ({0}): {1}" -f $LASTEXITCODE, $FilePath)
    }
}

function Invoke-Capture {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [switch]$AllowFailure
    )
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $output = (& $FilePath @Arguments 2>&1 | Out-String)
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $old
    }
    if (-not $AllowFailure -and $code -ne 0) {
        Fail ("Command failed ({0}): {1}`n{2}" -f $code, $FilePath, $output.Trim())
    }
    return @{ Output = $output.Trim(); Code = $code }
}

function Invoke-ExternalSoft {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [switch]$Quiet
    )
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        if ($Quiet) {
            & $FilePath @Arguments *> $null
        } else {
            & $FilePath @Arguments | Out-Null
        }
        return $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $old
    }
}

function Ensure-DockerRunning {
    Write-Section "Docker Desktop"
    if (-not (Test-Command "docker")) {
        # Docker Desktop may already be installed but its bin directory is not on PATH yet.
        $possibleDocker = @(
            (Join-Path $env:ProgramFiles "Docker\Docker\resources\bin\docker.exe"),
            (Join-Path ${env:ProgramFiles(x86)} "Docker\Docker\resources\bin\docker.exe"),
            (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\resources\bin\docker.exe")
        ) | Where-Object { $_ -and (Test-Path $_) }
        if ($possibleDocker) {
            $binDir = Split-Path $possibleDocker[0] -Parent
            $env:Path = $binDir + ";" + $env:Path
        }
    }
    if (-not (Test-Command "docker")) {
        Write-Warn "Docker Desktop is missing; installing Docker Desktop with winget."
        Install-WingetPackage "Docker.DockerDesktop" "Docker Desktop"
        Update-SessionPath
        foreach ($dockerBin in @(
            (Join-Path $env:ProgramFiles "Docker\Docker\resources\bin"),
            (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\resources\bin")
        )) {
            if (Test-Path (Join-Path $dockerBin "docker.exe")) {
                $env:Path = $dockerBin + ";" + $env:Path
            }
        }
    }
    if (-not (Test-Command "docker")) {
        Fail "Docker CLI was not found after installing Docker Desktop. Sign out/in or restart, then re-run."
    }
    Write-Info ("docker: " + (Invoke-Capture -FilePath "docker" -Arguments @("--version")).Output)
    $probe = Invoke-Capture -FilePath "docker" -Arguments @("info", "--format", "{{.ServerVersion}}") -AllowFailure
    if ($probe.Code -ne 0) {
        $desktopExe = @(
            (Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"),
            (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\Docker Desktop.exe")
        ) | Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($desktopExe) {
            Write-Warn "Docker Desktop is not running; starting it."
            Start-Process -FilePath $desktopExe | Out-Null
        } else {
            Write-Warn "Docker daemon is not running; waiting for it."
        }
        for ($i = 0; $i -lt 90; $i++) {
            Start-Sleep -Seconds 2
            $probe = Invoke-Capture -FilePath "docker" -Arguments @("info", "--format", "{{.ServerVersion}}") -AllowFailure
            if ($probe.Code -eq 0) { break }
        }
    }
    if ($probe.Code -ne 0) {
        Fail "Docker Desktop is not running. Start Docker Desktop and re-run."
    }
    Write-Info ("Docker daemon is running (server " + $probe.Output + ")")
}

function Install-PgClientWrappers {
    $binDir = Join-Path $LocalDir "bin"
    New-Item -ItemType Directory -Path $binDir -Force | Out-Null
    $csc = @(
        (Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"),
        (Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe")
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $csc) {
        Fail "Could not find csc.exe to build the PostgreSQL client wrappers."
    }
    $escape = {
        param([string]$Value)
        $Value.Replace("\", "\\").Replace('"', '\"')
    }
    $rootLiteral = & $escape $RootDir
    $containerLiteral = & $escape $DockerContainer
    $userLiteral = & $escape $PgUserLocal
    $csharp = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;

class PgDockerWrapper {
    const string Container = "$containerLiteral";
    const string DbUser = "$userLiteral";
    const string RootDir = "$rootLiteral";

    static string Quote(string value) {
        if (value.Length > 0 && value.IndexOfAny(new char[] { ' ', '\t', '"' }) < 0) return value;
        StringBuilder sb = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in value) {
            if (c == '\\') { slashes++; }
            else if (c == '"') {
                sb.Append('\\', slashes * 2 + 1);
                sb.Append('"');
                slashes = 0;
            } else {
                if (slashes > 0) { sb.Append('\\', slashes); }
                sb.Append(c);
                slashes = 0;
            }
        }
        if (slashes > 0) { sb.Append('\\', slashes * 2); }
        sb.Append('"');
        return sb.ToString();
    }

    static int RunDocker(List<string> args, string stdoutFile) {
        ProcessStartInfo psi = new ProcessStartInfo();
        psi.FileName = "docker.exe";
        List<string> quoted = new List<string>();
        foreach (string a in args) { quoted.Add(Quote(a)); }
        psi.Arguments = string.Join(" ", quoted.ToArray());
        psi.UseShellExecute = false;
        if (stdoutFile != null) { psi.RedirectStandardOutput = true; }
        Process p = Process.Start(psi);
        if (stdoutFile != null) {
            using (Stream output = p.StandardOutput.BaseStream)
            using (FileStream file = File.Create(stdoutFile)) {
                output.CopyTo(file);
            }
        }
        p.WaitForExit();
        return p.ExitCode;
    }

    static string ExtractDb(string value, string fallback) {
        if (value == null) return fallback;
        if (value.StartsWith("postgres://") || value.StartsWith("postgresql://")) {
            int scheme = value.IndexOf("://");
            int slash = value.IndexOf('/', scheme + 3);
            if (slash < 0) return "postgres";
            int query = value.IndexOf('?', slash + 1);
            string db = query < 0 ? value.Substring(slash + 1) : value.Substring(slash + 1, query - slash - 1);
            return db.Length == 0 ? "postgres" : Uri.UnescapeDataString(db);
        }
        return value;
    }

    static string CopyToContainer(string hostPath) {
        if (!File.Exists(hostPath)) return hostPath;
        string full = Path.GetFullPath(hostPath);
        string rootFull = Path.GetFullPath(RootDir).TrimEnd('\\') + "\\";
        if (full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase)) {
            return "/work/" + full.Substring(rootFull.Length).Replace('\\', '/');
        }
        string tmp = "/tmp/payroll-wrapper-" + Guid.NewGuid().ToString("N") + "-" + Path.GetFileName(hostPath);
        RunDocker(new List<string> { "cp", hostPath, Container + ":" + tmp }, null);
        return tmp;
    }

    static int RunPsql(string[] args) {
        List<string> rest = new List<string>();
        string db = "postgres";
        int i = 0;
        while (i < args.Length) {
            string a = args[i];
            if ((a == "--dbname" || a == "-d") && i + 1 < args.Length) {
                db = ExtractDb(args[i + 1], db); i += 2; continue;
            }
            if (a.StartsWith("--dbname=")) { db = ExtractDb(a.Substring(9), db); i++; continue; }
            if (a.StartsWith("-d") && a.Length > 2) { db = ExtractDb(a.Substring(2), db); i++; continue; }
            if ((a == "-h" || a == "--host" || a == "-p" || a == "--port" || a == "-U" || a == "--username") && i + 1 < args.Length) {
                i += 2; continue;
            }
            if (a.StartsWith("--host=") || a.StartsWith("--port=") || a.StartsWith("--username=")) { i++; continue; }
            if (a.StartsWith("postgres://") || a.StartsWith("postgresql://")) { db = ExtractDb(a, db); i++; continue; }
            if ((a == "-f" || a == "--file") && i + 1 < args.Length) {
                rest.Add(a); rest.Add(CopyToContainer(args[i + 1])); i += 2; continue;
            }
            if (a.StartsWith("--file=")) { rest.Add("--file=" + CopyToContainer(a.Substring(7))); i++; continue; }
            rest.Add(a); i++;
        }
        List<string> dockerArgs = new List<string> { "exec", "-i", Container, "psql", "-U", DbUser, "-d", db };
        dockerArgs.AddRange(rest);
        return RunDocker(dockerArgs, null);
    }

    static int RunPgDump(string[] args) {
        List<string> rest = new List<string>();
        string db = "postgres";
        string outFile = null;
        int i = 0;
        while (i < args.Length) {
            string a = args[i];
            if ((a == "--dbname" || a == "-d") && i + 1 < args.Length) {
                db = ExtractDb(args[i + 1], db); i += 2; continue;
            }
            if (a.StartsWith("--dbname=")) { db = ExtractDb(a.Substring(9), db); i++; continue; }
            if (a.StartsWith("-d") && a.Length > 2) { db = ExtractDb(a.Substring(2), db); i++; continue; }
            if ((a == "--file" || a == "-f") && i + 1 < args.Length) { outFile = args[i + 1]; i += 2; continue; }
            if (a.StartsWith("--file=")) { outFile = a.Substring(7); i++; continue; }
            if (a.StartsWith("postgres://") || a.StartsWith("postgresql://")) { db = ExtractDb(a, db); i++; continue; }
            rest.Add(a); i++;
        }
        List<string> dockerArgs = new List<string> { "exec", Container, "pg_dump", "-U", DbUser, "-d", db };
        dockerArgs.AddRange(rest);
        if (outFile != null) { return RunDocker(dockerArgs, outFile); }
        return RunDocker(dockerArgs, null);
    }

    static int RunPgRestore(string[] args) {
        List<string> rest = new List<string>();
        string db = "postgres";
        int i = 0;
        while (i < args.Length) {
            string a = args[i];
            if ((a == "--dbname" || a == "-d") && i + 1 < args.Length) {
                db = ExtractDb(args[i + 1], db); i += 2; continue;
            }
            if (a.StartsWith("--dbname=")) { db = ExtractDb(a.Substring(9), db); i++; continue; }
            if (a.StartsWith("-d") && a.Length > 2) { db = ExtractDb(a.Substring(2), db); i++; continue; }
            if (a.StartsWith("postgres://") || a.StartsWith("postgresql://")) { db = ExtractDb(a, db); i++; continue; }
            if (!a.StartsWith("-") && File.Exists(a)) { rest.Add(CopyToContainer(a)); i++; continue; }
            rest.Add(a); i++;
        }
        List<string> dockerArgs = new List<string> { "exec", Container, "pg_restore", "-U", DbUser, "-d", db };
        dockerArgs.AddRange(rest);
        return RunDocker(dockerArgs, null);
    }

    static int Main(string[] args) {
        string exe = Path.GetFileNameWithoutExtension(Process.GetCurrentProcess().MainModule.FileName).ToLowerInvariant();
        if (exe == "psql") return RunPsql(args);
        if (exe == "pg_dump") return RunPgDump(args);
        if (exe == "pg_restore") return RunPgRestore(args);
        Console.Error.WriteLine("Unsupported wrapper name: " + exe);
        return 2;
    }
}
"@
    $source = Join-Path $binDir "pg-wrapper.cs"
    $exe = Join-Path $binDir "pg-wrapper.exe"
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($source, $csharp, $utf8NoBom)
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $csc /nologo /target:exe /out:$exe $source | Out-Host
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $old
    }
    if ($code -ne 0 -or -not (Test-Path $exe)) {
        Fail "Failed to compile the PostgreSQL Docker client wrappers."
    }
    foreach ($name in @("psql.exe", "pg_dump.exe", "pg_restore.exe")) {
        Copy-Item -Path $exe -Destination (Join-Path $binDir $name) -Force
    }
    $script:PgBin = $binDir
    $script:PsqlExe = Join-Path $binDir "psql.exe"
    $script:PgDumpExe = Join-Path $binDir "pg_dump.exe"
    $script:PgRestoreExe = Join-Path $binDir "pg_restore.exe"
    $env:Path = $binDir + ";" + $env:Path
    $env:PSQL_BIN = $script:PsqlExe
    $env:PG_DUMP_BIN = $script:PgDumpExe
    $env:PG_RESTORE_BIN = $script:PgRestoreExe
    Write-Info "PostgreSQL client wrappers ready in $binDir (psql, pg_dump, pg_restore -> Docker container $DockerContainer)"
}

function Test-PsqlConnection([string]$Url) {
    $res = Invoke-Capture -FilePath $script:PsqlExe -Arguments @($Url, "-X", "-tAc", "select 1") -AllowFailure
    return ($res.Code -eq 0)
}

function Invoke-PsqlScalar([string]$Url, [string]$Sql) {
    $res = Invoke-Capture -FilePath $script:PsqlExe -Arguments @($Url, "-X", "-tAc", $Sql)
    return $res.Output.Trim()
}

function Test-ManagedDatabaseUrl([string]$Url) {
    if ([string]::IsNullOrWhiteSpace($Url)) { return $true }
    try {
        $uri = [uri]$Url
    } catch {
        return $false
    }
    if ($uri.Scheme -ne "postgresql") { return $false }
    if ($uri.Host -ne "localhost" -and $uri.Host -ne "127.0.0.1") { return $false }
    $pathDb = $uri.AbsolutePath.Trim("/")
    if ($pathDb -ne $PgDatabase) { return $false }
    return ($uri.Port -eq 5432 -or $uri.Port -eq 55432 -or $uri.Port -eq 55433 -or $uri.Port -eq 55440 -or $uri.Port -eq [int]$PgPort)
}

function Ensure-DockerPostgres {
    New-Item -ItemType Directory -Path $LocalDir -Force | Out-Null
    Ensure-DockerRunning

    $exists = (Invoke-Capture -FilePath "docker" -Arguments @("inspect", $DockerContainer) -AllowFailure).Code -eq 0
    if ($exists) {
        $portInfo = (Invoke-Capture -FilePath "docker" -Arguments @("inspect", "-f", "{{json .HostConfig.PortBindings}}", $DockerContainer) -AllowFailure).Output.Trim()
        $existingPort = $null
        if ($portInfo -match '"HostPort"\s*:\s*"(\d+)"') { $existingPort = $Matches[1] }
        $envLines = (Invoke-Capture -FilePath "docker" -Arguments @("inspect", "-f", "{{range .Config.Env}}{{println .}}{{end}}", $DockerContainer)).Output -split "`r?`n"
        foreach ($line in $envLines) {
            if ($line -match '^POSTGRES_USER=(.+)$') { $script:PgUserLocal = $Matches[1].Trim() }
            if ($line -match '^POSTGRES_DB=(.+)$') { $script:PgDatabase = $Matches[1].Trim() }
        }
        if ($existingPort -ne $PgPort) {
            Write-Info "Recreating container $DockerContainer on free port $PgPort (currently $existingPort); data volume $DockerVolume is preserved"
            Invoke-External -FilePath "docker" -Arguments @("rm", "-f", $DockerContainer)
            $exists = $false
        } else {
            $running = (Invoke-Capture -FilePath "docker" -Arguments @("inspect", "-f", "{{.State.Running}}", $DockerContainer)).Output.Trim()
            if ($running -ne "true") {
                Write-Info "Starting existing Docker container $DockerContainer"
                Invoke-External -FilePath "docker" -Arguments @("start", $DockerContainer)
            } else {
                Write-Info "Docker container $DockerContainer already running on localhost:$PgPort"
            }
        }
    }
    if (-not $exists) {
        Write-Info "Creating Docker Desktop PostgreSQL 16 container $DockerContainer on localhost:$PgPort"
        [void](Invoke-Capture -FilePath "docker" -Arguments @("volume", "create", $DockerVolume) -AllowFailure)
        Invoke-External -FilePath "docker" -Arguments @(
            "run", "-d",
            "--name", $DockerContainer,
            "--restart", "unless-stopped",
            "-e", "POSTGRES_USER=$PgUserLocal",
            "-e", "POSTGRES_DB=$PgDatabase",
            "-e", "POSTGRES_PASSWORD=dev-only-password",
            "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
            "-p", "127.0.0.1:${PgPort}:5432",
            "-v", "${DockerVolume}:/var/lib/postgresql/data",
            "-v", "${RootDir}:/work",
            $DockerImage
        )
    }

    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        if ((Invoke-Capture -FilePath "docker" -Arguments @("exec", $DockerContainer, "pg_isready", "-U", $PgUserLocal, "-d", "postgres") -AllowFailure).Code -eq 0) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        Fail "PostgreSQL 16 container $DockerContainer did not become ready on port $PgPort."
    }

    $existsRes = Invoke-Capture -FilePath "docker" -Arguments @(
        "exec", $DockerContainer, "psql", "-U", $PgUserLocal, "-d", "postgres", "-X", "-tAc",
        "SELECT 1 FROM pg_database WHERE datname = '$PgDatabase';"
    )
    if ($existsRes.Output.Trim() -ne "1") {
        Invoke-External -FilePath "docker" -Arguments @("exec", $DockerContainer, "createdb", "-U", $PgUserLocal, $PgDatabase)
        Write-Info "Created database $PgDatabase"
    } else {
        Write-Info "Database $PgDatabase already exists"
    }

    $script:ManagedDbUrl = "postgresql://$([uri]::EscapeDataString($PgUserLocal))@127.0.0.1:$PgPort/$PgDatabase"
    Install-PgClientWrappers
}

function Validate-DatabaseConnection([string]$Url) {
    $version = Invoke-PsqlScalar -Url $Url -Sql "SHOW server_version_num;"
    $major = [int]([double]$version / 10000)
    if ($major -ne 16) {
        Fail "TARGET_DATABASE_URL must point at PostgreSQL 16; server is major version $major."
    }
    $canCreate = Invoke-PsqlScalar -Url $Url -Sql "SELECT CASE WHEN rolsuper OR rolcreatedb THEN 1 ELSE 0 END FROM pg_roles WHERE rolname = current_user;"
    if ($canCreate.Trim() -ne "1") {
        Fail "The PostgreSQL role in TARGET_DATABASE_URL needs CREATEDB for the test suite."
    }
    Write-Info "PostgreSQL 16 reachable; role can create test databases"
}

function Configure-Database {
    Write-Section "Database container and migrations"
    $dbUrl = Get-ConfiguredValue "TARGET_DATABASE_URL"
    if ([string]::IsNullOrEmpty($dbUrl)) { $dbUrl = $ManagedDbUrl }

    if (Test-ManagedDatabaseUrl $dbUrl) {
        Ensure-DockerPostgres
        $dbUrl = $script:ManagedDbUrl
        if ((Get-EnvValue "TARGET_DATABASE_URL") -ne $dbUrl) {
            Set-EnvValue "TARGET_DATABASE_URL" $dbUrl
        }
        $env:TARGET_DATABASE_URL = $dbUrl
    } else {
        Ensure-DockerPostgres
        Fail "TARGET_DATABASE_URL points at a custom server ($dbUrl). The dev setup script now uses Docker Desktop PostgreSQL; clear TARGET_DATABASE_URL in .env to use the managed container."
    }

    $env:TARGET_DATABASE_URL = $dbUrl
    Validate-DatabaseConnection $dbUrl

    $prismaCmd = Join-Path $RootDir "node_modules\.bin\prisma.cmd"
    if (-not (Test-Path $prismaCmd)) {
        Fail "Prisma CLI not found at $prismaCmd. Install dependencies first."
    }
    Invoke-External -FilePath $prismaCmd -Arguments @("migrate", "deploy")
    Invoke-External -FilePath "npm.cmd" -Arguments @("run", "db:seed")

    $tables = Invoke-PsqlScalar -Url $dbUrl -Sql "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';"
    $migrations = Invoke-PsqlScalar -Url $dbUrl -Sql 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;'
    $seedOrg = Invoke-PsqlScalar -Url $dbUrl -Sql "SELECT count(*) FROM organization WHERE id = '00000000-0000-0000-0000-000000000001';"
    if ([int]$tables -le 0) { Fail "Database has no public tables after migrate deploy." }
    if ([int]$migrations -le 0) { Fail "No finished Prisma migrations found in _prisma_migrations." }
    if ([int]$seedOrg -ne 1) { Fail "Fixture organization row is missing after db:seed." }
    Write-Info ("Database validated: {0} tables, {1} finished migration(s), fixture organization seeded" -f $tables, $migrations)

    $adminEmail = Get-EnvValue "SEED_ADMIN_EMAIL"
    if (-not [string]::IsNullOrEmpty($adminEmail)) {
        $escaped = $adminEmail.Replace("'", "''")
        $adminCount = Invoke-PsqlScalar -Url $dbUrl -Sql "SELECT count(*) FROM user_account WHERE email = '$escaped' AND role = 'SUPER_ADMIN';"
        if ([int]$adminCount -lt 1) {
            Fail "SEED_ADMIN_EMAIL is set but no seeded SUPER_ADMIN user was found."
        }
        Write-Info "Seeded admin user verified: $adminEmail"
    }
}

function Install-NodeDeps {
    Write-Section "Node dependencies"
    $needInstall = $false
    $lock = Join-Path $RootDir "package-lock.json"
    $hiddenLock = Join-Path $RootDir "node_modules\.package-lock.json"
    if ($Upgrade -or -not (Test-Path (Join-Path $RootDir "node_modules")) -or -not (Test-Path $hiddenLock)) {
        $needInstall = $true
    } elseif ((Get-Item $lock).LastWriteTimeUtc -gt (Get-Item $hiddenLock).LastWriteTimeUtc) {
        $needInstall = $true
    }
    if ($needInstall) {
        Invoke-External -FilePath "npm.cmd" -Arguments @("ci", "--no-audit", "--no-fund")
    } else {
        Write-Info "node_modules is up to date; skipping npm ci (use -Upgrade to reinstall)"
    }
    Invoke-External -FilePath "npm.cmd" -Arguments @("run", "db:generate")
}

function Run-WebChecks {
    Write-Section "Web verification"
    Invoke-External -FilePath "npm.cmd" -Arguments @("run", "type-check")
    Invoke-External -FilePath "npm.cmd" -Arguments @("run", "lint")
    if (-not $SkipDb) {
        Write-Info "Running tests against temporary databases created on $env:TARGET_DATABASE_URL"
        Invoke-External -FilePath "npm.cmd" -Arguments @("test")
    } else {
        Write-Warn "Database setup skipped; npm test was not run."
    }
    Invoke-External -FilePath "npm.cmd" -Arguments @("run", "audit")
    Invoke-External -FilePath "npm.cmd" -Arguments @("run", "build")
    if (-not (Test-Path (Join-Path $RootDir ".next\BUILD_ID"))) {
        Fail "Next.js production build did not produce .next\BUILD_ID."
    }
    Write-Info ("Next.js production build: " + (Join-Path $RootDir ".next"))
}

function Get-JavaMajor {
    if (-not (Test-Command "java")) { return 0 }
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $text = (& $env:ComSpec /d /c "java -version 2>&1" | Out-String)
    } finally {
        $ErrorActionPreference = $old
    }
    if ($text -match 'version "(\d+)(?:\.(\d+))?') {
        $first = [int]$Matches[1]
        if ($first -eq 1 -and $Matches[2]) { return [int]$Matches[2] }
        return $first
    }
    return 0
}

function Find-JavaHome {
    $java = Get-Command "java" -ErrorAction SilentlyContinue
    if ($java) {
        $bin = Split-Path $java.Source -Parent
        $jdkHome = Split-Path $bin -Parent
        if (Test-Path (Join-Path $jdkHome "bin\java.exe")) { return $jdkHome }
    }
    foreach ($pattern in @(
        "C:\Program Files\Eclipse Adoptium\jdk-17*",
        "C:\Program Files\Java\jdk-17*",
        "C:\Program Files\Microsoft\jdk-17*",
        "C:\Program Files\Eclipse Adoptium\jdk-21*",
        "C:\Program Files\Java\jdk-21*"
    )) {
        $found = Get-ChildItem -Path $pattern -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { return $found.FullName }
    }
    return $null
}

function Ensure-Java {
    Write-Section "Java 17+"
    if ((Get-JavaMajor) -ge 17) {
        Write-Info "Java already installed"
    } else {
        Install-WingetPackage "EclipseAdoptium.Temurin.17.JDK" "Temurin JDK 17"
        Update-SessionPath
    }
    $script:JavaHome = Find-JavaHome
    if (-not $script:JavaHome) {
        Fail "Could not locate JAVA_HOME after installing the JDK."
    }
    $env:JAVA_HOME = $script:JavaHome
    $env:Path = (Join-Path $script:JavaHome "bin") + ";" + $env:Path
    [Environment]::SetEnvironmentVariable("JAVA_HOME", $script:JavaHome, "User")
}

function Validate-Java {
    Write-Section "Validate Java"
    $major = Get-JavaMajor
    if ($major -lt 17) { Fail "Java 17+ is required; found major version $major." }
    $javaExe = Join-Path $script:JavaHome "bin\java.exe"
    if (-not (Test-Path $javaExe)) { Fail "JAVA_HOME does not contain bin\java.exe: $($script:JavaHome)" }
    Write-Info "Java major version $major"
    Write-Info "JAVA_HOME=$($script:JavaHome)"
}

function Find-SdkManagerPath {
    $roots = @()
    if ($env:ANDROID_HOME) { $roots += $env:ANDROID_HOME }
    if ($env:LOCALAPPDATA) { $roots += (Join-Path $env:LOCALAPPDATA "Android\Sdk") }
    foreach ($root in $roots) {
        $candidate = Join-Path $root "cmdline-tools\latest\bin\sdkmanager.bat"
        if (Test-Path $candidate) { return $candidate }
    }
    $cmd = Get-Command "sdkmanager.bat" -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Install-AndroidCmdlineTools {
    $sdkRoot = $script:SdkRoot
    $url = "https://dl.google.com/android/repository/commandlinetools-win-$CmdlineToolsVersion`_latest.zip"
    $tmp = Join-Path $env:TEMP ("payroll-cmdline-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $tmp -Force | Out-Null
    $zip = Join-Path $tmp "tools.zip"
    Write-Info "Downloading $url"
    try {
        Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
        Expand-Archive -Path $zip -DestinationPath $tmp -Force
        $tools = Join-Path $tmp "cmdline-tools"
        if (-not (Test-Path $tools)) { Fail "The command-line tools archive did not contain cmdline-tools." }
        $parent = Join-Path $sdkRoot "cmdline-tools"
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
        $latest = Join-Path $parent "latest"
        if (Test-Path $latest) { Remove-Item -Path $latest -Recurse -Force }
        Move-Item -Path $tools -Destination $latest
    } finally {
        if (Test-Path $tmp) { Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    }
    $script:SdkManager = Join-Path $sdkRoot "cmdline-tools\latest\bin\sdkmanager.bat"
    if (-not (Test-Path $script:SdkManager)) {
        Fail "The Android command-line tools archive did not contain sdkmanager.bat."
    }
    Write-Info "Installed sdkmanager at $($script:SdkManager)"
}

function Invoke-SdkManager {
    param([string[]]$SdkArgs)
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $script:SdkManager --sdk_root=$script:SdkRoot @SdkArgs 2>&1 | ForEach-Object { Write-Host $_ }
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $old
    }
    if ($code -ne 0) { Fail ("sdkmanager failed: " + ($SdkArgs -join " ")) }
}

function Install-Emulator {
    $abi = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64-v8a" } else { "x86_64" }
    $image = "system-images;android-$($script:CompileSdk);google_apis;$abi"
    $needed = @()
    if (-not (Test-Path (Join-Path $script:SdkRoot "emulator\emulator.exe"))) { $needed += "emulator" }
    if (-not (Test-Path (Join-Path $script:SdkRoot "system-images\android-$($script:CompileSdk)\google_apis\$abi"))) { $needed += $image }
    if ($needed.Count -eq 0) {
        Write-Info "Emulator and $image already present; no download"
    } else {
        Write-Info ("Installing missing emulator packages: " + ($needed -join ", "))
        Invoke-SdkManager $needed
    }
    $avdManager = Join-Path $script:SdkRoot "cmdline-tools\latest\bin\avdmanager.bat"
    if (-not (Test-Path $avdManager)) {
        Write-Warn "avdmanager not found; emulator image installed but AVD not created."
        return
    }
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $avds = (& $avdManager list avd 2>&1 | Out-String)
    } finally {
        $ErrorActionPreference = $old
    }
    if ($avds -notmatch "Name: payroll_api_$($script:CompileSdk)") {
        Write-Info "Creating AVD payroll_api_$($script:CompileSdk)"
        "no" | & $avdManager create avd -n "payroll_api_$($script:CompileSdk)" -k $image -d pixel_7 --force
    } else {
        Write-Info "AVD payroll_api_$($script:CompileSdk) already exists"
    }
}

function Ensure-AndroidSdk {
    Write-Section "Android SDK"
    if ($env:ANDROID_HOME) {
        $script:SdkRoot = $env:ANDROID_HOME
    } elseif ($env:LOCALAPPDATA) {
        $script:SdkRoot = Join-Path $env:LOCALAPPDATA "Android\Sdk"
    } else {
        Fail "LOCALAPPDATA is not set; set ANDROID_HOME and re-run."
    }
    New-Item -ItemType Directory -Path $script:SdkRoot -Force | Out-Null
    $script:SdkManager = Find-SdkManagerPath
    if (-not $script:SdkManager) {
        Install-AndroidCmdlineTools
    } else {
        Write-Info "Using sdkmanager at $($script:SdkManager)"
    }

    Write-Info "Accepting Android SDK licenses"
    $answers = 1..50 | ForEach-Object { "y" }
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $answers | & $script:SdkManager --sdk_root=$script:SdkRoot --licenses 2>&1 | Out-Null
    } finally {
        $ErrorActionPreference = $old
    }

    $gradleFile = Join-Path $AndroidDir "app\build.gradle.kts"
    $line = Select-String -Path $gradleFile -Pattern 'compileSdk\s*=\s*(\d+)' | Select-Object -First 1
    if ($line) { $script:CompileSdk = $line.Matches[0].Groups[1].Value }
    $packages = @()
    if (-not (Test-Path (Join-Path $script:SdkRoot "platform-tools\adb.exe"))) { $packages += "platform-tools" }
    if (-not (Test-Path (Join-Path $script:SdkRoot "platforms\android-$($script:CompileSdk)"))) { $packages += "platforms;android-$($script:CompileSdk)" }
    if (-not (Test-Path (Join-Path $script:SdkRoot "build-tools\$($script:CompileSdk).0.0"))) { $packages += "build-tools;$($script:CompileSdk).0.0" }
    if ($packages.Count -eq 0) {
        Write-Info "Android SDK packages already present; no download"
    } else {
        Write-Info ("Installing missing Android packages: " + ($packages -join ", "))
        Invoke-SdkManager $packages
    }
    if ($WithEmulator) { Install-Emulator }
}

function Validate-AndroidSdk {
    Write-Section "Validate Android SDK"
    if (-not (Test-Path $script:SdkRoot)) { Fail "ANDROID_HOME is not a directory." }
    if (-not (Test-Path $script:SdkManager)) { Fail "sdkmanager is missing after installation." }
    $adb = Join-Path $script:SdkRoot "platform-tools\adb.exe"
    if (-not (Test-Path $adb)) { Fail "platform-tools\adb.exe is missing." }
    $platform = Join-Path $script:SdkRoot "platforms\android-$($script:CompileSdk)"
    if (-not (Test-Path $platform)) { Fail "platforms;android-$($script:CompileSdk) is missing." }
    $buildTools = Join-Path $script:SdkRoot "build-tools\$($script:CompileSdk).0.0"
    if (-not (Test-Path $buildTools)) { Fail "build-tools;$($script:CompileSdk).0.0 is missing." }
    Write-Info "sdkmanager: $($script:SdkManager)"
    Write-Info "adb: $adb"
    Write-Info "platform: android-$($script:CompileSdk)"
    Write-Info "build-tools: $($script:CompileSdk).0.0"
}

function Add-UserPath([string]$PathToAdd) {
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @()
    if ($userPath) { $parts = $userPath -split ";" }
    if ($parts -notcontains $PathToAdd) {
        $parts += $PathToAdd
        [Environment]::SetEnvironmentVariable("Path", ($parts -join ";"), "User")
    }
    if (($env:Path -split ";") -notcontains $PathToAdd) {
        $env:Path = $PathToAdd + ";" + $env:Path
    }
}

function Set-AndroidEnvironment {
    Write-Section "Android project"
    [Environment]::SetEnvironmentVariable("ANDROID_HOME", $script:SdkRoot, "User")
    [Environment]::SetEnvironmentVariable("ANDROID_SDK_ROOT", $script:SdkRoot, "User")
    $env:ANDROID_HOME = $script:SdkRoot
    $env:ANDROID_SDK_ROOT = $script:SdkRoot
    Add-UserPath (Join-Path $script:SdkRoot "platform-tools")
    Add-UserPath (Join-Path $script:SdkRoot "emulator")
    Write-Info "ANDROID_HOME=$($script:SdkRoot)"

    $file = Join-Path $AndroidDir "local.properties"
    $lines = @()
    if (Test-Path $file) {
        $lines = @(Get-Content $file | Where-Object { $_ -notmatch '^\s*sdk\.dir\s*=' })
    }
    $lines += "sdk.dir=" + ($script:SdkRoot -replace '\\', '/')
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllLines($file, [string[]]$lines, $utf8NoBom)
    Write-Info "Set sdk.dir in android/local.properties"
}

function Validate-AndroidProject {
    Write-Section "Validate Android project"
    $gradlew = Join-Path $AndroidDir "gradlew.bat"
    if (-not (Test-Path $gradlew)) { Fail "android/gradlew.bat is missing." }
    if ($env:ANDROID_HOME -ne $script:SdkRoot) { Fail "ANDROID_HOME is not set in this session." }
    $file = Join-Path $AndroidDir "local.properties"
    $sdkLine = "sdk.dir=" + ($script:SdkRoot -replace '\\', '/')
    $content = Get-Content $file -Raw
    if ($content -notmatch [regex]::Escape($sdkLine)) { Fail "android/local.properties does not point at $($script:SdkRoot)." }
    Write-Info "gradlew.bat present"
    Write-Info "ANDROID_HOME exported for this session and the user"
    Write-Info "local.properties sdk.dir verified"
}

function Build-Android {
    Write-Section "Gradle unit tests and debug build"
    Write-Warn "The first Gradle run downloads the wrapper, plugins and dependencies (can take 10+ minutes)."
    Push-Location $AndroidDir
    try {
        Invoke-External -FilePath ".\gradlew.bat" -Arguments @("--version")
        Invoke-External -FilePath ".\gradlew.bat" -Arguments @("testDebugUnitTest", ":app:assembleDebug", "--console=plain")
    } finally {
        Pop-Location
    }
    Write-Info "Android unit tests and debug build completed"
}

function Validate-AndroidBuild {
    Write-Section "Validate Android build"
    $apk = Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"
    if (-not (Test-Path $apk)) { Fail "Debug APK was not produced at $apk." }
    if ((Get-Item $apk).Length -le 0) { Fail "Debug APK is empty at $apk." }
    $size = [math]::Round((Get-Item $apk).Length / 1MB, 1)
    Write-Info "APK: $apk ($size MB)"

    $xmlFiles = @(Get-ChildItem -Path $AndroidDir -Recurse -Filter "*.xml" -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match '\\build\\test-results\\testDebugUnitTest\\' })
    if ($xmlFiles.Count -eq 0) { Fail "No Android unit test XML reports were found." }
    $failed = $false
    foreach ($file in $xmlFiles) {
        $text = Get-Content $file.FullName -Raw
        if ($text -match 'failures="[1-9]|errors="[1-9]') { $failed = $true }
    }
    if ($failed) { Fail "Android unit test XML reports contain failures or errors." }
    Write-Info ("Android unit test reports: {0} XML file(s), no failures/errors" -f $xmlFiles.Count)

    $adb = Join-Path $script:SdkRoot "platform-tools\adb.exe"
    if (Test-Path $adb) {
        $adbVersion = (Invoke-Capture -FilePath $adb -Arguments @("version") -AllowFailure).Output -split "`n" | Select-Object -First 1
        Write-Info ("adb: " + $adbVersion)
    }
}

function Check-Readiness {
    Write-Section "Readiness"
    if (Test-Path $EnvFile) { Write-Info ".env exists" }
    else { Write-Warn ".env will be created from .env.example with generated dev secrets" }
    if ((Test-Command "node") -and (Test-Command "npm") -and (Test-NodeVersionOk)) {
        Write-Info ("node {0}, npm v{1}" -f ((& node --version 2>&1) | Out-String).Trim(), ((& npm --version 2>&1) | Out-String).Trim())
    } else {
        Write-Warn "Node.js >=20.19 or npm is missing (package.json engines; .nvmrc uses 24)"
    }
    if (Test-Command "docker") { Write-Info ("Docker CLI: " + (Invoke-Capture -FilePath "docker" -Arguments @("--version") -AllowFailure).Output) }
    else { Write-Warn "Docker Desktop is missing; the script will install it with winget" }
    if (Test-Path (Join-Path $RootDir "node_modules")) { Write-Info "node_modules present" }
    else { Write-Warn "node_modules is missing; npm ci will run" }
    if (Test-Path (Join-Path $AndroidDir "gradlew.bat")) { Write-Info "Android Gradle wrapper present" }
    else { Write-Warn "android\gradlew.bat is missing" }
    if (Test-Path (Join-Path $AndroidDir "local.properties")) {
        Write-Host ("local.properties: {0}" -f ((Get-Content (Join-Path $AndroidDir "local.properties")) -join " "))
    } else {
        Write-Warn "android\local.properties is missing; it will be written"
    }
    $javaMajor = Get-JavaMajor
    if ($javaMajor -ge 17) { Write-Info "Java major version $javaMajor" }
    else { Write-Warn "Java 17+ is missing (found $javaMajor)" }
    if (Find-SdkManagerPath) { Write-Info "sdkmanager found" }
    else { Write-Warn "sdkmanager not found; the script will download the Android command-line tools" }
    if (Test-Command "docker") {
        $envUrl = Get-EnvValue "TARGET_DATABASE_URL"
        if ($envUrl) {
            $server = (Invoke-Capture -FilePath "docker" -Arguments @("info", "--format", "{{.ServerVersion}}") -AllowFailure)
            if ($server.Code -eq 0) {
                Write-Info "Docker Desktop is running; TARGET_DATABASE_URL will use the managed container during setup: $envUrl"
            } else {
                Write-Warn "Docker Desktop is not running; start it before setup."
            }
        }
    }
    Write-Section "Check complete"
    Write-Host "No changes were made. Run without -Check to install, migrate, seed and build."
}

function Show-Summary {
    Write-Section "Ready"
    $displayUrl = $env:TARGET_DATABASE_URL
    if ($displayUrl) {
        $displayUrl = $displayUrl -replace '(://[^:/@]+):[^@]*@', '$1:***@'
    }
    if ($SkipWeb) {
        Write-Warn ("Web server not started (-SkipWeb). Start it manually: cd {0}; npm run dev   # port {1}" -f $RootDir, $WebPort)
    } elseif ($script:WebReused) {
        Write-Host ("Web server:      already running on port {0} (pid {1}; not managed by this script)" -f $WebPort, $script:WebPid)
    } elseif ($script:WebPid) {
        $modeLabel = if ($WebMode -eq "start") { "production" } else { "dev" }
        Write-Host ("Web server:      running in background ({0} mode, pid {1})" -f $modeLabel, $script:WebPid)
        Write-Host ("Web logs:        {0}, {1}" -f (Join-Path $LocalDir "web.out.log"), (Join-Path $LocalDir "web.err.log"))
        Write-Host ("Web PID file:    {0}" -f (Join-Path $LocalDir "web.pid"))
        Write-Host ("Manual dev:      cd {0}; npm run dev   # port {1}" -f $RootDir, $WebPort)
    } else {
        Write-Host ("Web dev server:  cd {0}; npm run dev   # port {1}" -f $RootDir, $WebPort)
    }
    Write-Host ("Web URL:         http://localhost:{0}" -f $WebPort)
    if ($script:CloudflareUrl) {
        Write-Host ("Cloudflare URL:  {0}" -f $script:CloudflareUrl)
        Write-Host ("Cloudflare login: {0}/login" -f $script:CloudflareUrl)
    } elseif (-not $SkipWeb) {
        Write-Warn "Cloudflare quick tunnel URL unavailable (see .local\cloudflared.err.log)."
    }
    if (-not $SkipDb) {
        Write-Host ("PostgreSQL:      {0}" -f $(if ($displayUrl) { $displayUrl } else { "see .env" }))
        Write-Host ("Docker:          container {0} ({1})" -f $DockerContainer, $DockerImage)
        Write-Host ("PSQL_BIN:        {0}" -f $script:PsqlExe)
        if ((Get-EnvValue "SEED_DEMO_USERS") -match '^(true|1)$') {
            $seedPassword = Get-EnvValue "SEED_DEMO_PASSWORD"
            if ([string]::IsNullOrEmpty($seedPassword)) { $seedPassword = $DemoPassword }
            Write-Host ""
            Write-Host "Seeded dev credentials (one per user type):"
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "Role", "Email", "Mobile", "Password")
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "----", "-----", "------", "--------")
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "SUPER_ADMIN", "superadmin@payroll.local", "9000000001", $seedPassword)
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "ADMIN", "admin@payroll.local", "9000000002", $seedPassword)
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "SUPERVISOR", "supervisor@payroll.local", "9000000003", $seedPassword)
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "EMPLOYEE", "employee@payroll.local", "9000000004", $seedPassword)
            Write-Host ("  {0,-12} {1,-30} {2,-12} {3}" -f "VIEWER", "viewer@payroll.local", "9000000005", $seedPassword)
        }
        $seedEmail = Get-EnvValue "SEED_ADMIN_EMAIL"
        if ($seedEmail) {
            Write-Host ("Seed admin:      {0} (from .env)" -f $seedEmail)
        }
        Write-Host ""
        Write-Host "Platform endpoints:"
        Write-Host ("  Web:           http://localhost:{0}" -f $WebPort)
        Write-Host ("  Web login:     http://localhost:{0}/login" -f $WebPort)
        Write-Host ("  Android API:   http://10.0.2.2:{0}/api/mobile/v1/ (emulator)" -f $WebPort)
        Write-Host ("  Android API:   http://<this-machine-LAN-IP>:{0}/api/mobile/v1/ (physical device, Windows)" -f $WebPort)
        if ($script:CloudflareUrl) {
            Write-Host ("  Android API:   {0}/api/mobile/v1/ (Cloudflare tunnel)" -f $script:CloudflareUrl)
        }
        Write-Host "  Android build: cd android; .\gradlew.bat testDebugUnitTest :app:assembleDebug --console=plain"
    } else {
        Write-Warn "Database setup, migrations, seed and npm test were skipped."
    }
    if (-not $SkipAndroid) {
        Write-Host ("Android SDK:     {0}" -f $script:SdkRoot)
        Write-Host ("Open project:    {0}" -f $AndroidDir)
        Write-Host "Build again:     cd android; .\gradlew.bat testDebugUnitTest :app:assembleDebug --console=plain"
        if (-not $SkipAndroidBuild) {
            Write-Host ("Debug APK:       {0}" -f (Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"))
        } else {
            Write-Warn "Android Gradle tests/build were skipped."
        }
    } else {
        Write-Warn "Android setup skipped."
    }
    Write-Host ""
    Write-Host ("Dev-only note: the Docker Desktop PostgreSQL container {0} uses trust auth on localhost:{1}" -f $DockerContainer, $PgPort)
    Write-Host "and generated dev secrets in .env. Do not treat local checks as staging or production evidence."
}

# ---------------------------------------------------------------------------
# Main flow
# ---------------------------------------------------------------------------
Show-MachineReport
Show-SoftwareReport
if ($Check) {
    Check-Readiness
    exit 0
}

Install-BasePrereqs
Validate-BasePrereqs
Ensure-EnvFile
Install-NodeDeps

if (-not $SkipDb) {
    Configure-Database
} else {
    Write-Warn "Database setup skipped (-SkipDb)."
}

if (-not $SkipAndroid) {
    Ensure-Java
    Validate-Java
    Ensure-AndroidSdk
    Validate-AndroidSdk
    Set-AndroidEnvironment
    Validate-AndroidProject
}

if (-not $SkipWeb) {
    Stop-ManagedWebServer
}

Run-WebChecks

if (-not $SkipWeb) {
    Start-WebServer
}

if ((-not $SkipAndroid) -and (-not $SkipAndroidBuild)) {
    Build-Android
    Validate-AndroidBuild
}

Start-CloudflareTunnel
Show-Summary
