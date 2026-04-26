@echo off
title Flow HSI - Inventario de equipo
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$p='%~f0'; $c=[System.IO.File]::ReadAllText($p); $m='### FLOW_HSI_POWERSHELL ###'; $i=$c.LastIndexOf($m); if ($i -lt 0) { throw 'No se encontro el script interno.' }; Invoke-Expression $c.Substring($i + $m.Length)"
exit /b %ERRORLEVEL%
### FLOW_HSI_POWERSHELL ###
param(
  [string]$ApiUrl = "https://inventario.hardsoft.com.mx",
  [string]$ApiToken = "1234",
  [switch]$NoPause
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$Host.UI.RawUI.WindowTitle = "Flow HSI - Inventario de equipo"

function Write-Header {
  Clear-Host
  Write-Host ""
  Write-Host "============================================================" -ForegroundColor DarkCyan
  Write-Host "        FLOW HSI - INVENTARIO DE EQUIPO" -ForegroundColor Cyan
  Write-Host "============================================================" -ForegroundColor DarkCyan
  Write-Host ""
  Write-Host "Este asistente revisa tu equipo y envia el inventario al sistema." -ForegroundColor Gray
  Write-Host "No cierres esta ventana hasta ver el mensaje de terminado." -ForegroundColor Gray
  Write-Host ""
}

function Write-Step {
  param([string]$Text)
  Write-Host ("  > " + $Text) -ForegroundColor Cyan
}

function Write-Ok {
  param([string]$Text)
  Write-Host ("  OK  " + $Text) -ForegroundColor Green
}

function Write-Warn {
  param([string]$Text)
  Write-Host ("  !   " + $Text) -ForegroundColor Yellow
}

function Write-Fail {
  param([string]$Text)
  Write-Host ("  X   " + $Text) -ForegroundColor Red
}

function Pause-IfNeeded {
  if (-not $NoPause) {
    Write-Host ""
    Read-Host "Presiona Enter para cerrar"
  }
}

function Read-Required {
  param([string]$Prompt)

  do {
    $value = Read-Host $Prompt
    if (-not [string]::IsNullOrWhiteSpace($value)) {
      return $value.Trim()
    }
    Write-Warn "Este dato es requerido."
  } while ($true)
}

function Get-SafeValue {
  param([scriptblock]$Script, $Default = $null)

  try {
    & $Script
  } catch {
    $Default
  }
}

function Get-RegistryValue {
  param([string]$Path, [string]$Name)

  Get-SafeValue {
    (Get-ItemProperty -Path $Path -Name $Name -ErrorAction Stop).$Name
  }
}

function Get-FirstIpv4 {
  param($NetworkAdapters)

  foreach ($adapter in $NetworkAdapters) {
    $ip = @($adapter.IPAddress | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' -and $_ -notmatch '^169\.254\.' } | Select-Object -First 1)
    if ($ip) { return $ip[0] }
  }

  return $null
}

function Get-OfficeVersion {
  $paths = @(
    "HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration",
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Office\ClickToRun\Configuration",
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\O365ProPlusRetail - es-es",
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\O365ProPlusRetail - es-es"
  )

  foreach ($path in $paths) {
    $productName = Get-RegistryValue -Path $path -Name "ProductReleaseIds"
    $version = Get-RegistryValue -Path $path -Name "VersionToReport"
    $displayName = Get-RegistryValue -Path $path -Name "DisplayName"
    $displayVersion = Get-RegistryValue -Path $path -Name "DisplayVersion"

    if ($displayName -or $productName -or $version -or $displayVersion) {
      return (@($displayName, $productName, $version, $displayVersion) | Where-Object { $_ }) -join " | "
    }
  }

  return $null
}

function Convert-ProductState {
  param($State)

  if ($null -eq $State) { return "Sin estado" }
  $hex = "{0:X6}" -f [int]$State
  $enabled = $hex.Substring(2, 2)
  $updated = $hex.Substring(4, 2)
  $enabledText = if ($enabled -in @("10", "11")) { "Activo" } else { "Detectado" }
  $updatedText = if ($updated -eq "00") { "Actualizado" } else { "Revisar actualizacion" }
  return "$enabledText / $updatedText / Estado $State"
}

function Get-ShortUserName {
  param([string]$Name)

  $parts = @($Name.Trim().Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries))
  if ($parts.Count -ge 2) { return "$($parts[0]) $($parts[1])" }
  if ($parts.Count -eq 1) { return $parts[0] }
  return ""
}

function Get-MemoryTypeName {
  param($Code)

  $number = 0
  if ($null -ne $Code) { $number = [int]$Code }

  switch ($number) {
    20 { "DDR" }
    21 { "DDR2" }
    24 { "DDR3" }
    26 { "DDR4" }
    34 { "DDR5" }
    default { "" }
  }
}

function Get-CleanWindowsName {
  param([string]$Name)

  return ($Name -replace "^Microsoft\s+", "" -replace "\s+\d+\.\d+\.\d+.*$", "" -replace "\s+Build\s+\d+.*$", "").Trim()
}

function Get-CleanOfficeName {
  param([string]$Name)

  if ($Name -match "365|O365|Microsoft 365") { return "365" }
  if ($Name -match "\b(2013|2016|2019|2021|2024)\b") { return $Matches[1] }
  return (($Name -split "\|")[0] -replace "^Microsoft\s+", "" -replace "^Office\s+", "").Trim()
}

function Get-CleanAntivirusName {
  param([string]$Name)

  if ($Name -match "eset") { return "ESET" }
  if ($Name -match "avast") { return "Avast" }
  if ($Name -match "avg") { return "AVG" }
  if ($Name -match "kaspersky") { return "Kaspersky" }
  if ($Name -match "bitdefender") { return "Bitdefender" }
  if ($Name -match "mcafee") { return "McAfee" }
  if ($Name -match "norton") { return "Norton" }
  if ($Name -match "defender|windows security|seguridad de windows") { return "Windows Defender" }
  return (($Name -split ",")[0] -replace "Antivirus", "").Trim()
}

function Get-AntivirusName {
  param($Products)

  $names = (($Products | Select-Object -ExpandProperty displayName) -join ", ")
  $externalService = Get-SafeValue {
    if (Get-Service -Name "ekrn" -ErrorAction SilentlyContinue) { return "ESET" }
    if (Get-Service -Name "Avast*" -ErrorAction SilentlyContinue | Select-Object -First 1) { return "Avast" }
    if (Get-Service -Name "AVG*" -ErrorAction SilentlyContinue | Select-Object -First 1) { return "AVG" }
    if (Get-Service -Name "KAVFS*" -ErrorAction SilentlyContinue | Select-Object -First 1) { return "Kaspersky" }
    return $null
  }

  if ($externalService) { return $externalService }
  return Get-CleanAntivirusName -Name $names
}

function Get-ZabbixStatus {
  $service = Get-SafeValue { Get-Service -Name "Zabbix Agent*" -ErrorAction SilentlyContinue | Select-Object -First 1 }
  if ($service) { return "Servicio $($service.Status)" }
  return "Pendiente"
}

function Get-WazuhStatus {
  $service = Get-SafeValue { Get-Service -Name "WazuhSvc" -ErrorAction SilentlyContinue | Select-Object -First 1 }
  if ($service) { return "Servicio $($service.Status)" }
  return "Pendiente"
}

Write-Header

Write-Host "Datos del usuario" -ForegroundColor White
$fullName = Read-Required "Nombre completo"
Write-Host ""

try {
  Write-Step "Leyendo informacion general del equipo..."
  $computerSystem = Get-CimInstance Win32_ComputerSystem
  $bios = Get-CimInstance Win32_BIOS
  $baseBoard = Get-SafeValue { Get-CimInstance Win32_BaseBoard | Select-Object -First 1 }
  $processor = Get-CimInstance Win32_Processor | Select-Object -First 1
  $os = Get-CimInstance Win32_OperatingSystem
  $timezone = Get-SafeValue { Get-TimeZone }
  Write-Ok "Equipo identificado: $env:COMPUTERNAME"

  Write-Step "Leyendo memoria RAM..."
  $memoryModules = @(Get-CimInstance Win32_PhysicalMemory)
  $ramBytes = ($memoryModules | Measure-Object -Property Capacity -Sum).Sum
  $ramGb = if ($ramBytes) { [math]::Round($ramBytes / 1GB, 2) } else { $null }
  $memoryArray = Get-SafeValue { Get-CimInstance Win32_PhysicalMemoryArray | Select-Object -First 1 }
  Write-Ok "RAM detectada: $ramGb GB"

  Write-Step "Leyendo discos fisicos y unidades..."
  $physicalDisks = @(Get-CimInstance Win32_DiskDrive)
  $physicalDiskDetails = @(Get-SafeValue { Get-PhysicalDisk } @())
  $logicalDisks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3")
  Write-Ok "Discos detectados: $($physicalDisks.Count)"

  Write-Step "Leyendo red..."
  $networkAdapters = @(Get-CimInstance Win32_NetworkAdapterConfiguration | Where-Object { $_.IPEnabled -eq $true -and $_.IPAddress })
  $primaryNetwork = $networkAdapters | Select-Object -First 1
  $ipv4 = Get-FirstIpv4 -NetworkAdapters $networkAdapters
  $ipText = if ($ipv4) { $ipv4 } else { "Sin IP" }
  Write-Ok "IP principal: $ipText"

  Write-Step "Leyendo Windows, Office y antivirus..."
  $officeVersion = Get-OfficeVersion
  $antivirusProducts = @(Get-SafeValue {
    Get-CimInstance -Namespace "root\SecurityCenter2" -ClassName AntiVirusProduct |
      Select-Object displayName, productState, pathToSignedProductExe
  } @())
  Write-Ok "Software principal detectado"

  Write-Step "Preparando inventario..."
  $machineGuid = Get-RegistryValue -Path "HKLM:\SOFTWARE\Microsoft\Cryptography" -Name "MachineGuid"
  $agentId = if ($machineGuid) { $machineGuid } elseif ($bios.SerialNumber) { $bios.SerialNumber } else { $env:COMPUTERNAME }
  $domainOrWorkgroup = if ($computerSystem.PartOfDomain) { $computerSystem.Domain } else { $computerSystem.Workgroup }
  $shortUserName = Get-ShortUserName -Name $fullName

  $ramPayload = [ordered]@{
    totalGb = $ramGb
    slotsUsed = $memoryModules.Count
    slotsTotal = $memoryArray.MemoryDevices
    modules = @($memoryModules | ForEach-Object {
      [ordered]@{
        manufacturer = ($_.Manufacturer -as [string]).Trim()
        capacityGb = if ($_.Capacity) { [math]::Round($_.Capacity / 1GB, 2) } else { $null }
        speed = $_.Speed
        configuredSpeed = $_.ConfiguredClockSpeed
        type = Get-MemoryTypeName -Code $_.SMBIOSMemoryType
        slot = $_.DeviceLocator
        bank = $_.BankLabel
        partNumber = ($_.PartNumber -as [string]).Trim()
        serialNumber = ($_.SerialNumber -as [string]).Trim()
      }
    })
  }

  $diskPayload = @($physicalDisks | ForEach-Object {
    $disk = $_
    $detail = $physicalDiskDetails |
      Where-Object {
        ($_.SerialNumber -and $disk.SerialNumber -and ($_.SerialNumber.Trim() -eq $disk.SerialNumber.Trim())) -or
        ($_.FriendlyName -and $disk.Model -and ($disk.Model -like "*$($_.FriendlyName)*" -or $_.FriendlyName -like "*$($disk.Model)*"))
      } |
      Select-Object -First 1

    [ordered]@{
      name = $disk.Caption
      model = $disk.Model
      serialNumber = ($disk.SerialNumber -as [string]).Trim()
      interfaceType = $disk.InterfaceType
      mediaType = $disk.MediaType
      type = if ($detail.MediaType -and $detail.MediaType -ne "Unspecified") { [string]$detail.MediaType } else { $disk.MediaType }
      busType = if ($detail.BusType) { [string]$detail.BusType } else { $disk.InterfaceType }
      partitions = $disk.Partitions
      capacityGb = if ($disk.Size) { [math]::Round($disk.Size / 1GB, 2) } else { $null }
      healthStatus = if ($detail.HealthStatus) { [string]$detail.HealthStatus } else { $null }
      operationalStatus = if ($detail.OperationalStatus) { ($detail.OperationalStatus -join ", ") } else { $null }
      status = $disk.Status
    }
  })

  $logicalDiskPayload = @($logicalDisks | ForEach-Object {
    [ordered]@{
      name = $_.DeviceID
      label = $_.VolumeName
      capacityGb = if ($_.Size) { [math]::Round($_.Size / 1GB, 2) } else { $null }
      freeGb = if ($_.FreeSpace) { [math]::Round($_.FreeSpace / 1GB, 2) } else { $null }
      fileSystem = $_.FileSystem
    }
  })

  $networkPayload = @($networkAdapters | ForEach-Object {
    [ordered]@{
      description = $_.Description
      macAddress = $_.MACAddress
      ipAddress = @($_.IPAddress)
      gateway = @($_.DefaultIPGateway)
      dns = @($_.DNSServerSearchOrder)
      dhcpEnabled = $_.DHCPEnabled
      dhcpServer = $_.DHCPServer
    }
  })

  $payload = [ordered]@{
    agentId = $agentId
    hostname = $env:COMPUTERNAME
    username = $env:USERNAME
    displayName = $fullName
    email = $null
    area = $null
    position = $null
    ipAddress = $ipv4
    macAddress = $primaryNetwork.MACAddress
    manufacturer = $computerSystem.Manufacturer
    model = $computerSystem.Model
    serialNumber = $bios.SerialNumber
    processor = $processor.Name
    ramGb = $ramGb
    ram = $ramPayload
    disks = $diskPayload
    osName = Get-CleanWindowsName -Name $os.Caption
    osVersion = $os.Version
    osBuild = $os.BuildNumber
    officeVersion = Get-CleanOfficeName -Name $officeVersion
    antivirusName = Get-AntivirusName -Products $antivirusProducts
    antivirusState = (($antivirusProducts | ForEach-Object { Convert-ProductState $_.productState }) -join ", ")
    wazuhStatus = Get-WazuhStatus
    zabbixStatus = Get-ZabbixStatus
    status = "Detectado"
    source = "windows-agent-script"
    collectedAt = (Get-Date).ToString("o")
    rawExtra = [ordered]@{
      userFullName = $fullName
      shortUserName = $shortUserName
      domainOrWorkgroup = $domainOrWorkgroup
      computerType = $computerSystem.PCSystemType
      totalPhysicalMemoryGb = if ($computerSystem.TotalPhysicalMemory) { [math]::Round($computerSystem.TotalPhysicalMemory / 1GB, 2) } else { $null }
      biosVersion = ($bios.SMBIOSBIOSVersion -as [string])
      biosReleaseDate = $bios.ReleaseDate
      baseBoardManufacturer = $baseBoard.Manufacturer
      baseBoardProduct = $baseBoard.Product
      baseBoardSerialNumber = $baseBoard.SerialNumber
      processorCores = $processor.NumberOfCores
      processorLogicalProcessors = $processor.NumberOfLogicalProcessors
      processorMaxClockMhz = $processor.MaxClockSpeed
      osArchitecture = $os.OSArchitecture
      osInstallDate = $os.InstallDate
      osLastBoot = $os.LastBootUpTime
      timezone = $timezone.Id
      logicalDisks = $logicalDiskPayload
      networkAdapters = $networkPayload
    }
  }

  $json = $payload | ConvertTo-Json -Depth 12
  $headers = @{
    "Content-Type" = "application/json"
    "x-inventory-token" = $ApiToken
  }
  $endpoint = $ApiUrl.TrimEnd("/") + "/api/inventory/assets"

  Write-Step "Enviando inventario a $endpoint ..."
  $response = Invoke-RestMethod -Method Post -Uri $endpoint -Headers $headers -Body $json -TimeoutSec 45

  if (-not $response.ok -or -not $response.asset) {
    throw "La API respondio, pero no devolvio un inventario valido. Respuesta: $($response | ConvertTo-Json -Depth 6)"
  }

  Write-Host ""
  Write-Host "============================================================" -ForegroundColor DarkGreen
  Write-Host "        INVENTARIO ENVIADO CORRECTAMENTE" -ForegroundColor Green
  Write-Host "============================================================" -ForegroundColor DarkGreen
  Write-Host ""
  Write-Host "Equipo:       $($response.asset.hostname)" -ForegroundColor White
  Write-Host "Usuario:      $fullName" -ForegroundColor White
  Write-Host "IP:           $($response.asset.ipAddress)" -ForegroundColor White
  Write-Host "ID Flow HSI:  $($response.asset.id)" -ForegroundColor White
  Write-Host ""
  Write-Ok "Ya puedes cerrar esta ventana."
  Pause-IfNeeded
} catch {
  Write-Host ""
  Write-Host "============================================================" -ForegroundColor DarkRed
  Write-Host "        NO SE PUDO ENVIAR EL INVENTARIO" -ForegroundColor Red
  Write-Host "============================================================" -ForegroundColor DarkRed
  Write-Host ""
  Write-Fail $_.Exception.Message

  if ($_.ErrorDetails.Message) {
    Write-Host ""
    Write-Host $_.ErrorDetails.Message -ForegroundColor DarkYellow
  }

  Write-Host ""
  Write-Host "Revisa:" -ForegroundColor White
  Write-Host "- Que la plataforma este abierta en $ApiUrl" -ForegroundColor Gray
  Write-Host "- Que INVENTORY_AGENT_TOKEN del servidor sea igual a $ApiToken" -ForegroundColor Gray
  Write-Host "- Si se ejecuta desde otra PC, cambia localhost por la IP del servidor" -ForegroundColor Gray
  Write-Host "- Que Windows permita ejecutar PowerShell" -ForegroundColor Gray
  Pause-IfNeeded
  exit 1
}
