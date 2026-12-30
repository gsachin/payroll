#Requires -Version 5.1
<#
.SYNOPSIS
  Payroll ERP - dev machine setup for native Windows.

.DESCRIPTION
  Checks the machine, installs missing prerequisites with winget, starts a
  project-local PostgreSQL 16 cluster on port 55432, creates .env with
  generated dev secrets if missing, runs Prisma migrations and seed, verifies
  the web app, and installs/configures the Android SDK, runs Android unit
  tests and assembles the debug APK.

  The script is idempotent. It installs only missing prerequisites by default;
  use -Upgrade to upgrade managed tools and reinstall node_modules. It never
  deletes database data or overwrites an existing .env.

.PARAMETER Check
  Report only; make no changes.

.PARAMETER Yes
  Assume yes for install prompts.

.PARAMETER Upgrade
  Upgrade managed tools and reinstall node_modules.

.PARAMETER SkipDb
  Do not start/use PostgreSQL, migrate/seed, or run DB tests.

.PARAMETER SkipAndroid
  Do not install or configure the Android SDK.

.PARAMETER SkipAndroidBuild
  Configure Android but do not run Gradle tests/build.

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
    [switch]$SkipAndroid,
    [switch]$SkipAndroidBuild,
    [switch]$WithEmulator
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$EnvFile = Join-Path $RootDir ".env"
$EnvExample = Join-Path $RootDir ".env.example"
$AndroidDir = Join-Path $RootDir "android"
$LocalDir = Join-Path $RootDir ".local"
$PgData = Join-Path $LocalDir "postgres"
$PgLog = Join-Path $LocalDir "postgres.log"
$PgPort = if ($env:ERP_PG_PORT) { $env:ERP_PG_PORT } else { "55432" }
$PgDatabase = if ($env:ERP_PG_DATABASE) { $env:ERP_PG_DATABASE } else { "erp" }
$PgUserLocal = if ($env:ERP_PG_USER) { $env:ERP_PG_USER } else { $env:USERNAME }
$ManagedDbUrl = "postgresql://$([uri]::EscapeDataString($PgUserLocal))@localhost:$PgPort/$PgDatabase"
$CmdlineToolsVersion = if ($env:ANDROID_CMDLINE_TOOLS_VERSION) { $env:ANDROID_CMDLINE_TOOLS_VERSION } else { "11076708" }

$script:PgBin = $null
$script:PsqlExe = $null
$script:SdkRoot = $null
$script:SdkManager = $null
$script:CompileSdk = "36"
$script:JavaHome = $null

if ($PgPort -notmatch '^\d+$') {
    Write-Host "[error] ERP_PG_PORT must be a numeric TCP port." -ForegroundColor Red
    exit 1
}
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
    foreach ($name in @("git", "curl.exe", "node", "npm", "java", "adb", "psql")) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) {
            $version = Get-ToolVersion $name
            Write-Host ("{0,-14} {1,-52} {2}" -f $name, $cmd.Source, $version)
        } else {
            Write-Host ("{0,-14} {1,-52} {2}" -f $name, "-", "MISSING")
        }
    }
    $pgBin = Find-Pg16Bin
    if ($pgBin) {
        Write-Host ("{0,-14} {1,-52} {2}" -f "psql16", (Join-Path $pgBin "psql.exe"), "present")
    } else {
        Write-Host ("{0,-14} {1,-52} {2}" -f "psql16", "-", "MISSING")
    }
    $sdkManager = Find-SdkManagerPath
    if ($sdkManager) {
        Write-Host ("{0,-14} {1,-52} {2}" -f "sdkmanager", $sdkManager, "present")
    } else {
        Write-Host ("{0,-14} {1,-52} {2}" -f "sdkmanager", "-", "MISSING")
    }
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

function Ensure-Postgres16 {
    Write-Section "PostgreSQL 16"
    $script:PgBin = Find-Pg16Bin
    if (-not $script:PgBin) {
        Write-Warn "PostgreSQL 16 tools are missing; installing PostgreSQL 16."
        Install-WingetPackage "PostgreSQL.PostgreSQL.16" "PostgreSQL 16"
        Update-SessionPath
        $script:PgBin = Find-Pg16Bin
    }
    if (-not $script:PgBin) {
        Fail "PostgreSQL 16 tools were not found after installation. Install PostgreSQL 16 (including client tools) and re-run."
    }
    $script:PsqlExe = Join-Path $script:PgBin "psql.exe"
    foreach ($tool in @("psql.exe", "initdb.exe", "pg_ctl.exe", "createdb.exe", "pg_isready.exe", "pg_dump.exe", "pg_restore.exe")) {
        if (-not (Test-Path (Join-Path $script:PgBin $tool))) {
            Fail "Missing PostgreSQL 16 tool: $(Join-Path $script:PgBin $tool)"
        }
    }
    $env:Path = $script:PgBin + ";" + $env:Path
    $env:PSQL_BIN = $script:PsqlExe
    $env:PG_DUMP_BIN = Join-Path $script:PgBin "pg_dump.exe"
    $env:PG_RESTORE_BIN = Join-Path $script:PgBin "pg_restore.exe"
    $version = (Invoke-Capture -FilePath $script:PsqlExe -Arguments @("--version")).Output
    Write-Info ("psql: " + $version)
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
    $encodedUser = [uri]::EscapeDataString($PgUserLocal)
    $candidates = @(
        $ManagedDbUrl,
        "postgresql://127.0.0.1:$PgPort/$PgDatabase",
        "postgresql://localhost:$PgPort/$PgDatabase",
        "postgresql://$encodedUser@127.0.0.1:$PgPort/$PgDatabase"
    )
    return ($candidates -contains $Url)
}

function Ensure-ManagedCluster {
    New-Item -ItemType Directory -Path $LocalDir -Force | Out-Null
    $initdb = Join-Path $script:PgBin "initdb.exe"
    $pgCtl = Join-Path $script:PgBin "pg_ctl.exe"
    $pgIsReady = Join-Path $script:PgBin "pg_isready.exe"
    $createdb = Join-Path $script:PgBin "createdb.exe"

    if (-not (Test-Path (Join-Path $PgData "PG_VERSION"))) {
        Write-Info "Initializing project-local PostgreSQL 16 cluster at $PgData"
        Invoke-External -FilePath $initdb -Arguments @(
            "-D", $PgData,
            "-U", $PgUserLocal,
            "--encoding=UTF8",
            "--locale=C",
            "--auth-local=trust",
            "--auth-host=trust"
        )
    }

    if ((Invoke-ExternalSoft -FilePath $pgCtl -Arguments @("-D", $PgData, "status") -Quiet) -ne 0) {
        Write-Info "Starting project-local PostgreSQL 16 on localhost:$PgPort"
        Invoke-External -FilePath $pgCtl -Arguments @(
            "-D", $PgData,
            "-l", $PgLog,
            "-o", "-p $PgPort -c listen_addresses=localhost",
            "start"
        )
    } else {
        Write-Info "Project-local PostgreSQL 16 cluster already running"
    }

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        if ((Invoke-ExternalSoft -FilePath $pgIsReady -Arguments @("-h", "localhost", "-p", $PgPort) -Quiet) -eq 0) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        Write-Warn "PostgreSQL log: $PgLog"
        Fail "Project-local PostgreSQL 16 did not become ready on port $PgPort."
    }

    $existsRes = Invoke-Capture -FilePath $script:PsqlExe -Arguments @(
        "-h", "localhost", "-p", $PgPort, "-d", "postgres", "-X", "-tAc",
        "SELECT 1 FROM pg_database WHERE datname = '$PgDatabase';"
    )
    if ($existsRes.Output.Trim() -ne "1") {
        Invoke-External -FilePath $createdb -Arguments @("-h", "localhost", "-p", $PgPort, "-U", $PgUserLocal, $PgDatabase)
        Write-Info "Created database $PgDatabase"
    } else {
        Write-Info "Database $PgDatabase already exists"
    }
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
    Write-Section "Database cluster and migrations"
    $dbUrl = Get-ConfiguredValue "TARGET_DATABASE_URL"
    if ([string]::IsNullOrEmpty($dbUrl)) { $dbUrl = $ManagedDbUrl }

    if (Test-ManagedDatabaseUrl $dbUrl) {
        Ensure-ManagedCluster
        $dbUrl = $ManagedDbUrl
        if ((Get-EnvValue "TARGET_DATABASE_URL") -ne $dbUrl) {
            Set-EnvValue "TARGET_DATABASE_URL" $dbUrl
        }
        $env:TARGET_DATABASE_URL = $dbUrl
    } else {
        $useFallback = $false
        $isDefaultUrl = ($dbUrl -eq "postgresql://localhost:5432/erp" -or $dbUrl -eq "postgresql://127.0.0.1:5432/erp")
        if ($isDefaultUrl) {
            $res = Invoke-Capture -FilePath $script:PsqlExe -Arguments @($dbUrl, "-X", "-tAc", "SHOW server_version_num;") -AllowFailure
            $num = 0
            if ($res.Code -eq 0) {
                [void][int]::TryParse($res.Output.Trim(), [ref]$num)
            }
            if ($num -lt 160000 -or $num -ge 170000) {
                $useFallback = $true
            }
        } elseif (-not (Test-PsqlConnection $dbUrl)) {
            Fail "Cannot connect to TARGET_DATABASE_URL. Start that PostgreSQL 16 server or set TARGET_DATABASE_URL in .env."
        }
        if ($useFallback) {
            Write-Warn "TARGET_DATABASE_URL points at the unreachable or non-PostgreSQL-16 .env.example default localhost:5432."
            Write-Warn "Switching .env to the project-local PostgreSQL 16 cluster on port $PgPort."
            Set-EnvValue "TARGET_DATABASE_URL" $ManagedDbUrl
            $dbUrl = $ManagedDbUrl
            $env:TARGET_DATABASE_URL = $dbUrl
            Ensure-ManagedCluster
        }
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
    $pgBin = Find-Pg16Bin
    if ($pgBin) { Write-Info "PostgreSQL 16 tools: $pgBin" }
    else { Write-Warn "PostgreSQL 16 tools not found; the script will install PostgreSQL 16" }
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
    if ($pgBin -and (Test-Path $EnvFile)) {
        $envUrl = Get-EnvValue "TARGET_DATABASE_URL"
        if ($envUrl) {
            $script:PgBin = $pgBin
            $script:PsqlExe = Join-Path $pgBin "psql.exe"
            if (Test-PsqlConnection $envUrl) { Write-Info "TARGET_DATABASE_URL is reachable" }
            else { Write-Warn "TARGET_DATABASE_URL is not reachable yet: $envUrl" }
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
    Write-Host ("Web dev server:  cd {0}; npm run dev" -f $RootDir)
    Write-Host "Web URL:         http://localhost:3000"
    if (-not $SkipDb) {
        Write-Host ("PostgreSQL:      {0}" -f $(if ($displayUrl) { $displayUrl } else { "see .env" }))
        Write-Host ("PSQL_BIN:        {0}" -f $script:PsqlExe)
        $seedEmail = Get-EnvValue "SEED_ADMIN_EMAIL"
        if ($seedEmail) {
            Write-Host ("Seed admin:      {0} (from .env)" -f $seedEmail)
        } else {
            Write-Host "Seed admin:      none; set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env, then run npm run db:seed"
        }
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
    Write-Host ("Dev-only note: the local PostgreSQL cluster uses trust auth on localhost:{0}" -f $PgPort)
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
    Ensure-Postgres16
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

Run-WebChecks

if ((-not $SkipAndroid) -and (-not $SkipAndroidBuild)) {
    Build-Android
    Validate-AndroidBuild
}

Show-Summary
