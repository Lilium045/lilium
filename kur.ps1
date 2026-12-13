# Lilium kurulumu
# Kullanim: PowerShell'de  irm https://lilium045.github.io/lilium/kur.ps1 | iex
# Lilium'u %LOCALAPPDATA%\Programs\Lilium klasorune kurar, masaustu ve Baslat menusu kisayolu ekler.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Indirmeyi hizlandirir

$adres  = 'https://github.com/Lilium045/lilium/releases/latest/download/Lilium-Windows.zip'
$hedef  = Join-Path $env:LOCALAPPDATA 'Programs\Lilium'
$gecici = Join-Path $env:TEMP ('lilium-kurulum-' + [guid]::NewGuid().ToString('N'))

Write-Host ''
Write-Host '  Lilium kuruluyor...' -ForegroundColor Magenta

try {
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'Lilium 64 bit Windows gerektirir.' }

    # Acik bir Lilium varsa kapat (dosyalar degistirilebilsin)
    Get-Process -Name 'Lilium' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$hedef*" } | Stop-Process -Force -ErrorAction SilentlyContinue

    New-Item -ItemType Directory -Path $gecici -Force | Out-Null
    $zip = Join-Path $gecici 'Lilium-Windows.zip'

    Write-Host '  1/3  Indiriliyor (yaklasik 110 MB)...'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $adres -OutFile $zip -UseBasicParsing

    Write-Host '  2/3  Kuruluyor...'
    Expand-Archive -Path $zip -DestinationPath $gecici -Force
    $kaynak = Join-Path $gecici 'Lilium'
    if (-not (Test-Path (Join-Path $kaynak 'Lilium.exe'))) { throw 'Indirilen paket beklenen dosyalari icermiyor.' }
    if (Test-Path $hedef) { Remove-Item -Path $hedef -Recurse -Force }
    New-Item -ItemType Directory -Path (Split-Path $hedef) -Force | Out-Null
    Move-Item -Path $kaynak -Destination $hedef

    Write-Host '  3/3  Kisayollar ekleniyor...'
    $exe = Join-Path $hedef 'Lilium.exe'
    $kabuk = New-Object -ComObject WScript.Shell
    $yerler = @(
        [Environment]::GetFolderPath('Desktop'),
        [Environment]::GetFolderPath('Programs')
    )
    foreach ($yer in $yerler) {
        if (-not $yer) { continue }
        $k = $kabuk.CreateShortcut((Join-Path $yer 'Lilium.lnk'))
        $k.TargetPath = $exe
        $k.WorkingDirectory = $hedef
        $k.IconLocation = "$exe,0"
        $k.Description = 'Lilium - Turkce sesli asistan'
        $k.Save()
    }

    Write-Host ''
    Write-Host '  Lilium kuruldu! Aciliyor...' -ForegroundColor Green
    Write-Host "  Konum: $hedef"
    Start-Process -FilePath $exe -WorkingDirectory $hedef
}
catch {
    Write-Host ''
    Write-Host ('  Kurulum tamamlanamadi: ' + $_.Exception.Message) -ForegroundColor Red
    Write-Host '  Zip dosyasini elle indirmek icin: https://lilium045.github.io/lilium/#kurulum'
}
finally {
    Remove-Item -Path $gecici -Recurse -Force -ErrorAction SilentlyContinue
}
