# Allows RemoteDeck mobile remote (HTTP 8765 + HTTPS Gyro Air-Mouse 8766) over Private Wi-Fi
param([int[]]$Ports = @(8765, 8766))

foreach ($Port in $Ports) {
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
}
Read-Host "Press Enter to close"
