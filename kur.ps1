# Lilium kurulumu
# Kullanim: PowerShell'de   irm https://lilium045.github.io/lilium/kur.ps1 | iex
#
# Ne yapar:
#  1. Bilgisayarin ekran kartina ve bellegine bakip uygun yapay zeka modelini secer
#  2. Python 3.12 yoksa kurar (sadece bu kullanici icin, yonetici izni gerekmez)
#  3. Lilium'u indirir, kendi Python ortamini ve paketlerini kurar
#  4. Ollama yoksa kurar ve secilen Gemma modelini indirir
#  5. Masaustune ve Baslat menusune kisayol ekler, Lilium'u acar
# Tekrar calistirilirsa Lilium'u gunceller; ayarlarin ve ogrendiklerin korunur.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$PAKET_ADRESI   = if ($env:LILIUM_ZIP) { $env:LILIUM_ZIP } else { 'https://github.com/Lilium045/lilium/releases/latest/download/Lilium-Asistan.zip' }
$PYTHON_ADRESI  = 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe'
$OLLAMA_ADRESI  = 'https://ollama.com/download/OllamaSetup.exe'
$TEST           = [bool]$env:LILIUM_TEST     # Test: kisayol ekleme ve acma yok

function Yaz($metin, $renk = 'Gray') { Write-Host "  $metin" -ForegroundColor $renk }
function Adim($no, $metin) { Write-Host ''; Write-Host "  [$no/6] $metin" -ForegroundColor Magenta }

function AsciiMi($yol) { return -not ($yol -match '[^\x00-\x7F]') }

function Indir($adres, $dosya) {
    if (Test-Path $adres) { Copy-Item $adres $dosya; return }
    Invoke-WebRequest -Uri $adres -OutFile $dosya -UseBasicParsing
}

# Windows PowerShell 5.1'de, hata akisi yonlendirilen bir program (taskkill, pip...) hata yazarsa
# 'Stop' ayari tum kurulumu durdurur. Bu tur zararsiz cagrilar bu sarmalayicinin icinde yapilir.
function Sessiz([scriptblock]$is) {
    $onceki = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $is } catch {} finally { $ErrorActionPreference = $onceki }
}

function LiliumuKapat($klasor) {
    # Lilium kendini kapatirken (guncelleme) ayni anda burada da kapatilir; surec coktan bittiyse sorun degil.
    for ($i = 0; $i -lt 10; $i++) {
        $acik = @(Get-CimInstance Win32_Process -Filter "Name='pythonw.exe' OR Name='python.exe'" -ErrorAction SilentlyContinue |
                  Where-Object { $_.ExecutablePath -like "$klasor*" -or $_.CommandLine -like "*$klasor*" })
        if (-not $acik.Count) { return }
        foreach ($s in $acik) { Sessiz { & taskkill.exe /F /T /PID $s.ProcessId *> $null } }
        Start-Sleep -Milliseconds 700
    }
}

Write-Host ''
Write-Host '  Lilium kurulumu' -ForegroundColor Magenta
Write-Host '  Bu islem internet hizina gore 10-40 dakika surebilir. Pencereyi kapatma.'

$gecici = Join-Path $env:TEMP ('lilium-kurulum-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $gecici -Force | Out-Null

try {
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'Lilium 64 bit Windows gerektirir.' }

    # Kurulum yeri: ses modeli Turkce harfli klasorlerde acilamayabildigi icin gerekirse C:\LiliumAsistan
    $aday = Join-Path $env:LOCALAPPDATA 'Programs\LiliumAsistan'
    $HEDEF = if ($env:LILIUM_HEDEF) { $env:LILIUM_HEDEF } elseif (AsciiMi $aday) { $aday } else { 'C:\LiliumAsistan' }

    # ------------------------------------------------------------------ 1. Donanim
    Adim 1 'Bilgisayarin taniniyor'
    $ramGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
    $nvidia = $false; $vramGB = 0; $kartAdi = ''
    try {
        $smi = & nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits 2>$null
        if ($LASTEXITCODE -eq 0 -and $smi) {
            $p = ($smi | Select-Object -First 1).Split(',')
            $kartAdi = $p[0].Trim(); $vramGB = [math]::Round([int]$p[1].Trim() / 1024); $nvidia = $true
        }
    } catch {}
    if (-not $kartAdi) {
        $kart = Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1
        if ($kart) { $kartAdi = $kart.Name }
    }

    # Lilium'un performans profilleriyle ayni secim (performans.py)
    if ($nvidia -and $vramGB -ge 11)    { $MODEL = 'gemma4:12b'; $neden = 'Guclu profil' }
    elseif ($nvidia -and $vramGB -ge 7) { $MODEL = 'gemma4:e2b'; $neden = 'Dengeli profil' }
    elseif ($nvidia)                    { $MODEL = 'gemma4:e2b'; $neden = 'Hafif profil' }
    else                                { $MODEL = 'gemma4:e2b'; $neden = 'Islemci profili: NVIDIA karti yok, yavas calisabilir' }
    $modelDosyasi = Join-Path $HEDEF 'model.json'
    if ($env:LILIUM_MODEL) { $MODEL = $env:LILIUM_MODEL; $neden = 'elle secildi' }
    elseif (Test-Path $modelDosyasi) {
        # Guncelleme: daha once secilen model korunur
        try { $onceki = (Get-Content $modelDosyasi -Raw | ConvertFrom-Json).model; if ($onceki) { $MODEL = $onceki; $neden = 'onceki kurulumdan' } } catch {}
    }

    Yaz "Bellek: $ramGB GB   Ekran karti: $(if ($kartAdi) { $kartAdi } else { 'bilinmiyor' })$(if ($nvidia) { " ($vramGB GB)" })"
    Yaz "Secilen yapay zeka modeli: $MODEL ($neden)" 'Green'
    if ($ramGB -lt 8) { Yaz 'Uyari: 8 GB''tan az bellek var; Lilium calisir ama yapay zeka yavas olabilir.' 'Yellow' }

    $surucu = (Split-Path $HEDEF -Qualifier)
    $bos = [math]::Round((Get-PSDrive ($surucu.TrimEnd(':'))).Free / 1GB)
    if ($bos -lt 15) { Yaz "Uyari: $surucu surucusunde $bos GB bos yer var; en az 15 GB onerilir." 'Yellow' }

    # ------------------------------------------------------------------ 2. Python
    Adim 2 'Python hazirlaniyor'
    $python = $null
    foreach ($y in @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:LOCALAPPDATA\Python\pythoncore-3.12-64\python.exe", "$env:ProgramFiles\Python312\python.exe")) {
        if (Test-Path $y) { $python = $y; break }
    }
    if (-not $python) {
        try { $py = & py -3.12 -c "import sys;print(sys.executable)" 2>$null; if ($LASTEXITCODE -eq 0 -and $py) { $python = $py.Trim() } } catch {}
    }
    if (-not $python) {
        Yaz 'Python 3.12 indiriliyor (yaklasik 25 MB)...'
        $kur = Join-Path $gecici 'python-kur.exe'
        Indir $PYTHON_ADRESI $kur
        Yaz 'Python kuruluyor...'
        $islem = Start-Process -FilePath $kur -ArgumentList '/quiet','InstallAllUsers=0','PrependPath=0','Include_test=0','Include_launcher=0','Shortcuts=0','Include_doc=0' -Wait -PassThru
        if ($islem.ExitCode -ne 0) { throw "Python kurulamadi (kod $($islem.ExitCode))." }
        $python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
        if (-not (Test-Path $python)) { throw 'Python kuruldu ama bulunamadi.' }
    }
    Yaz "Python: $python"

    # ------------------------------------------------------------------ 3. Lilium dosyalari
    Adim 3 'Lilium indiriliyor'
    # Acik Lilium'u kapat (sanal ortamin baslattigi asil Python da kapansin diye agaciyla birlikte)
    LiliumuKapat $HEDEF
    $zip = Join-Path $gecici 'Lilium-Asistan.zip'
    Indir $PAKET_ADRESI $zip
    Expand-Archive -Path $zip -DestinationPath $gecici -Force
    $kaynak = Join-Path $gecici 'Lilium'
    if (-not (Test-Path (Join-Path $kaynak 'uygulama.py'))) { throw 'Indirilen paket beklenen dosyalari icermiyor.' }
    New-Item -ItemType Directory -Path $HEDEF -Force | Out-Null
    # Ustune kopyala: kodlar guncellenir, kullanicinin ayar dosyalari (json) yerinde kalir
    Copy-Item -Path (Join-Path $kaynak '*') -Destination $HEDEF -Recurse -Force
    $yeniSurum = (Get-Content (Join-Path $kaynak 'surum.txt') -ErrorAction SilentlyContinue | Select-Object -First 1)
    $kurulan = (Get-Content (Join-Path $HEDEF 'surum.txt') -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($yeniSurum -and $kurulan -ne $yeniSurum) { throw "Dosyalar kopyalanamadi (kurulu: $kurulan, yeni: $yeniSurum). Lilium acik olabilir; kapatip tekrar dene." }
    Yaz "Konum: $HEDEF$(if ($yeniSurum) { "   Surum: $yeniSurum" })"

    # ------------------------------------------------------------------ 4. Python paketleri
    Adim 4 'Paketler kuruluyor (ilk seferde birkac yuz MB)'
    $venvPy = Join-Path $HEDEF '.venv\Scripts\python.exe'
    if (-not (Test-Path $venvPy)) {
        & $python -m venv (Join-Path $HEDEF '.venv')
        if ($LASTEXITCODE -ne 0) { throw 'Python ortami olusturulamadi.' }
    }
    Sessiz { & $venvPy -m pip install --upgrade pip --quiet --disable-pip-version-check *> $null }
    & $venvPy -m pip install -r (Join-Path $HEDEF 'gereksinimler.txt') --quiet --disable-pip-version-check
    if ($LASTEXITCODE -ne 0) { throw 'Python paketleri kurulamadi. Internet baglantini kontrol edip tekrar dene.' }
    if ($nvidia) {
        Yaz 'NVIDIA ekran karti bulundu: ses tanima icin ekran karti paketleri kuruluyor...'
        & $venvPy -m pip install -r (Join-Path $HEDEF 'gereksinimler-nvidia.txt') --quiet --disable-pip-version-check
        if ($LASTEXITCODE -ne 0) { Yaz 'Ekran karti paketleri kurulamadi; ses tanima islemcide calisacak.' 'Yellow' }
    }
    Yaz 'Paketler tamam.' 'Green'

    # ------------------------------------------------------------------ 5. Ollama ve model
    Adim 5 "Yapay zeka hazirlaniyor ($MODEL)"
    function OllamaYolu {
        $k = Get-Command ollama -ErrorAction SilentlyContinue
        if ($k) { return $k.Source }
        $y = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
        if (Test-Path $y) { return $y }
        return $null
    }
    $ollama = OllamaYolu
    if (-not $ollama) {
        Yaz 'Ollama indiriliyor (yapay zekayi bilgisayarda calistiran program)...'
        $kur = Join-Path $gecici 'OllamaSetup.exe'
        Indir $OLLAMA_ADRESI $kur
        Yaz 'Ollama kuruluyor...'
        $islem = Start-Process -FilePath $kur -ArgumentList '/VERYSILENT','/NORESTART','/SUPPRESSMSGBOXES' -Wait -PassThru
        if ($islem.ExitCode -ne 0) { throw "Ollama kurulamadi (kod $($islem.ExitCode))." }
        $ollama = OllamaYolu
        if (-not $ollama) { throw 'Ollama kuruldu ama bulunamadi.' }
    }
    $calisiyor = $false
    try { Invoke-WebRequest 'http://127.0.0.1:11434/api/version' -UseBasicParsing -TimeoutSec 3 | Out-Null; $calisiyor = $true } catch {}
    if (-not $calisiyor) {
        Start-Process -FilePath $ollama -ArgumentList 'serve' -WindowStyle Hidden
        for ($i = 0; $i -lt 30 -and -not $calisiyor; $i++) {
            Start-Sleep 1
            try { Invoke-WebRequest 'http://127.0.0.1:11434/api/version' -UseBasicParsing -TimeoutSec 2 | Out-Null; $calisiyor = $true } catch {}
        }
        if (-not $calisiyor) { throw 'Ollama baslatilamadi.' }
    }
    $liste = @(Sessiz { & $ollama list 2>$null })
    $varMi = $liste -match ('^' + [regex]::Escape($MODEL) + '\s')
    if ($varMi) {
        Yaz "$MODEL zaten bilgisayarda." 'Green'
    } else {
        Yaz "$MODEL indiriliyor. Model birkac GB; bu adim en uzun suren kisim..."
        & $ollama pull $MODEL
        if ($LASTEXITCODE -ne 0) { throw "Model indirilemedi: $MODEL" }
    }
    [IO.File]::WriteAllText((Join-Path $HEDEF 'model.json'), "{`"model`": `"$MODEL`"}", (New-Object Text.UTF8Encoding $false))

    # ------------------------------------------------------------------ 6. Kisayollar
    Adim 6 'Kisayollar ekleniyor'
    $pythonw = Join-Path $HEDEF '.venv\Scripts\pythonw.exe'
    if (-not $TEST) {
        $kabuk = New-Object -ComObject WScript.Shell
        foreach ($yer in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
            if (-not $yer) { continue }
            $k = $kabuk.CreateShortcut((Join-Path $yer 'Lilium.lnk'))
            $k.TargetPath = $pythonw
            $k.Arguments = 'uygulama.py'
            $k.WorkingDirectory = $HEDEF
            $k.IconLocation = (Join-Path $HEDEF 'lilium.ico')
            $k.Description = 'Lilium - Turkce sesli asistan'
            $k.Save()
        }
    }

    Write-Host ''
    Yaz 'Lilium kuruldu!' 'Green'
    Yaz 'Ilk acilista ses tanima modeli indirilir; Lilium hazir olana kadar bir-iki dakika bekle.'
    Yaz 'Kullanmak icin "Lilium" de ve komutunu soyle. Ornek: "Lilium, sesi kis".'
    if (-not $TEST) { Start-Process -FilePath $pythonw -ArgumentList 'uygulama.py' -WorkingDirectory $HEDEF }
}
catch {
    Write-Host ''
    Yaz ('Kurulum tamamlanamadi: ' + $_.Exception.Message) 'Red'
    Yaz 'Tekrar denemek icin ayni komutu yeniden calistirabilirsin; kaldigi yerden devam eder.'
    # Lilium kapanmis kalmasin: kurulu surum varsa yeniden ac
    $eskiPy = if ($HEDEF) { Join-Path $HEDEF '.venv\Scripts\pythonw.exe' } else { $null }
    if (-not $TEST -and $eskiPy -and (Test-Path $eskiPy) -and (Test-Path (Join-Path $HEDEF 'uygulama.py'))) {
        Start-Process -FilePath $eskiPy -ArgumentList 'uygulama.py' -WorkingDirectory $HEDEF
        Yaz 'Lilium onceki haliyle yeniden acildi.'
    }
    # Pencere hemen kapanmasin ki hata okunabilsin
    if (-not $TEST) { try { Read-Host '  Kapatmak icin Enter''a bas' | Out-Null } catch {} }
}
finally {
    Remove-Item -Path $gecici -Recurse -Force -ErrorAction SilentlyContinue
}
