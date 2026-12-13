<#
.SYNOPSIS
    Theo doi nodered/flows.json va tu dong dong bo + nap lai (full deploy) len Node-RED khi file thay doi.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\nodered\watch_flows.ps1
    powershell -ExecutionPolicy Bypass -File .\nodered\watch_flows.ps1 -Once
#>
param(
    [string]$SourceFile = (Join-Path $PSScriptRoot "flows.json"),
    [string]$TargetFile = (Join-Path $env:USERPROFILE ".node-red\flows.json"),
    [string]$AdminUrl = "http://localhost:1880/flows",
    [int]$PollSeconds = 2,
    [switch]$Once
)

$ErrorActionPreference = "Stop"

function Get-Sha256([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Sync-And-Deploy([string]$Src, [string]$Dst, [string]$Url) {
    $raw = [System.IO.File]::ReadAllText($Src, [System.Text.Encoding]::UTF8)

    try {
        $parsed = ConvertFrom-Json -InputObject $raw
        if ($null -eq $parsed -or -not ($parsed -is [System.Array])) {
            Write-Warning "[$(Get-Date -Format 'HH:mm:ss')] Bo qua: flows.json khong phai mang JSON hop le."
            return $false
        }
    } catch {
        Write-Warning "[$(Get-Date -Format 'HH:mm:ss')] Bo qua: JSON chua hop le ($($_.Exception.Message))."
        return $false
    }

    $dstDir = Split-Path -Parent $Dst
    if ($dstDir -and -not (Test-Path -LiteralPath $dstDir)) {
        New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
    }
    Copy-Item -LiteralPath $Src -Destination $Dst -Force

    $bytes = [System.Text.Encoding]::UTF8.GetBytes($raw)
    try {
        $null = Invoke-RestMethod -Uri $Url -Method Post `
            -ContentType "application/json; charset=utf-8" `
            -Headers @{ "Node-RED-Deployment-Type" = "full" } `
            -Body $bytes -TimeoutSec 5
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Da dong bo va nap lai flow len Node-RED ($Url)." -ForegroundColor Green
        return $true
    } catch {
        Write-Warning "[$(Get-Date -Format 'HH:mm:ss')] Da copy sang $Dst, nhung Node-RED chua san sang tai $Url ($($_.Exception.Message))."
        return $false
    }
}

if (-not (Test-Path -LiteralPath $SourceFile)) {
    throw "Khong tim thay file nguon: $SourceFile"
}

$lastSourceHash = Get-Sha256 $SourceFile
$targetHash = Get-Sha256 $TargetFile

if ($Once) {
    $null = Sync-And-Deploy -Src $SourceFile -Dst $TargetFile -Url $AdminUrl
    exit 0
}

Write-Host "Dang theo doi: $SourceFile" -ForegroundColor Cyan
Write-Host "Dich dong bo:  $TargetFile" -ForegroundColor Cyan
Write-Host "Node-RED API:  $AdminUrl (chu ky ${PollSeconds}s, Ctrl+C de dung)" -ForegroundColor Cyan

if ($lastSourceHash -ne $targetHash) {
    $null = Sync-And-Deploy -Src $SourceFile -Dst $TargetFile -Url $AdminUrl
}

while ($true) {
    Start-Sleep -Seconds $PollSeconds
    $currentHash = Get-Sha256 $SourceFile
    if ($currentHash -and $currentHash -ne $lastSourceHash) {
        Start-Sleep -Milliseconds 200
        $currentHash = Get-Sha256 $SourceFile
        if (Sync-And-Deploy -Src $SourceFile -Dst $TargetFile -Url $AdminUrl) {
            $lastSourceHash = $currentHash
        } else {
            # Van cap nhat hash neu file da duoc copy thanh cong de tranh lap canh bao moi 2s khi Node-RED tat
            if ((Get-Sha256 $TargetFile) -eq $currentHash) {
                $lastSourceHash = $currentHash
            }
        }
    }
}
