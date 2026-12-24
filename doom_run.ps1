<#
.SYNOPSIS
Launches the Rephrase local web interface.

.DESCRIPTION
Checks Node.js and project configuration, installs missing dependencies,
starts the local server when needed, and opens the interface in the browser.
#>

$ErrorActionPreference = 'Stop'
$projDir = $PSScriptRoot
$serverUrl = 'http://127.0.0.1:6768/'
$stdoutLog = Join-Path $env:TEMP 'rephrase-server-out.log'
$stderrLog = Join-Path $env:TEMP 'rephrase-server-err.log'

Write-Host '=== Rephrase: Standalone Web Interface launcher ===' -ForegroundColor Cyan

$node = Get-Command node -ErrorAction SilentlyContinue
$npm = Get-Command npm -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js is not installed. Install it from https://nodejs.org/ and try again.' }
if (-not $npm) { throw 'npm is not available. Install Node.js with npm and try again.' }

Write-Host "Node.js $(& $node.Source --version) and npm detected." -ForegroundColor Green
Set-Location -LiteralPath $projDir

if (-not (Test-Path (Join-Path $projDir 'node_modules'))) {
    Write-Host 'Installing npm dependencies...' -ForegroundColor Cyan
    & $npm.Source install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE." }
} else {
    Write-Host 'Dependencies already installed.' -ForegroundColor Green
}

$envFile = Join-Path $projDir '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
    throw ".env file not found at $envFile. Copy .env.example to .env and set GEMINI_API_KEY."
}

# Read only the key value, supporting quotes and trailing comments. Set it for
# this launcher and its child process; setx would only affect future shells.
$keyLine = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*GEMINI_API_KEY\s*=' } | Select-Object -First 1
if (-not $env:GEMINI_API_KEY) {
    if (-not $keyLine) { throw "GEMINI_API_KEY was not found in $envFile." }
    $keyValue = ($keyLine -replace '^\s*GEMINI_API_KEY\s*=\s*', '').Trim()
    if ($keyValue -match '^("([^"]*)"|''([^'']*)'')') {
        if ($Matches[2] -ne $null) { $keyValue = $Matches[2] } else { $keyValue = $Matches[3] }
    } else {
        $keyValue = ($keyValue -split '\s+#', 2)[0].Trim()
    }
    if (-not $keyValue) { throw "GEMINI_API_KEY is empty in $envFile." }
    $env:GEMINI_API_KEY = $keyValue
}
Write-Host 'GEMINI_API_KEY is configured.' -ForegroundColor Green

# Check for the actual page, not just any response from the port.
$serverAlreadyRunning = $false
try {
    $response = Invoke-WebRequest -Uri $serverUrl -TimeoutSec 2 -UseBasicParsing
    $serverAlreadyRunning = $response.StatusCode -eq 200
} catch { }

if (-not $serverAlreadyRunning) {
    Write-Host 'Starting Rephrase server...' -ForegroundColor Cyan
    Remove-Item -LiteralPath $stdoutLog, $stderrLog -Force -ErrorAction SilentlyContinue
    $proc = Start-Process -FilePath $node.Source `
        -ArgumentList @((Join-Path $projDir 'src\server.js')) `
        -WorkingDirectory $projDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
    $global:rephraseServerPid = $proc.Id

    $deadline = (Get-Date).AddSeconds(10)
    do {
        Start-Sleep -Milliseconds 300
        try {
            $response = Invoke-WebRequest -Uri $serverUrl -TimeoutSec 2 -UseBasicParsing
            if ($response.StatusCode -eq 200) { $serverAlreadyRunning = $true; break }
        } catch { }
        $proc.Refresh()
    } while (-not $proc.HasExited -and (Get-Date) -lt $deadline)

    if (-not $serverAlreadyRunning) {
        $details = if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Raw } else { '' }
        throw "Server did not start successfully. See $stderrLog. $details"
    }
    Write-Host "Server started (PID $($proc.Id)). Logs: $stderrLog" -ForegroundColor Green
} else {
    Write-Host 'Server already running on port 6768.' -ForegroundColor Yellow
}

Write-Host "Opening $serverUrl" -ForegroundColor Cyan
Start-Process -FilePath $env:ComSpec -ArgumentList @('/c', 'start', '', $serverUrl) -WindowStyle Hidden
Write-Host 'Rephrase is running. Close the server process to stop it.' -ForegroundColor Green
