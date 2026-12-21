# RemoteDeck Universal Windows Setup & Updater
# Run in PowerShell on any Windows 10/11 laptop:
#   irm https://raw.githubusercontent.com/jeevesh-2010/remotedeck/main/install.ps1 | iex

param(
    [string]$RepoOwner = "jeevesh-2010",
    [string]$RepoName  = "remotedeck",
    [string]$Branch    = "main",
    [string]$InstallDir = "$env:LOCALAPPDATA\RemoteDeckApp",
    [int]$Port = 8765,
    [switch]$NoLaunch,
    [switch]$SkipFirewall
)

$ErrorActionPreference = "Stop"

function Write-Step([string]$msg) {
    Write-Host ""
    Write-Host "==> $msg" -ForegroundColor Cyan
}

function Write-Ok([string]$msg) {
    Write-Host "    [OK] $msg" -ForegroundColor Green
}

function Write-WarnMsg([string]$msg) {
    Write-Host "    [!] $msg" -ForegroundColor Yellow
}

function Find-Python {
    # 1. Check python on PATH (must be 3.10+ and real, not empty Microsoft Store stub)
    foreach ($candidate in @("python", "py")) {
        $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
        if (-not $cmd) { continue }
        try {
            $argsList = if ($candidate -eq "py") { @("-3", "-c", "import sys; print(f'{sys.version_info[0]}.{sys.version_info[1]}|{sys.executable}')") } else { @("-c", "import sys; print(f'{sys.version_info[0]}.{sys.version_info[1]}|{sys.executable}')") }
            $out = & $candidate @argsList 2>$null
            if ($LASTEXITCODE -eq 0 -and $out -match "^(\d+)\.(\d+)\|(.+)$") {
                $maj = [int]$matches[1]
                $min = [int]$matches[2]
                $exe = $matches[3].Trim()
                if ($maj -ge 3 -and $min -ge 10 -and (Test-Path $exe)) {
                    return $exe
                }
            }
        } catch {}
    }
    # 2. Check common per-user & system install paths
    $globs = @(
        "$env:LOCALAPPDATA\Programs\Python\Python31*\python.exe",
        "C:\Program Files\Python31*\python.exe"
    )
    foreach ($g in $globs) {
        $found = Get-ChildItem -Path $g -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
        if ($found) { return $found.FullName }
    }
    return $null
}

Write-Host ""
Write-Host "===============================================" -ForegroundColor DarkGray
Write-Host "  RemoteDeck — Universal Windows Installer" -ForegroundColor White
Write-Host "===============================================" -ForegroundColor DarkGray

# 1. Ensure Python 3.10+
Write-Step "Checking Python 3.10+"
$pythonExe = Find-Python
if (-not $pythonExe) {
    Write-WarnMsg "Python 3.10+ not found. Attempting automatic install via winget..."
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget) {
        & winget install -e --id Python.Python.3.12 --scope user --accept-source-agreements --accept-package-agreements
        # Refresh PATH for current session
        $env:PATH = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
        $pythonExe = Find-Python
    }
}
if (-not $pythonExe) {
    Write-Host ""
    Write-Host "Python 3.10+ is required. Please install it from:" -ForegroundColor Red
    Write-Host "  https://www.python.org/downloads/windows/" -ForegroundColor White
    Write-Host "Be sure to check 'Add python.exe to PATH', then re-run this command." -ForegroundColor Yellow
    exit 1
}
Write-Ok "Using Python: $pythonExe"

# 2. Stop any running RemoteDeck instance before updating files
Write-Step "Stopping any existing RemoteDeck instance"
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    ($_.Name -in @("python.exe", "pythonw.exe")) -and ($_.CommandLine -like "*remotedeck*main.py*")
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
Write-Ok "Ready to install into $InstallDir"

# 3. Download latest files from GitHub (no Git required!)
Write-Step "Downloading RemoteDeck from GitHub ($RepoOwner/$RepoName@$Branch)"
$zipUrl = "https://github.com/$RepoOwner/$RepoName/archive/refs/heads/$Branch.zip"
$tmpRoot = Join-Path $env:TEMP ("remotedeck-install-" + [guid]::NewGuid().ToString("N"))
$zipPath = Join-Path $tmpRoot "remotedeck.zip"
$extractDir = Join-Path $tmpRoot "extracted"
New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

    $srcRoot = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
    if (-not $srcRoot) {
        throw "Downloaded archive appears empty."
    }

    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

    # Copy code while preserving any existing companion\.venv
    foreach ($item in Get-ChildItem -Path $srcRoot.FullName -Force) {
        $dest = Join-Path $InstallDir $item.Name
        if ($item.Name -eq "companion" -and (Test-Path $dest)) {
            foreach ($sub in Get-ChildItem -Path $item.FullName -Force) {
                $subDest = Join-Path $dest $sub.Name
                if ($sub.Name -ne ".venv") {
                    Copy-Item -Path $sub.FullName -Destination $subDest -Recurse -Force
                }
            }
        } else {
            if ($item.PSIsContainer -and (Test-Path $dest)) {
                Remove-Item -Path $dest -Recurse -Force
            }
            Copy-Item -Path $item.FullName -Destination $dest -Recurse -Force
        }
    }
    Write-Ok "Files updated cleanly."
} finally {
    Remove-Item -Path $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue
}

# 4. Create / update Python virtual environment & dependencies
$companionDir = Join-Path $InstallDir "companion"
$venvDir = Join-Path $companionDir ".venv"
$venvPy = Join-Path $venvDir "Scripts\python.exe"
$reqFile = Join-Path $companionDir "requirements.txt"

Write-Step "Setting up Python virtual environment & packages"
if (-not (Test-Path $venvPy)) {
    & $pythonExe -m venv $venvDir
    if ($LASTEXITCODE -ne 0) { throw "Failed to create virtual environment." }
}
& $venvPy -m pip install --upgrade pip --quiet
& $venvPy -m pip install -r $reqFile --quiet
if ($LASTEXITCODE -ne 0) { throw "Failed to install Python dependencies from requirements.txt." }
Write-Ok "Companion packages installed."

# 5. Verify prebuilt PWA exists (build only if missing and Node is available)
$distIndex = Join-Path $InstallDir "web\dist\index.html"
if (Test-Path $distIndex) {
    Write-Ok "Prebuilt mobile PWA ready (no Node.js required)."
} else {
    Write-Step "Building mobile PWA"
    $npmCmd = Get-Command "npm.cmd" -ErrorAction SilentlyContinue
    if (-not $npmCmd) { $npmCmd = Get-Command "npm" -ErrorAction SilentlyContinue }
    if ($npmCmd) {
        Push-Location (Join-Path $InstallDir "web")
        & $npmCmd.Source install --no-audit --no-fund
        & $npmCmd.Source run build
        Pop-Location
        Write-Ok "Mobile PWA built."
    } else {
        Write-WarnMsg "web\dist not found and Node.js is not installed."
    }
}

# 6. Create Desktop shortcut
Write-Step "Creating Desktop shortcut"
try {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $shortcutPath = Join-Path $desktop "RemoteDeck.lnk"
    $batPath = Join-Path $companionDir "start_remotedeck.bat"
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($shortcutPath)
    $sc.TargetPath = $batPath
    $sc.WorkingDirectory = $companionDir
    $sc.Description = "RemoteDeck — Wireless Entertainment Remote"
    $sc.WindowStyle = 7  # Minimized launcher window
    $sc.Save()
    Write-Ok "Shortcut created: $shortcutPath"
} catch {
    Write-WarnMsg "Could not create Desktop shortcut: $($_.Exception.Message)"
}

# 7. Configure Windows Firewall rule (Private Wi-Fi, TCP Port 8765)
if (-not $SkipFirewall) {
    Write-Step "Configuring Windows Firewall for local Wi-Fi (TCP $Port)"
    $ruleName = "RemoteDeck Local Wi-Fi ($Port)"
    $existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
    if ($existing) {
        Write-Ok "Firewall rule already exists."
    } else {
        $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        if ($isAdmin) {
            New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Profile Private -ErrorAction SilentlyContinue | Out-Null
            Write-Ok "Firewall rule added."
        } else {
            Write-WarnMsg "Requesting Administrator approval to add the Firewall rule..."
            $fwCmd = "New-NetFirewallRule -DisplayName '$ruleName' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Profile Private | Out-Null"
            try {
                Start-Process powershell -Verb RunAs -Wait -ArgumentList "-NoProfile -Command `"$fwCmd`""
                Write-Ok "Firewall rule configured."
            } catch {
                Write-WarnMsg "Skipped firewall rule (you can click 'Open Firewall' inside RemoteDeck later)."
            }
        }
    }
}

# 8. Launch RemoteDeck Companion
Write-Host ""
Write-Host "===============================================" -ForegroundColor DarkGray
Write-Host "  RemoteDeck installed successfully!" -ForegroundColor Green
Write-Host "  Location: $InstallDir" -ForegroundColor Gray
Write-Host "  Shortcut: Desktop -> RemoteDeck" -ForegroundColor Gray
Write-Host "===============================================" -ForegroundColor DarkGray

if (-not $NoLaunch) {
    Write-Step "Launching RemoteDeck Companion"
    $batPath = Join-Path $companionDir "start_remotedeck.bat"
    Start-Process -FilePath $batPath -WorkingDirectory $companionDir
    Write-Ok "Launched! Scan the QR code that appears with your phone camera."
}
