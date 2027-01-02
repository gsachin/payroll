#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Payroll ERP - dev machine setup, Docker Desktop PostgreSQL 16 container,
# database migrate/seed, web verification/build and Android tests/debug build
# for macOS, Linux and WSL.
#
# Native Windows: run dev_setup_seed.ps1 from PowerShell instead.
#
# The script is idempotent. It installs only missing prerequisites by default;
# pass --upgrade to refresh managed tools and reinstall node_modules. It starts
# a PostgreSQL 16 container in Docker on localhost:55440 (a non-default port
# avoiding common 3000/5432/55432/55433 conflicts; override with ERP_PG_PORT
# and ERP_WEB_PORT), seeds one account per user role, prints the credentials,
# starts a Cloudflare quick tunnel to the web port and prints its public URL,
# and never deletes database data or overwrites an existing .env.
# ---------------------------------------------------------------------------
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$ROOT_DIR/.env"
ENV_EXAMPLE="$ROOT_DIR/.env.example"
ANDROID_DIR="$ROOT_DIR/android"
LOCAL_DIR="$ROOT_DIR/.local"
PGPORT="${ERP_PG_PORT:-55440}"
WEB_PORT="${ERP_WEB_PORT:-3100}"
export PORT="$WEB_PORT"
export ERP_WEB_PORT="$WEB_PORT"
PGDATABASE="${ERP_PG_DATABASE:-erp}"
PGUSER_LOCAL="${ERP_PG_USER:-$(id -un)}"
MANAGED_DB_URL="postgresql://${PGUSER_LOCAL}@localhost:${PGPORT}/${PGDATABASE}"
PG_CONTAINER="${ERP_PG_CONTAINER:-payroll-postgres}"
PG_IMAGE="postgres:16-alpine"
PG_VOLUME="payroll_pgdata"
DEMO_PASSWORD="${SEED_DEMO_PASSWORD:-Payroll@123}"
ANDROID_CMDLINE_TOOLS_VERSION="${ANDROID_CMDLINE_TOOLS_VERSION:-11076708}"
COMPILE_SDK="36"

CHECK_ONLY=0
ASSUME_YES=0
UPGRADE=0
SKIP_DB=0
SKIP_ANDROID=0
SKIP_ANDROID_BUILD=0
WITH_EMULATOR=0

OS=""
ARCH=""
PG_BIN=""
PSQL_BIN="${PSQL_BIN:-}"
PG_DUMP_BIN="${PG_DUMP_BIN:-}"
PG_RESTORE_BIN="${PG_RESTORE_BIN:-}"
ANDROID_HOME="${ANDROID_HOME:-}"
SDKMANAGER=""
JAVA_HOME_DETECTED=""
CLOUDFLARED_BIN=""
CLOUDFLARE_URL=""

if [ -t 1 ]; then
  BOLD="$(printf '\033[1m')"
  GREEN="$(printf '\033[32m')"
  YELLOW="$(printf '\033[33m')"
  RED="$(printf '\033[31m')"
  RESET="$(printf '\033[0m')"
else
  BOLD=""; GREEN=""; YELLOW=""; RED=""; RESET=""
fi

trap 'code=$?; if [ "$code" -ne 0 ]; then printf "\n%s[FAILED]%s exit %s\n" "$RED" "$RESET" "$code" >&2; fi' ERR

section() { printf '\n%s== %s ==%s\n' "$BOLD" "$*" "$RESET"; }
info()    { printf '%s[ok]%s %s\n' "$GREEN" "$RESET" "$*"; }
warn()    { printf '%s[warn]%s %s\n' "$YELLOW" "$RESET" "$*"; }
die()     { printf '%s[error]%s %s\n' "$RED" "$RESET" "$*" >&2; exit 1; }
have()    { command -v "$1" >/dev/null 2>&1; }

usage() {
  cat <<'EOF'
Usage: ./dev_setup_seed.sh [options]

Checks the machine, installs missing prerequisites, starts a PostgreSQL 16
container in Docker Desktop (or reuses payroll-postgres), creates .env with
generated dev secrets if missing, runs Prisma migrations and seed (one
account per user role), prints the credentials, verifies the web app, starts
a Cloudflare quick tunnel to the web port and prints its public URL, and
installs/configures the Android SDK, runs Android unit tests and assembles
the debug APK.

Options:
  --check                Report only; make no changes.
  --yes, -y              Assume "yes" for install prompts.
  --upgrade              Upgrade managed tools and reinstall node_modules.
  --skip-db              Do not start/use PostgreSQL, migrate/seed, or run DB tests.
  --skip-android         Do not install or configure the Android SDK.
  --skip-android-build   Configure Android but do not run Gradle tests/build.
  --with-emulator        Install an API 36 emulator image and create an AVD.
  -h, --help             Show this help.

Local database:
  Uses a PostgreSQL 16 container in Docker Desktop (container payroll-postgres,
  image postgres:16-alpine, volume payroll_pgdata) published on
  postgresql://127.0.0.1:55440/erp with dev-only trust auth. The web dev
  server uses port 3100 (ERP_WEB_PORT) to avoid the commonly occupied 3000.
  Existing containers are reused on the configured port (moved if needed with
  the same data volume). Set ERP_PG_PORT/ERP_WEB_PORT/ERP_PG_USER/
  ERP_PG_DATABASE or ERP_PG_CONTAINER to customize. Tests run
  psql/pg_dump/pg_restore inside the container through wrappers in .local/bin.

Supported:
  macOS (Homebrew), Debian/Ubuntu and Fedora Linux, and WSL.
  Native Windows: run dev_setup_seed.ps1 (PowerShell 5.1+).

Examples:
  ./dev_setup_seed.sh --check
  ./dev_setup_seed.sh --yes
  ./dev_setup_seed.sh --yes --skip-android
  ./dev_setup_seed.sh --yes --with-emulator
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --check) CHECK_ONLY=1 ;;
    --yes|-y) ASSUME_YES=1 ;;
    --upgrade) UPGRADE=1 ;;
    --skip-db) SKIP_DB=1 ;;
    --skip-android) SKIP_ANDROID=1 ;;
    --skip-android-build) SKIP_ANDROID_BUILD=1 ;;
    --with-emulator) WITH_EMULATOR=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown option: $1 (use --help)" ;;
  esac
  shift
done

confirm() {
  if [ "$ASSUME_YES" -eq 1 ]; then
    return 0
  fi
  if [ ! -t 0 ]; then
    die "This step needs confirmation. Re-run with --yes."
  fi
  printf '%s [y/N] ' "$1"
  read -r answer
  case "$answer" in
    y|Y|yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

run() {
  printf '+ %s\n' "$*"
  if [ "$CHECK_ONLY" -eq 1 ]; then
    return 0
  fi
  "$@"
}

detect_platform() {
  case "$(uname -s)" in
    Darwin) OS="macos" ;;
    Linux)
      if grep -qiE '(microsoft|wsl)' /proc/version 2>/dev/null; then
        OS="wsl"
      else
        OS="linux"
      fi
      ;;
    MINGW*|MSYS*|CYGWIN*)
      die "Native Windows detected. Run: powershell -ExecutionPolicy Bypass -File .\\dev_setup_seed.ps1"
      ;;
    *)
      die "Unsupported OS: $(uname -s). Supported: macOS, Linux, WSL, native Windows via .ps1."
      ;;
  esac
  ARCH="$(uname -m)"
}

cpu_count() {
  if [ "$OS" = "macos" ]; then
    sysctl -n hw.ncpu 2>/dev/null || echo "unknown"
  elif have nproc; then
    nproc
  else
    getconf _NPROCESSORS_ONLN 2>/dev/null || echo "unknown"
  fi
}

memory_gb() {
  if [ "$OS" = "macos" ]; then
    local bytes
    bytes="$(sysctl -n hw.memsize 2>/dev/null || echo 0)"
    echo $((bytes / 1024 / 1024 / 1024))
  else
    local kb
    kb="$(awk '/MemTotal/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"
    echo $((kb / 1024 / 1024))
  fi
}

machine_report() {
  section "Machine"
  printf 'Host:       %s\n' "$(hostname)"
  printf 'User:       %s\n' "${USER:-unknown}"
  printf 'OS:         %s (%s)\n' "$OS" "$(uname -r)"
  printf 'Arch:       %s\n' "$ARCH"
  printf 'CPU cores:  %s\n' "$(cpu_count)"
  printf 'Memory:     %s GB\n' "$(memory_gb)"
  if [ "$OS" = "macos" ]; then
    printf 'macOS:      %s\n' "$(sw_vers -productVersion 2>/dev/null || echo unknown)"
    if xcode-select -p >/dev/null 2>&1; then
      info "Xcode Command Line Tools: $(xcode-select -p)"
    else
      warn "Xcode Command Line Tools not found (xcode-select --install)."
    fi
  else
    if [ -r /etc/os-release ]; then
      # shellcheck disable=SC1091
      . /etc/os-release
      printf 'Distro:     %s\n' "${PRETTY_NAME:-unknown}"
    fi
    if [ "$OS" = "wsl" ]; then
      printf 'WSL:        %s\n' "${WSL_DISTRO_NAME:-yes}"
    fi
  fi
  printf 'Repo:       %s\n' "$ROOT_DIR"
  printf 'Disk free:  %s\n' "$(df -Pk "$ROOT_DIR" | awk 'NR==2 {printf "%.1f GB", $4/1024/1024}')"
  local free_kb
  free_kb="$(df -Pk "$ROOT_DIR" | awk 'NR==2 {print $4}')"
  if [ "${free_kb:-0}" -lt 20971520 ]; then
    warn "Less than 20 GB free. PostgreSQL data, node_modules, Android SDK and Gradle caches may not fit."
  fi
  if curl -fsI --max-time 10 https://github.com >/dev/null 2>&1; then
    info "Network: github.com reachable"
  else
    warn "Network check failed. Installs and downloads may fail."
  fi
}

tool_version() {
  case "$1" in
    git) git --version 2>/dev/null | head -1 ;;
    curl) curl --version 2>/dev/null | head -1 ;;
    node) node --version 2>/dev/null ;;
    npm) npm --version 2>/dev/null | sed 's/^/v/' ;;
    java) java -version 2>&1 | head -1 ;;
    psql) psql --version 2>/dev/null ;;
    docker) docker --version 2>/dev/null ;;
    adb) adb version 2>/dev/null | head -1 ;;
    sdkmanager) "$SDKMANAGER" --version 2>/dev/null | head -1 ;;
    *) echo "" ;;
  esac
}

software_report() {
  section "Installed software (relevant to this repo)"
  SDKMANAGER="$(find_sdkmanager || true)"
  printf '%-14s %-48s %s\n' "Tool" "Path" "Version"
  printf '%-14s %-48s %s\n' "----" "----" "-------"
  local cmd path version
  for cmd in git curl node npm java adb sdkmanager docker; do
    if [ "$cmd" = "sdkmanager" ] && [ -n "$SDKMANAGER" ]; then
      printf '%-14s %-48s %s\n' "$cmd" "$SDKMANAGER" "present"
    elif have "$cmd"; then
      path="$(command -v "$cmd")"
      version="$(tool_version "$cmd" | tr -d '\r')"
      printf '%-14s %-48s %s\n' "$cmd" "$path" "$version"
    else
      printf '%-14s %-48s %s\n' "$cmd" "-" "MISSING"
    fi
  done
  if have docker; then
    if docker info --format '{{.ServerVersion}}' >/dev/null 2>&1; then
      printf '%-14s %-48s %s\n' "docker-daemon" "Docker Desktop" "v$(docker info --format '{{.ServerVersion}}' 2>/dev/null)"
    else
      printf '%-14s %-48s %s\n' "docker-daemon" "Docker Desktop" "NOT RUNNING"
    fi
  fi
  if have brew; then
    printf '%-14s %-48s %s\n' "homebrew" "$(command -v brew)" "$(brew --version 2>/dev/null | head -1)"
  fi
  local cloudflared
  if cloudflared="$(find_cloudflared)"; then
    printf '%-14s %-48s %s\n' "cloudflared" "$cloudflared" "$("$cloudflared" --version 2>/dev/null | head -1)"
  else
    printf '%-14s %-48s %s\n' "cloudflared" "-" "MISSING (will download)"
  fi
}

find_cloudflared() {
  if have cloudflared; then
    command -v cloudflared
    return 0
  fi
  local candidate
  for candidate in \
    "$LOCAL_DIR/bin/cloudflared" \
    "$LOCAL_DIR/bin/cloudflared.exe" \
    "$HOME/.local/bin/cloudflared" \
    "/usr/local/bin/cloudflared" \
    "/opt/homebrew/bin/cloudflared"; do
    if [ -x "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  return 1
}

ensure_cloudflared() {
  local found
  if found="$(find_cloudflared)"; then
    CLOUDFLARED_BIN="$found"
    return 0
  fi
  warn "cloudflared is missing; downloading it into .local/bin."
  mkdir -p "$LOCAL_DIR/bin"
  local cf_os cf_arch asset target url
  case "$(uname -s)" in
    Darwin) cf_os="darwin" ;;
    Linux) cf_os="linux" ;;
    MINGW*|MSYS*|CYGWIN*) cf_os="windows" ;;
    *) warn "Unsupported OS for cloudflared download: $(uname -s)"; return 1 ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) cf_arch="amd64" ;;
    aarch64|arm64) cf_arch="arm64" ;;
    *) warn "Unsupported architecture for cloudflared download: $(uname -m)"; return 1 ;;
  esac
  if [ "$cf_os" = "windows" ]; then
    asset="cloudflared-${cf_os}-${cf_arch}.exe"
    target="$LOCAL_DIR/bin/cloudflared.exe"
  else
    asset="cloudflared-${cf_os}-${cf_arch}"
    target="$LOCAL_DIR/bin/cloudflared"
  fi
  url="https://github.com/cloudflare/cloudflared/releases/latest/download/$asset"
  info "Downloading $url"
  curl -fL --retry 3 --connect-timeout 20 -o "$target" "$url"
  chmod +x "$target"
  CLOUDFLARED_BIN="$target"
}

start_cloudflare_tunnel() {
  section "Cloudflare tunnel"
  CLOUDFLARE_URL=""
  if ! ensure_cloudflared; then
    warn "cloudflared is unavailable; skipping Cloudflare quick tunnel."
    return 0
  fi
  mkdir -p "$LOCAL_DIR"
  local pid_file="$LOCAL_DIR/cloudflared.pid"
  if [ -f "$pid_file" ]; then
    local old_pid
    old_pid="$(cat "$pid_file" 2>/dev/null || true)"
    if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
      if ps -p "$old_pid" -o args= 2>/dev/null | grep -q cloudflared; then
        info "Stopping previous cloudflared process (pid $old_pid)"
        kill "$old_pid" 2>/dev/null || true
        sleep 1
      fi
    fi
  fi

  local out_log="$LOCAL_DIR/cloudflared.out.log"
  local err_log="$LOCAL_DIR/cloudflared.err.log"
  : > "$out_log"
  : > "$err_log"
  info "Starting cloudflared quick tunnel -> http://localhost:$WEB_PORT"
  nohup "$CLOUDFLARED_BIN" tunnel --url "http://localhost:$WEB_PORT" --no-autoupdate > "$out_log" 2> "$err_log" &
  local proc_pid=$!
  local i url=""
  for i in $(seq 1 45); do
    sleep 1
    if ! kill -0 "$proc_pid" 2>/dev/null; then
      break
    fi
    url="$(grep -hoE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' "$out_log" "$err_log" 2>/dev/null | head -1 || true)"
    if [ -n "$url" ]; then
      break
    fi
  done
  if [ -z "$url" ]; then
    warn "Could not obtain a Cloudflare quick tunnel URL. Log: $err_log"
    if kill -0 "$proc_pid" 2>/dev/null; then
      kill "$proc_pid" 2>/dev/null || true
    fi
    return 0
  fi
  printf '%s\n' "$proc_pid" > "$pid_file"
  printf '%s\n' "$url" > "$LOCAL_DIR/cloudflared.url"
  CLOUDFLARE_URL="$url"
  info "Cloudflare URL: $url"
}

env_get() {
  local key="$1" line value
  [ -f "$ENV_FILE" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in
      "$key="*) ;;
      *) continue ;;
    esac
    value="${line#*=}"
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
    esac
    printf '%s' "$value"
    return 0
  done < "$ENV_FILE"
}

env_set() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  if [ -f "$ENV_FILE" ]; then
    awk -v key="$key" -v val="$value" '
      BEGIN { done = 0 }
      index($0, key "=") == 1 {
        if (!done) {
          print key "=\"" val "\""
          done = 1
        }
        next
      }
      { print }
      END {
        if (!done) {
          print key "=\"" val "\""
        }
      }
    ' "$ENV_FILE" > "$tmp"
  else
    printf '%s="%s"\n' "$key" "$value" > "$tmp"
  fi
  mv "$tmp" "$ENV_FILE"
  chmod 600 "$ENV_FILE" 2>/dev/null || true
}

load_env_file() {
  local line key value
  [ -f "$ENV_FILE" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in
      ''|\#*) continue ;;
    esac
    case "$line" in
      *=*) ;;
      *) continue ;;
    esac
    key="${line%%=*}"
    key="$(printf '%s' "$key" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    value="${line#*=}"
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
    esac
    case "$key" in
      ''|*[!A-Za-z0-9_]*) continue ;;
    esac
    if [ -z "$(printenv "$key" 2>/dev/null || true)" ]; then
      export "$key=$value"
    fi
  done < "$ENV_FILE"
}

generate_secret() {
  if have openssl; then
    openssl rand -base64 32 | tr -d '\n'
  else
    node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64"))'
  fi
}

validate_database_settings() {
  local port="$PGPORT" db="$PGDATABASE"
  case "$port" in
    ''|*[!0-9]*) die "ERP_PG_PORT must be a numeric TCP port." ;;
  esac
  case "$WEB_PORT" in
    ''|*[!0-9]*) die "ERP_WEB_PORT must be a numeric TCP port." ;;
  esac
  case "$db" in
    ''|*[!A-Za-z0-9_]*) die "ERP_PG_DATABASE must match [A-Za-z_][A-Za-z0-9_]*." ;;
  esac
}

find_sdkmanager() {
  local candidate
  for candidate in \
    "${ANDROID_HOME:-}/cmdline-tools/latest/bin/sdkmanager" \
    "${ANDROID_HOME:-}/cmdline-tools/bin/sdkmanager" \
    "$HOME/Library/Android/sdk/cmdline-tools/latest/bin/sdkmanager" \
    "$HOME/Android/Sdk/cmdline-tools/latest/bin/sdkmanager"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  if have sdkmanager; then
    command -v sdkmanager
    return 0
  fi
  return 1
}

node_version_ok() {
  have node || return 1
  node -e 'const p=process.versions.node.split(".").map(Number); process.exit((p[0] > 20 || (p[0] === 20 && p[1] >= 19)) ? 0 : 1);' >/dev/null 2>&1
}

java_major() {
  java -version 2>&1 | awk -F'"' '/version/ {print $2}' | awk -F. '{
    if ($1 == "1") print $2; else print $1
  }'
}

find_pg16_bin() {
  local dir
  if [ -n "${PSQL_BIN:-}" ]; then
    if [ -x "$PSQL_BIN" ]; then
      dir="$(cd "$(dirname "$PSQL_BIN")" && pwd)"
      if "$dir/psql" --version 2>/dev/null | grep -q ' 16\.'; then
        printf '%s' "$dir"
        return 0
      fi
    fi
    return 1
  fi
  for dir in \
    /opt/homebrew/opt/postgresql@16/bin \
    /usr/local/opt/postgresql@16/bin \
    /usr/lib/postgresql/16/bin \
    /usr/pgsql-16/bin; do
    if [ -x "$dir/psql" ] && "$dir/psql" --version 2>/dev/null | grep -q ' 16\.'; then
      printf '%s' "$dir"
      return 0
    fi
  done
  if have pg_config; then
    dir="$(pg_config --bindir 2>/dev/null || true)"
    if [ -n "$dir" ] && [ -x "$dir/psql" ] && "$dir/psql" --version 2>/dev/null | grep -q ' 16\.'; then
      printf '%s' "$dir"
      return 0
    fi
  fi
  if have psql; then
    dir="$(cd "$(dirname "$(command -v psql)")" && pwd)"
    if "$dir/psql" --version 2>/dev/null | grep -q ' 16\.'; then
      printf '%s' "$dir"
      return 0
    fi
  fi
  return 1
}

check_readiness() {
  section "Readiness"
  if [ -f "$ENV_FILE" ]; then
    info ".env exists"
  else
    warn ".env will be created from .env.example with generated dev secrets"
  fi
  if have node && node_version_ok; then
    info "node $(node --version), npm v$(npm --version)"
  else
    warn "Node.js >=20.19 or npm is missing (package.json engines; .nvmrc uses 24)"
  fi
  if have docker; then
    info "Docker CLI: $(docker --version)"
  else
    warn "Docker is not installed; the script will install Docker Desktop / Docker Engine"
  fi
  if [ -d "$ROOT_DIR/node_modules" ]; then
    info "node_modules present"
  else
    warn "node_modules is missing; npm ci will run"
  fi
  if [ -x "$ANDROID_DIR/gradlew" ]; then
    info "Android Gradle wrapper present"
  else
    warn "android/gradlew is missing or not executable"
  fi
  if [ -f "$ANDROID_DIR/local.properties" ]; then
    printf 'local.properties: %s\n' "$(tr '\n' ' ' < "$ANDROID_DIR/local.properties")"
  else
    warn "android/local.properties is missing; it will be written"
  fi
  if have java; then
    local major
    major="$(java_major || echo 0)"
    if [ "${major:-0}" -ge 17 ] 2>/dev/null; then
      info "Java major version $major"
    else
      warn "Java ${major:-unknown} found; JDK 17+ is required for Android"
    fi
  else
    warn "Java is missing; JDK 17+ is required for Android"
  fi
  SDKMANAGER="$(find_sdkmanager || true)"
  if [ -n "$SDKMANAGER" ]; then
    info "sdkmanager: $SDKMANAGER"
  else
    warn "sdkmanager not found; the script will download the Android command-line tools"
  fi
  if have docker; then
    if docker info --format '{{.ServerVersion}}' >/dev/null 2>&1; then
      info "Docker daemon is running; TARGET_DATABASE_URL will use the managed container during setup"
    else
      warn "Docker daemon is not running; start Docker Desktop before setup"
    fi
  fi
  section "Check complete"
  printf 'No changes were made. Run without --check to install, migrate, seed and build.\n'
}

ensure_xcode_clt() {
  if xcode-select -p >/dev/null 2>&1; then
    return 0
  fi
  warn "Xcode Command Line Tools are required for Homebrew and the Android build."
  warn "Run: xcode-select --install"
  die "Re-run this script after the Command Line Tools finish installing."
}

ensure_homebrew() {
  if have brew; then
    info "Homebrew already installed"
    return 0
  fi
  warn "Homebrew is required to install the macOS prerequisites."
  if ! confirm "Install Homebrew now?"; then
    die "Homebrew is required. Install it from https://brew.sh and re-run."
  fi
  run env NONINTERACTIVE=1 /bin/bash -c \
    "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  if [ -x /opt/homebrew/bin/brew ]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
  elif [ -x /usr/local/bin/brew ]; then
    eval "$(/usr/local/bin/brew shellenv)"
  else
    die "Homebrew installation did not produce a brew executable."
  fi
}

brew_ensure_formula() {
  local name="$1"
  if brew list --formula "$name" >/dev/null 2>&1; then
    if [ "$UPGRADE" -eq 1 ] && [ -n "$(brew outdated --formula "$name" 2>/dev/null || true)" ]; then
      confirm "Upgrade $name with Homebrew?" || die "Upgrade declined."
      run brew upgrade "$name"
    else
      info "$name already installed"
    fi
  else
    confirm "Install $name with Homebrew?" || die "Install declined."
    run brew install "$name"
  fi
}

brew_ensure_cask() {
  local name="$1"
  if brew list --cask "$name" >/dev/null 2>&1; then
    if [ "$UPGRADE" -eq 1 ] && [ -n "$(brew outdated --cask "$name" 2>/dev/null || true)" ]; then
      confirm "Upgrade $name with Homebrew?" || die "Upgrade declined."
      run brew upgrade --cask "$name"
    else
      info "$name already installed"
    fi
  else
    confirm "Install $name with Homebrew?" || die "Install declined."
    run brew install --cask "$name"
  fi
}

ensure_mac_tool() {
  local formula="$1" command_name="$2"
  if have "$command_name"; then
    info "$command_name already installed at $(command -v "$command_name")"
  else
    brew_ensure_formula "$formula"
  fi
}

ensure_node() {
  if have node && have npm && node_version_ok; then
    info "Node.js $(node --version) already installed"
    return 0
  fi
  warn "Node.js >=20.19 and npm are required (.nvmrc: 24)."
  if [ "$OS" = "macos" ]; then
    if have brew && brew list --formula node >/dev/null 2>&1; then
      confirm "Upgrade Node.js with Homebrew?" || die "Node.js upgrade declined."
      run brew upgrade node
    else
      brew_ensure_formula node
    fi
  elif have apt-get; then
    confirm "Install Node.js 24 from NodeSource with apt-get?" || die "Node.js install declined."
    run sudo apt-get install -y ca-certificates curl gnupg
    run bash -c 'curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -'
    run sudo apt-get install -y nodejs
  elif have dnf; then
    confirm "Install Node.js/npm with dnf?" || die "Node.js install declined."
    run sudo dnf install -y nodejs npm
  else
    die "Install Node.js 24 and npm manually, then re-run."
  fi
  if ! have node || ! have npm || ! node_version_ok; then
    die "Node.js >=20.19 and npm are required; found node $(node --version 2>/dev/null || echo none)."
  fi
}

install_base_prereqs() {
  section "Base prerequisites"
  if [ "$OS" = "macos" ]; then
    ensure_xcode_clt
    ensure_homebrew
    ensure_mac_tool git git
    ensure_mac_tool curl curl
    ensure_mac_tool unzip unzip
    if ! have openssl; then
      brew_ensure_formula openssl
    fi
    ensure_node
  elif have apt-get; then
    confirm "Install base packages with apt-get?" || die "Base package install declined."
    run sudo apt-get update
    run sudo apt-get install -y git curl unzip openssl ca-certificates
    ensure_node
  elif have dnf; then
    confirm "Install base packages with dnf?" || die "Base package install declined."
    run sudo dnf install -y git curl unzip openssl ca-certificates
    ensure_node
  else
    die "No supported package manager found (expected brew, apt-get or dnf)."
  fi
}

validate_base_prereqs() {
  section "Validate base prerequisites"
  local missing=0 cmd
  for cmd in git curl; do
    if have "$cmd"; then
      info "$cmd: $(tool_version "$cmd" | head -1)"
    else
      warn "$cmd is missing"
      missing=1
    fi
  done
  if have node && have npm && node_version_ok; then
    info "node: $(node --version)"
    info "npm: v$(npm --version)"
  else
    warn "Node.js >=20.19 and npm are missing or too old"
    missing=1
  fi
  [ "$missing" -eq 0 ] || die "Base prerequisites are incomplete."
}

ensure_env_file() {
  section "Local environment"
  local created=0
  if [ ! -f "$ENV_FILE" ]; then
    cp "$ENV_EXAMPLE" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    created=1
    info "Created .env from .env.example"
  else
    info "Using existing .env (not overwritten)"
  fi

  local auth pii
  auth="$(env_get AUTH_SECRET)"
  if [ -z "$auth" ] || [ "$auth" = "replace-with-openssl-rand-base64-32" ]; then
    env_set AUTH_SECRET "$(generate_secret)"
    info "Generated dev AUTH_SECRET in .env"
  fi
  pii="$(env_get PII_ENCRYPTION_KEY)"
  if [ -z "$pii" ] || [ "$pii" = "replace-with-openssl-rand-base64-32" ]; then
    env_set PII_ENCRYPTION_KEY "$(generate_secret)"
    info "Generated dev PII_ENCRYPTION_KEY in .env"
  fi
  if [ "$created" -eq 1 ]; then
    env_set TARGET_DATABASE_URL "$MANAGED_DB_URL"
    info "Configured TARGET_DATABASE_URL=$MANAGED_DB_URL"
  fi
  if [ -z "$(env_get SEED_DEMO_USERS)" ]; then
    env_set SEED_DEMO_USERS true
    info "Enabled dev demo users for seeding (SEED_DEMO_USERS=true)"
  fi
  if [ -z "$(env_get SEED_DEMO_PASSWORD)" ]; then
    env_set SEED_DEMO_PASSWORD "$DEMO_PASSWORD"
    info "Set SEED_DEMO_PASSWORD for dev demo users"
  fi
  DEMO_PASSWORD="$(env_get SEED_DEMO_PASSWORD)"
  [ -n "$DEMO_PASSWORD" ] || DEMO_PASSWORD="Payroll@123"
  load_env_file
}

ensure_docker_running() {
  section "Docker Desktop"
  if ! have docker; then
    warn "Docker is missing; installing Docker."
    if [ "$OS" = "macos" ]; then
      brew_ensure_cask docker
      export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
    elif have apt-get; then
      confirm "Install Docker Engine with apt-get?" || die "Docker install declined."
      run sudo apt-get update
      run sudo apt-get install -y docker.io
    elif have dnf; then
      confirm "Install Docker Engine with dnf?" || die "Docker install declined."
      run sudo dnf install -y docker
    else
      die "Install Docker Desktop / Docker Engine and re-run."
    fi
  fi
  have docker || die "Docker CLI was not found after installation."

  if ! docker info >/dev/null 2>&1; then
    if [ "$OS" = "macos" ]; then
      warn "Docker Desktop is not running; starting it."
      open -a Docker >/dev/null 2>&1 || true
    elif have systemctl; then
      warn "Docker daemon is not running; trying to start it."
      run sudo systemctl start docker >/dev/null 2>&1 || true
    fi
    local i
    for i in $(seq 1 90); do
      if docker info >/dev/null 2>&1; then
        break
      fi
      sleep 2
    done
  fi
  docker info >/dev/null 2>&1 || die "Docker daemon is not running. Start Docker Desktop and re-run."
  info "Docker: $(docker --version)"
}

install_pg_client_wrappers() {
  local bin_dir="$LOCAL_DIR/bin"
  mkdir -p "$bin_dir"
  local wrapper="$bin_dir/pg-docker-wrapper.sh"
  cat > "$wrapper" <<EOF
#!/usr/bin/env bash
set -euo pipefail
CONTAINER='${PG_CONTAINER}'
DB_USER='${PGUSER_LOCAL}'
ROOT_DIR='${ROOT_DIR}'

extract_db() {
  local value="\$1" rest db
  case "\$value" in
    postgres://*|postgresql://*)
      rest="\${value#*://}"
      case "\$rest" in
        */*) rest="\${rest#*/}"; db="\${rest%%\?*}" ;;
        *) db="postgres" ;;
      esac
      ;;
    *) db="\$value" ;;
  esac
  printf '%s' "\${db:-postgres}"
}

copy_to_container() {
  local host_path="\$1"
  if [ ! -f "\$host_path" ]; then
    printf '%s' "\$host_path"
    return 0
  fi
  case "\$host_path" in
    "\$ROOT_DIR"/*) printf '/work/%s' "\${host_path#\$ROOT_DIR/}" ;;
    *)
      local tmp
      tmp="/tmp/payroll-wrapper-\$\$-\$RANDOM-\$(basename "\$host_path")"
      docker cp "\$host_path" "\$CONTAINER:\$tmp" >/dev/null
      printf '%s' "\$tmp"
      ;;
  esac
}

run_psql() {
  local args=() db="postgres"
  while [ "\$#" -gt 0 ]; do
    case "\$1" in
      --dbname) db="\$(extract_db "\$2")"; shift 2 ;;
      --dbname=*) db="\$(extract_db "\${1#*=}")"; shift ;;
      -d) db="\$(extract_db "\$2")"; shift 2 ;;
      -d*) db="\$(extract_db "\${1#-d}")"; shift ;;
      -h|--host|-p|--port|-U|--username) shift 2 ;;
      --host=*|--port=*|--username=*) shift ;;
      postgres://*|postgresql://*) db="\$(extract_db "\$1")"; shift ;;
      -f|--file) args+=("\$1" "\$(copy_to_container "\$2")"); shift 2 ;;
      --file=*) args+=("--file=\$(copy_to_container "\${1#--file=}")"); shift ;;
      *) args+=("\$1"); shift ;;
    esac
  done
  exec docker exec -i "\$CONTAINER" psql -U "\$DB_USER" -d "\$db" "\${args[@]}"
}

run_pg_dump() {
  local args=() db="postgres" out_file=""
  while [ "\$#" -gt 0 ]; do
    case "\$1" in
      --dbname) db="\$(extract_db "\$2")"; shift 2 ;;
      --dbname=*) db="\$(extract_db "\${1#*=}")"; shift ;;
      -d) db="\$(extract_db "\$2")"; shift 2 ;;
      -d*) db="\$(extract_db "\${1#-d}")"; shift ;;
      --file|-f) out_file="\$2"; shift 2 ;;
      --file=*) out_file="\${1#--file=}"; shift ;;
      postgres://*|postgresql://*) db="\$(extract_db "\$1")"; shift ;;
      *) args+=("\$1"); shift ;;
    esac
  done
  if [ -n "\$out_file" ]; then
    docker exec "\$CONTAINER" pg_dump -U "\$DB_USER" -d "\$db" "\${args[@]}" > "\$out_file"
  else
    exec docker exec "\$CONTAINER" pg_dump -U "\$DB_USER" -d "\$db" "\${args[@]}"
  fi
}

run_pg_restore() {
  local args=() db="postgres"
  while [ "\$#" -gt 0 ]; do
    case "\$1" in
      --dbname) db="\$(extract_db "\$2")"; shift 2 ;;
      --dbname=*) db="\$(extract_db "\${1#*=}")"; shift ;;
      -d) db="\$(extract_db "\$2")"; shift 2 ;;
      -d*) db="\$(extract_db "\${1#-d}")"; shift ;;
      postgres://*|postgresql://*) db="\$(extract_db "\$1")"; shift ;;
      -*) args+=("\$1"); shift ;;
      *)
        if [ -f "\$1" ]; then
          args+=("\$(copy_to_container "\$1")")
        else
          args+=("\$1")
        fi
        shift
        ;;
    esac
  done
  exec docker exec "\$CONTAINER" pg_restore -U "\$DB_USER" -d "\$db" "\${args[@]}"
}

case "\$(basename "\$0")" in
  psql*) run_psql "\$@" ;;
  pg_dump*) run_pg_dump "\$@" ;;
  pg_restore*) run_pg_restore "\$@" ;;
  *) echo "Unsupported wrapper name: \$(basename "\$0")" >&2; exit 2 ;;
esac
EOF
  chmod +x "$wrapper"
  ln -sf "$wrapper" "$bin_dir/psql"
  ln -sf "$wrapper" "$bin_dir/pg_dump"
  ln -sf "$wrapper" "$bin_dir/pg_restore"
  export PATH="$bin_dir:$PATH"
  PSQL_BIN="$bin_dir/psql"
  PG_DUMP_BIN="$bin_dir/pg_dump"
  PG_RESTORE_BIN="$bin_dir/pg_restore"
  export PSQL_BIN PG_DUMP_BIN PG_RESTORE_BIN
  info "PostgreSQL client wrappers ready in $bin_dir (psql, pg_dump, pg_restore -> Docker container $PG_CONTAINER)"
}

managed_database_url() {
  local url="${1:-}" rest host_port path_db port
  case "$url" in
    postgresql://*|postgres://*) ;;
    *) return 1 ;;
  esac
  rest="${url#*://}"
  rest="${rest#*@}"
  case "$rest" in
    */*) host_port="${rest%%/*}"; path_db="${rest#*/}"; path_db="${path_db%%\?*}" ;;
    *) return 1 ;;
  esac
  [ "$path_db" = "$PGDATABASE" ] || return 1
  port="${host_port##*:}"
  [ "$port" = "$host_port" ] && port="5432"
  case "${host_port%%:*}" in
    localhost|127.0.0.1) ;;
    *) return 1 ;;
  esac
  case "$port" in
    5432|55432|55433|55440|"$PGPORT") return 0 ;;
    *) return 1 ;;
  esac
}

ensure_docker_postgres() {
  mkdir -p "$LOCAL_DIR"
  ensure_docker_running

  local need_create=1
  if docker inspect "$PG_CONTAINER" >/dev/null 2>&1; then
    local port_info existing_port=""
    port_info="$(docker port "$PG_CONTAINER" 5432/tcp 2>/dev/null | head -1 || true)"
    if [ -n "$port_info" ]; then
      existing_port="${port_info##*:}"
    fi
    local line
    while IFS= read -r line; do
      case "$line" in
        POSTGRES_USER=*) PGUSER_LOCAL="${line#POSTGRES_USER=}" ;;
        POSTGRES_DB=*) PGDATABASE="${line#POSTGRES_DB=}" ;;
      esac
    done < <(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$PG_CONTAINER")
    if [ "$existing_port" != "$PGPORT" ]; then
      info "Recreating container $PG_CONTAINER on free port $PGPORT (currently ${existing_port:-none}); data volume $PG_VOLUME is preserved"
      run docker rm -f "$PG_CONTAINER" >/dev/null
    else
      need_create=0
      if ! docker inspect -f '{{.State.Running}}' "$PG_CONTAINER" 2>/dev/null | grep -q true; then
        info "Starting existing Docker container $PG_CONTAINER"
        run docker start "$PG_CONTAINER" >/dev/null
      else
        info "Docker container $PG_CONTAINER already running on localhost:$PGPORT"
      fi
    fi
  fi
  if [ "$need_create" -eq 1 ]; then
    info "Creating Docker Desktop PostgreSQL 16 container $PG_CONTAINER on localhost:$PGPORT"
    docker volume create "$PG_VOLUME" >/dev/null 2>&1 || true
    run docker run -d \
      --name "$PG_CONTAINER" \
      --restart unless-stopped \
      -e "POSTGRES_USER=$PGUSER_LOCAL" \
      -e "POSTGRES_DB=$PGDATABASE" \
      -e "POSTGRES_PASSWORD=dev-only-password" \
      -e "POSTGRES_HOST_AUTH_METHOD=trust" \
      -p "127.0.0.1:${PGPORT}:5432" \
      -v "${PG_VOLUME}:/var/lib/postgresql/data" \
      -v "${ROOT_DIR}:/work" \
      "$PG_IMAGE" >/dev/null
  fi

  local i ready=0
  for i in $(seq 1 60); do
    if docker exec "$PG_CONTAINER" pg_isready -U "$PGUSER_LOCAL" -d postgres >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  [ "$ready" -eq 1 ] || die "PostgreSQL 16 container $PG_CONTAINER did not become ready on port $PGPORT."

  local exists
  exists="$(docker exec "$PG_CONTAINER" psql -U "$PGUSER_LOCAL" -d postgres -X -tAc \
    "SELECT 1 FROM pg_database WHERE datname = '$PGDATABASE';" 2>/dev/null | tr -d '[:space:]' || true)"
  if [ "$exists" != "1" ]; then
    run docker exec "$PG_CONTAINER" createdb -U "$PGUSER_LOCAL" "$PGDATABASE"
    info "Created database $PGDATABASE"
  else
    info "Database $PGDATABASE already exists"
  fi

  MANAGED_DB_URL="postgresql://${PGUSER_LOCAL}@127.0.0.1:${PGPORT}/${PGDATABASE}"
  install_pg_client_wrappers
}

validate_database_connection() {
  local url="$1" version major can_create
  version="$("$PSQL_BIN" "$url" -X -tAc "SHOW server_version_num;" | tr -d '[:space:]')"
  major=$((version / 10000))
  if [ "$major" -ne 16 ]; then
    die "TARGET_DATABASE_URL must point at PostgreSQL 16; server is major version ${major:-unknown}."
  fi
  can_create="$("$PSQL_BIN" "$url" -X -tAc \
    "SELECT CASE WHEN rolsuper OR rolcreatedb THEN 1 ELSE 0 END FROM pg_roles WHERE rolname = current_user;" | tr -d '[:space:]')"
  if [ "$can_create" != "1" ]; then
    die "The PostgreSQL role in TARGET_DATABASE_URL needs CREATEDB for the test suite."
  fi
  info "PostgreSQL 16 reachable; role can create test databases"
}

configure_database() {
  section "Database container and migrations"
  validate_database_settings
  local db_url="${TARGET_DATABASE_URL:-$MANAGED_DB_URL}"

  if managed_database_url "$db_url"; then
    ensure_docker_postgres
    db_url="$MANAGED_DB_URL"
    if [ "${TARGET_DATABASE_URL:-}" != "$db_url" ]; then
      env_set TARGET_DATABASE_URL "$db_url"
      export TARGET_DATABASE_URL="$db_url"
    fi
  else
    ensure_docker_postgres
    die "TARGET_DATABASE_URL points at a custom server ($db_url). The dev setup script now uses Docker Desktop PostgreSQL; clear TARGET_DATABASE_URL in .env to use the managed container."
  fi

  export TARGET_DATABASE_URL="$db_url"
  validate_database_connection "$TARGET_DATABASE_URL"

  local prisma_bin="$ROOT_DIR/node_modules/.bin/prisma"
  [ -x "$prisma_bin" ] || die "Prisma CLI not found at $prisma_bin. Install dependencies first."
  run "$prisma_bin" migrate deploy
  run npm run db:seed

  local tables migrations seed_org
  tables="$("$PSQL_BIN" "$TARGET_DATABASE_URL" -X -tAc \
    "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';" | tr -d '[:space:]')"
  migrations="$("$PSQL_BIN" "$TARGET_DATABASE_URL" -X -tAc \
    'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;' | tr -d '[:space:]')"
  seed_org="$("$PSQL_BIN" "$TARGET_DATABASE_URL" -X -tAc \
    "SELECT count(*) FROM organization WHERE id = '00000000-0000-0000-0000-000000000001';" | tr -d '[:space:]')"
  [ "${tables:-0}" -gt 0 ] || die "Database has no public tables after migrate deploy."
  [ "${migrations:-0}" -gt 0 ] || die "No finished Prisma migrations found in _prisma_migrations."
  [ "$seed_org" = "1" ] || die "Fixture organization row is missing after db:seed."
  info "Database validated: $tables tables, $migrations finished migration(s), fixture organization seeded"

  local admin_email admin_count
  admin_email="$(env_get SEED_ADMIN_EMAIL)"
  if [ -n "$admin_email" ]; then
    admin_count="$("$PSQL_BIN" "$TARGET_DATABASE_URL" -X -tAc \
      "SELECT count(*) FROM user_account WHERE email = '${admin_email//\'/\'\'}' AND role = 'SUPER_ADMIN';" | tr -d '[:space:]')"
    [ "${admin_count:-0}" -ge 1 ] || die "SEED_ADMIN_EMAIL is set but no seeded SUPER_ADMIN user was found."
    info "Seeded admin user verified: $admin_email"
  fi
}

install_node_deps() {
  section "Node dependencies"
  local need_install=0
  if [ "$UPGRADE" -eq 1 ] || [ ! -d "$ROOT_DIR/node_modules" ] || [ ! -f "$ROOT_DIR/node_modules/.package-lock.json" ]; then
    need_install=1
  elif [ "$ROOT_DIR/package-lock.json" -nt "$ROOT_DIR/node_modules/.package-lock.json" ]; then
    need_install=1
  fi
  if [ "$need_install" -eq 1 ]; then
    run npm ci --no-audit --no-fund
  else
    info "node_modules is up to date; skipping npm ci (use --upgrade to reinstall)"
  fi
  run npm run db:generate
}

run_web_checks() {
  section "Web verification"
  run npm run type-check
  run npm run lint
  if [ "$SKIP_DB" -eq 0 ]; then
    info "Running tests against temporary databases created on $TARGET_DATABASE_URL"
    run npm test
  else
    warn "Database setup skipped; npm test was not run."
  fi
  run npm run audit
  run npm run build
  [ -f "$ROOT_DIR/.next/BUILD_ID" ] || die "Next.js production build did not produce .next/BUILD_ID."
  info "Next.js production build: $ROOT_DIR/.next"
}

set_java_home() {
  JAVA_HOME_DETECTED=""
  if [ "$OS" = "macos" ] && [ -x /usr/libexec/java_home ]; then
    JAVA_HOME_DETECTED="$(/usr/libexec/java_home -v 17 2>/dev/null || /usr/libexec/java_home 2>/dev/null || true)"
  elif have java; then
    local java_bin=""
    if have javac; then
      java_bin="$(command -v javac)"
    else
      java_bin="$(command -v java)"
    fi
    java_bin="$(readlink -f "$java_bin" 2>/dev/null || printf '%s' "$java_bin")"
    JAVA_HOME_DETECTED="$(cd "$(dirname "$java_bin")/.." 2>/dev/null && pwd || true)"
  fi
  if [ -n "$JAVA_HOME_DETECTED" ] && [ -x "$JAVA_HOME_DETECTED/bin/java" ]; then
    export JAVA_HOME="$JAVA_HOME_DETECTED"
    info "JAVA_HOME=$JAVA_HOME"
  fi
}

ensure_java() {
  section "Java 17+"
  local major="0"
  if have java; then
    major="$(java_major || echo 0)"
  fi
  if [ "${major:-0}" -ge 17 ] 2>/dev/null; then
    info "Java $major already installed"
    set_java_home
    return 0
  fi
  warn "Java 17 or newer is required for the Android build."
  if [ "$OS" = "macos" ]; then
    brew_ensure_cask temurin@17
  elif have apt-get; then
    confirm "Install OpenJDK 17 with apt-get?" || die "Java install declined."
    run sudo apt-get install -y openjdk-17-jdk
  elif have dnf; then
    confirm "Install OpenJDK 17 with dnf?" || die "Java install declined."
    run sudo dnf install -y java-17-openjdk-devel
  else
    die "Install JDK 17 manually and re-run."
  fi
  set_java_home
}

validate_java() {
  section "Validate Java"
  have java || die "java is not on PATH after installation."
  local major
  major="$(java_major || true)"
  if [ "${major:-0}" -lt 17 ] 2>/dev/null; then
    die "Java 17+ is required; found major version ${major:-unknown}."
  fi
  info "Java major version $major"
  set_java_home
  if [ -n "$JAVA_HOME_DETECTED" ] && [ -x "$JAVA_HOME_DETECTED/bin/java" ]; then
    info "JAVA_HOME points at a working JDK"
  else
    warn "JAVA_HOME could not be resolved; Gradle may still find java on PATH."
  fi
}

download_android_cmdline_tools() {
  local os_tag zip_name url tmpdir
  case "$OS" in
    macos) os_tag="mac" ;;
    linux|wsl) os_tag="linux" ;;
    *) die "Unsupported OS for Android command-line tools: $OS" ;;
  esac
  zip_name="commandlinetools-${os_tag}-${ANDROID_CMDLINE_TOOLS_VERSION}_latest.zip"
  url="https://dl.google.com/android/repository/${zip_name}"
  tmpdir="$(mktemp -d)"
  info "Downloading $url"
  curl -fL --retry 3 --connect-timeout 20 -o "$tmpdir/$zip_name" "$url"
  unzip -q "$tmpdir/$zip_name" -d "$tmpdir"
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  rm -rf "$ANDROID_HOME/cmdline-tools/latest"
  mv "$tmpdir/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$tmpdir"
  SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
  [ -x "$SDKMANAGER" ] || die "The Android command-line tools archive did not contain sdkmanager."
  info "Installed sdkmanager at $SDKMANAGER"
}

ensure_android_sdk() {
  section "Android SDK"
  if [ -z "$ANDROID_HOME" ]; then
    if [ "$OS" = "macos" ]; then
      ANDROID_HOME="$HOME/Library/Android/sdk"
    else
      ANDROID_HOME="$HOME/Android/Sdk"
    fi
  fi
  export ANDROID_HOME
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
  mkdir -p "$ANDROID_HOME"

  SDKMANAGER="$(find_sdkmanager || true)"
  if [ -z "$SDKMANAGER" ]; then
    download_android_cmdline_tools
  else
    info "Using sdkmanager at $SDKMANAGER"
  fi

  info "Accepting Android SDK licenses"
  set +o pipefail
  yes | "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --licenses >/dev/null 2>&1 || true
  set -o pipefail

  local compile_sdk
  compile_sdk="$(awk -F= '/compileSdk[[:space:]]*=/{gsub(/[^0-9]/,"",$2); print $2; exit}' \
    "$ANDROID_DIR/app/build.gradle.kts" 2>/dev/null || true)"
  compile_sdk="${compile_sdk:-36}"
  COMPILE_SDK="$compile_sdk"

  local packages=()
  if [ ! -x "$ANDROID_HOME/platform-tools/adb" ]; then
    packages+=("platform-tools")
  fi
  if [ ! -d "$ANDROID_HOME/platforms/android-${COMPILE_SDK}" ]; then
    packages+=("platforms;android-${COMPILE_SDK}")
  fi
  if [ ! -d "$ANDROID_HOME/build-tools/${COMPILE_SDK}.0.0" ]; then
    packages+=("build-tools;${COMPILE_SDK}.0.0")
  fi
  if [ "${#packages[@]}" -eq 0 ]; then
    info "Android SDK packages already present; no download"
  else
    info "Installing missing Android packages: ${packages[*]}"
    "$SDKMANAGER" --sdk_root="$ANDROID_HOME" "${packages[@]}"
  fi

  if [ "$WITH_EMULATOR" -eq 1 ]; then
    setup_emulator "$COMPILE_SDK"
  fi
}

setup_emulator() {
  local compile_sdk="$1" abi avdmanager image needed
  if [ "$ARCH" = "arm64" ] || [ "$ARCH" = "aarch64" ]; then
    abi="arm64-v8a"
  else
    abi="x86_64"
  fi
  image="system-images;android-${compile_sdk};google_apis;${abi}"
  needed=()
  if [ ! -x "$ANDROID_HOME/emulator/emulator" ]; then
    needed+=("emulator")
  fi
  if [ ! -d "$ANDROID_HOME/system-images/android-${compile_sdk}/google_apis/${abi}" ]; then
    needed+=("$image")
  fi
  if [ "${#needed[@]}" -eq 0 ]; then
    info "Emulator and $image already present; no download"
  else
    info "Installing missing emulator packages: ${needed[*]}"
    "$SDKMANAGER" --sdk_root="$ANDROID_HOME" "${needed[@]}"
  fi
  avdmanager="$(dirname "$SDKMANAGER")/avdmanager"
  [ -x "$avdmanager" ] || { warn "avdmanager not found; emulator image installed but AVD not created."; return 0; }
  if ! "$avdmanager" list avd 2>/dev/null | grep -q "Name: payroll_api_${compile_sdk}"; then
    info "Creating AVD payroll_api_${compile_sdk}"
    printf 'no\n' | "$avdmanager" create avd \
      -n "payroll_api_${compile_sdk}" \
      -k "$image" \
      -d pixel_7 \
      --force
  else
    info "AVD payroll_api_${compile_sdk} already exists"
  fi
}

validate_android_sdk() {
  section "Validate Android SDK"
  [ -n "$ANDROID_HOME" ] && [ -d "$ANDROID_HOME" ] || die "ANDROID_HOME is not a directory."
  [ -n "$SDKMANAGER" ] && [ -x "$SDKMANAGER" ] || die "sdkmanager is missing after installation."
  [ -x "$ANDROID_HOME/platform-tools/adb" ] || die "platform-tools/adb is missing."
  [ -d "$ANDROID_HOME/platforms/android-$COMPILE_SDK" ] || die "platforms;android-$COMPILE_SDK is missing."
  [ -d "$ANDROID_HOME/build-tools/$COMPILE_SDK.0.0" ] || die "build-tools;$COMPILE_SDK.0.0 is missing."
  info "sdkmanager: $SDKMANAGER"
  info "adb: $ANDROID_HOME/platform-tools/adb"
  info "platform: android-$COMPILE_SDK"
  info "build-tools: $COMPILE_SDK.0.0"
}

write_local_properties() {
  local file="$ANDROID_DIR/local.properties" tmp
  tmp="$(mktemp)"
  if [ -f "$file" ]; then
    awk '!/^[[:space:]]*sdk\.dir[[:space:]]*=/' "$file" > "$tmp"
  fi
  printf 'sdk.dir=%s\n' "$ANDROID_HOME" >> "$tmp"
  mv "$tmp" "$file"
  info "Set sdk.dir=$ANDROID_HOME in android/local.properties"
}

configure_android_project() {
  section "Android project"
  write_local_properties
  chmod +x "$ANDROID_DIR/gradlew" 2>/dev/null || true
}

validate_android_project() {
  section "Validate Android project"
  [ -x "$ANDROID_DIR/gradlew" ] || die "android/gradlew is not executable."
  grep -qF "sdk.dir=$ANDROID_HOME" "$ANDROID_DIR/local.properties" || die "android/local.properties does not point at $ANDROID_HOME."
  info "gradlew executable"
  info "local.properties sdk.dir verified"
}

build_android() {
  section "Gradle unit tests and debug build"
  warn "The first Gradle run downloads the wrapper, plugins and dependencies (can take 10+ minutes)."
  (
    cd "$ANDROID_DIR"
    ./gradlew --version
    ./gradlew testDebugUnitTest :app:assembleDebug --console=plain
  )
  info "Android unit tests and debug build completed"
}

validate_android_build() {
  section "Validate Android build"
  local apk
  apk="$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
  [ -f "$apk" ] || die "Debug APK was not produced at $apk."
  [ -s "$apk" ] || die "Debug APK is empty at $apk."
  info "APK: $apk ($(du -h "$apk" | awk '{print $1}'))"

  local xml_list xml_count fail=0 xml
  xml_list="$(find "$ANDROID_DIR" -path '*/build/test-results/testDebugUnitTest/*.xml' -type f 2>/dev/null || true)"
  [ -n "$xml_list" ] || die "No Android unit test XML reports were found."
  while IFS= read -r xml; do
    [ -n "$xml" ] || continue
    if grep -qE 'failures="[1-9]|errors="[1-9]' "$xml"; then
      fail=1
    fi
  done <<< "$xml_list"
  [ "$fail" -eq 0 ] || die "Android unit test XML reports contain failures or errors."
  xml_count="$(printf '%s\n' "$xml_list" | wc -l | tr -d ' ')"
  info "Android unit test reports: $xml_count XML file(s), no failures/errors"
  if [ -x "$ANDROID_HOME/platform-tools/adb" ]; then
    info "adb: $("$ANDROID_HOME/platform-tools/adb" version 2>/dev/null | head -1)"
  fi
}

print_summary() {
  section "Ready"
  local display_url=""
  if [ -n "${TARGET_DATABASE_URL:-}" ]; then
    display_url="$(printf '%s' "$TARGET_DATABASE_URL" | sed -E 's#(://[^:/@]+):[^@]*@#\1:***@#')"
  fi
  printf 'Web dev server:  cd %s && npm run dev   # port %s\n' "$ROOT_DIR" "$WEB_PORT"
  printf 'Web URL:         http://localhost:%s\n' "$WEB_PORT"
  if [ -n "$CLOUDFLARE_URL" ]; then
    printf 'Cloudflare URL:  %s\n' "$CLOUDFLARE_URL"
    printf 'Cloudflare login: %s/login\n' "$CLOUDFLARE_URL"
  else
    warn "Cloudflare quick tunnel URL unavailable (see .local/cloudflared.err.log)."
  fi
  if [ "$SKIP_DB" -eq 0 ]; then
    printf 'PostgreSQL:      %s\n' "${display_url:-see .env}"
    printf 'Docker:          container %s (%s)\n' "$PG_CONTAINER" "$PG_IMAGE"
    printf 'PSQL_BIN:        %s\n' "${PSQL_BIN:-psql}"
    case "$(env_get SEED_DEMO_USERS)" in
      true|1)
        local seed_password
        seed_password="$(env_get SEED_DEMO_PASSWORD)"
        [ -n "$seed_password" ] || seed_password="$DEMO_PASSWORD"
        printf '\nSeeded dev credentials (one per user type):\n'
        printf '  %-12s %-30s %-12s %s\n' "Role" "Email" "Mobile" "Password"
        printf '  %-12s %-30s %-12s %s\n' "----" "-----" "------" "--------"
        printf '  %-12s %-30s %-12s %s\n' "SUPER_ADMIN" "superadmin@payroll.local" "9000000001" "$seed_password"
        printf '  %-12s %-30s %-12s %s\n' "ADMIN" "admin@payroll.local" "9000000002" "$seed_password"
        printf '  %-12s %-30s %-12s %s\n' "SUPERVISOR" "supervisor@payroll.local" "9000000003" "$seed_password"
        printf '  %-12s %-30s %-12s %s\n' "EMPLOYEE" "employee@payroll.local" "9000000004" "$seed_password"
        printf '  %-12s %-30s %-12s %s\n' "VIEWER" "viewer@payroll.local" "9000000005" "$seed_password"
        ;;
    esac
    if [ -n "$(env_get SEED_ADMIN_EMAIL)" ]; then
      printf 'Seed admin:      %s (from .env)\n' "$(env_get SEED_ADMIN_EMAIL)"
    fi
    printf '\nPlatform endpoints:\n'
    printf '  Web:           http://localhost:%s\n' "$WEB_PORT"
    printf '  Web login:     http://localhost:%s/login\n' "$WEB_PORT"
    printf '  Android API:   http://10.0.2.2:%s/api/mobile/v1/ (emulator)\n' "$WEB_PORT"
    printf '  Android API:   http://<this-machine-LAN-IP>:%s/api/mobile/v1/ (physical device, macOS/Linux/WSL)\n' "$WEB_PORT"
    if [ -n "$CLOUDFLARE_URL" ]; then
      printf '  Android API:   %s/api/mobile/v1/ (Cloudflare tunnel)\n' "$CLOUDFLARE_URL"
    fi
    printf '  Android build: cd android && ./gradlew testDebugUnitTest :app:assembleDebug --console=plain\n'
  else
    warn "Database setup, migrations, seed and npm test were skipped."
  fi
  if [ "$SKIP_ANDROID" -eq 0 ]; then
    printf 'Android SDK:     %s\n' "$ANDROID_HOME"
    printf 'Open project:    %s\n' "$ANDROID_DIR"
    printf 'Build again:     cd android && ./gradlew testDebugUnitTest :app:assembleDebug --console=plain\n'
    if [ "$SKIP_ANDROID_BUILD" -eq 0 ]; then
      printf 'Debug APK:       %s\n' "$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
    else
      warn "Android Gradle tests/build were skipped."
    fi
  else
    warn "Android setup skipped."
  fi
  printf '\nDev-only note: the Docker Desktop PostgreSQL container %s uses trust auth on localhost:%s\n' "$PG_CONTAINER" "$PGPORT"
  printf 'and generated dev secrets in .env. Do not treat local checks as staging or production evidence.\n'
}

main() {
  detect_platform
  validate_database_settings
  machine_report
  software_report

  if [ "$CHECK_ONLY" -eq 1 ]; then
    check_readiness
    exit 0
  fi

  install_base_prereqs
  validate_base_prereqs
  ensure_env_file
  install_node_deps

  if [ "$SKIP_DB" -eq 0 ]; then
    configure_database
  else
    warn "Database setup skipped (--skip-db)."
  fi

  if [ "$SKIP_ANDROID" -eq 0 ]; then
    ensure_java
    validate_java
    ensure_android_sdk
    validate_android_sdk
    configure_android_project
    validate_android_project
  fi

  run_web_checks

  if [ "$SKIP_ANDROID" -eq 0 ] && [ "$SKIP_ANDROID_BUILD" -eq 0 ]; then
    build_android
    validate_android_build
  fi

  start_cloudflare_tunnel
  print_summary
}

main "$@"
