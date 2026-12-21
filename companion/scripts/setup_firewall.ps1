# Allows RemoteDeck mobile remote access over local Wi-Fi (Private network profile)
param([int]$Port = 8765)

$ruleName = "RemoteDeck Local Wi-Fi ($Port)"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Firewall rule '$ruleName' already exists." -ForegroundColor Green
} else {
    New-NetFirewallRule `
        -DisplayName $ruleName `
        -Direction Inbound `
        -Action Allow `
        -Protocol TCP `
        -LocalPort $Port `
        -Profile Private `
        -Description "Allow RemoteDeck mobile devices on the same Wi-Fi network to control this PC." | Out-Null
    Write-Host "Added inbound firewall rule '$ruleName' for Private Wi-Fi networks." -ForegroundColor Green
}
Read-Host "Press Enter to close"
