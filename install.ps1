# RemoteDeck Universal Windows Setup and Updater
# Paste into PowerShell on any Windows 10/11 laptop:
#   [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm "https://raw.githubusercontent.com/jeevesh-2010/remotedeck/main/install.ps1?t=$(Get-Date -UFormat %s)" | iex

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RepoOwner  = "jeevesh-2010"
$RepoName   = "remotedeck"
$Branch     = "main"
$InstallDir = if ($env:REMOTEDECK_DIR) { $env:REMOTEDECK_DIR } else { Join-Path $env:LOCALAPPDATA "RemoteDeckApp" }
$Port       = if ($env:REMOTEDECK_PORT) { [int]$env:REMOTEDECK_PORT } else { 8765 }
$NoLaunch   = ($env:REMOTEDECK_NO_LAUNCH -eq "1")
$SkipFw     = ($env:REMOTEDECK_SKIP_FIREWALL -eq "1")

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
    $ErrorActionPreference = "Continue"
    foreach ($candidate in @("python", "py")) {
        $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
        if (-not $cmd) { continue }
        try {
            $pyArgs = if ($candidate -eq "py") {
                @("-3", "-c", "import sys; print(str(sys.version_info[0])+'.'+str(sys.version_info[1])+'|'+sys.executable)")
            } else {
                @("-c", "import sys; print(str(sys.version_info[0])+'.'+str(sys.version_info[1])+'|'+sys.executable)")
            }
            $out = & $candidate @pyArgs 2>$null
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
Write-Host "  RemoteDeck - Universal Windows Installer" -ForegroundColor White
Write-Host "===============================================" -ForegroundColor DarkGray

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

    # 1. Ensure Python 3.10+
    Write-Step "Checking Python 3.10+"
    $pythonExe = Find-Python
    if (-not $pythonExe) {
        Write-WarnMsg "Python 3.10+ not found. Downloading official Python 3.12.10 from python.org..."
        $is64 = [Environment]::Is64BitOperatingSystem
        $pyFile = if ($is64) { "python-3.12.10-amd64.exe" } else { "python-3.12.10.exe" }
        $pyUrl = "https://www.python.org/ftp/python/3.12.10/$pyFile"
        $pyInstaller = Join-Path $env:TEMP $pyFile
        try {
            Invoke-WebRequest -Uri $pyUrl -OutFile $pyInstaller -UseBasicParsing -TimeoutSec 120
            if (-not (Test-Path $pyInstaller) -or (Get-Item $pyInstaller).Length -lt 10MB) {
                throw "Downloaded Python installer looks incomplete."
            }
            Write-Ok "Downloaded $pyFile. Installing silently (takes ~30 seconds)..."
            $proc = Start-Process -FilePath $pyInstaller -ArgumentList "/quiet InstallAllUsers=0 PrependPath=1 Include_test=0 Include_launcher=1" -Wait -PassThru
            if ($proc.ExitCode -ne 0) {
                Write-WarnMsg "Per-user install returned code $($proc.ExitCode), retrying system-wide..."
                $proc2 = Start-Process -FilePath $pyInstaller -ArgumentList "/quiet InstallAllUsers=1 PrependPath=1 Include_test=0 Include_launcher=1" -Wait -PassThru
                if ($proc2.ExitCode -ne 0) {
                    throw "Python installer exited with code $($proc2.ExitCode)."
                }
            }
            $env:PATH = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
            $pythonExe = Find-Python
            if (-not $pythonExe) {
                foreach ($direct in @(
                    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"),
                    "C:\Program Files\Python312\python.exe"
                )) {
                    if (Test-Path $direct) { $pythonExe = $direct; break }
                }
            }
        } finally {
            Remove-Item -Path $pyInstaller -Force -ErrorAction SilentlyContinue
        }
    }
    if (-not $pythonExe) {
        Write-Host ""
        Write-Host "Python 3.10+ is required. Please install it from:" -ForegroundColor Red
        Write-Host "  https://www.python.org/downloads/windows/" -ForegroundColor White
        Write-Host "Be sure to check 'Add python.exe to PATH', then re-run this command." -ForegroundColor Yellow
        return
    }
    Write-Ok "Using Python: $pythonExe"

    # 2. Stop any running RemoteDeck instance before updating files
    Write-Step "Stopping any existing RemoteDeck instance"
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        ($_.Name -in @("python.exe", "pythonw.exe")) -and ($_.CommandLine -like "*remotedeck*main.py*")
    } | ForEach-Object {
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 600
    Write-Ok "Ready to install into $InstallDir"

    # 3. Download latest files from GitHub (no Git required)
    Write-Step "Downloading RemoteDeck from GitHub ($RepoOwner/$RepoName@$Branch)"
    $zipUrl = "https://github.com/$RepoOwner/$RepoName/archive/refs/heads/$Branch.zip"
    $tmpRoot = Join-Path $env:TEMP ("remotedeck-install-" + [guid]::NewGuid().ToString("N"))
    $zipPath = Join-Path $tmpRoot "remotedeck.zip"
    $extractDir = Join-Path $tmpRoot "extracted"
    New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null

    try {
        Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing -TimeoutSec 120
        if (-not (Test-Path $zipPath) -or (Get-Item $zipPath).Length -lt 100KB) {
            throw "Downloaded archive looks incomplete."
        }
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

        $srcRoot = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
        if (-not $srcRoot) {
            throw "Downloaded archive appears empty."
        }

        New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

        foreach ($item in Get-ChildItem -Path $srcRoot.FullName -Force) {
            $dest = Join-Path $InstallDir $item.Name
            if ($item.Name -eq "companion" -and (Test-Path $dest)) {
                foreach ($sub in Get-ChildItem -Path $item.FullName -Force) {
                    if ($sub.Name -eq ".venv") { continue }
                    $subDest = Join-Path $dest $sub.Name
                    if ($sub.PSIsContainer) {
                        if (Test-Path $subDest) {
                            Remove-Item -Path $subDest -Recurse -Force
                        }
                        Copy-Item -Path $sub.FullName -Destination $subDest -Recurse -Force
                    } else {
                        Copy-Item -Path $sub.FullName -Destination $subDest -Force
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

    # 4. Create / update Python virtual environment and dependencies
    $companionDir = Join-Path $InstallDir "companion"
    $venvDir = Join-Path $companionDir ".venv"
    $venvPy = Join-Path $venvDir "Scripts\python.exe"
    $reqFile = Join-Path $companionDir "requirements.txt"

    Write-Step "Setting up Python virtual environment and packages"
    $venvOk = $false
    if (Test-Path $venvPy) {
        try {
            & $venvPy -c "import sys; assert sys.version_info >= (3, 10)" 2>$null
            if ($LASTEXITCODE -eq 0) { $venvOk = $true }
        } catch {
            $venvOk = $false
        }
    }
    if (-not $venvOk) {
        if (Test-Path $venvDir) {
            Write-WarnMsg "Existing virtual environment looks broken. Recreating..."
            Remove-Item -Path $venvDir -Recurse -Force
        }
        & $pythonExe -m venv $venvDir
        if ($LASTEXITCODE -ne 0) { throw "Failed to create virtual environment." }
    }
    & $venvPy -m pip install --upgrade pip --disable-pip-version-check --quiet
    & $venvPy -m pip install -r $reqFile --disable-pip-version-check
    if ($LASTEXITCODE -ne 0) { throw "Failed to install Python dependencies from requirements.txt." }
    Write-Ok "Companion packages installed."

    # 5. Verify prebuilt PWA exists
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
        $sc.Description = "RemoteDeck - Wireless Entertainment Remote"
        $sc.WindowStyle = 7
        $sc.Save()
        Write-Ok "Shortcut created: $shortcutPath"
    } catch {
        Write-WarnMsg "Could not create Desktop shortcut: $($_.Exception.Message)"
    }

    # 7. Configure Windows Firewall rules (Private Wi-Fi, TCP 8765 HTTP + 8766 HTTPS Gyro)
    if (-not $SkipFw) {
        $HttpsPort = 8766
        $PortsToOpen = @($Port, $HttpsPort)
        Write-Step "Configuring Windows Firewall for local Wi-Fi (TCP $($PortsToOpen -join ', '))"
        $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        foreach ($p in $PortsToOpen) {
            $ruleName = "RemoteDeck Local Wi-Fi ($p)"
            try {
                $existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
                if ($existing) {
                    Write-Ok "Firewall rule already exists for port $p."
                } elseif ($isAdmin) {
                    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $p -Profile Private -ErrorAction Stop | Out-Null
                    Write-Ok "Firewall rule added for port $p."
                } else {
                    Write-WarnMsg "Requesting Administrator approval for firewall rule (port $p)..."
                    $fwCmd = "New-NetFirewallRule -DisplayName '$ruleName' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $p -Profile Private | Out-Null"
                    Start-Process powershell -Verb RunAs -Wait -ArgumentList "-NoProfile -Command `"$fwCmd`""
                    Write-Ok "Firewall rule configured for port $p."
                }
            } catch {
                Write-WarnMsg "Skipped firewall rule for port $p (run companion\scripts\setup_firewall.ps1 as Admin later)."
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
} catch {
    Write-Host ""
    Write-Host "===============================================" -ForegroundColor Red
    Write-Host "  Installation error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "===============================================" -ForegroundColor Red
}
