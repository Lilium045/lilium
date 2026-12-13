# Lilium Masaüstü kurulumu
# Bilgisayarın ekran kartına ve belleğine bakar, uygun Gemma modelini seçer,
# gerekiyorsa Python ve Ollama'yı kurar, köprüyü Windows açılışına ekler ve siteyle eşler.

# === Siteyi yayınlayınca burayı kendi adresinle değiştir (birden fazla olabilir) ===
$SiteAdresleri = @("https://lilium045.github.io/lilium", "http://localhost:8000")

$ErrorActionPreference = "Stop"
$Kaynak = Split-Path -Parent $MyInvocation.MyCommand.Path
$Hedef = Join-Path $env:LOCALAPPDATA "LiliumMasaustu"

function Yaz($metin, $renk = "White") { Write-Host $metin -ForegroundColor $renk }
function Baslik($metin) { Write-Host ""; Write-Host "== $metin" -ForegroundColor Magenta }

Yaz "Lilium Masaüstü kuruluyor..." "Magenta"

# --- 1. Donanım ------------------------------------------------------------------------
Baslik "Bilgisayarın tanınıyor"
$ramGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
$vramGB = 0
$gpuAdi = (Get-CimInstance Win32_VideoController | Select-Object -First 1).Name
$sinif = "HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
Get-ChildItem $sinif -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\d{4}$' } | ForEach-Object {
    $o = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
    $bayt = 0
    if ($o."HardwareInformation.qwMemorySize") { $bayt = [double]$o."HardwareInformation.qwMemorySize" }
    elseif ($o."HardwareInformation.MemorySize") {
        $m = $o."HardwareInformation.MemorySize"
        if ($m -is [byte[]]) { $bayt = [double][BitConverter]::ToUInt32($m, 0) } else { $bayt = [double]$m }
    }
    $gb = [math]::Round($bayt / 1GB, 1)
    if ($gb -gt $vramGB) { $vramGB = $gb; if ($o.DriverDesc) { $gpuAdi = $o.DriverDesc } }
}
Yaz "  Ekran kartı : $gpuAdi ($vramGB GB)"
Yaz "  Bellek (RAM): $ramGB GB"

if ($vramGB -ge 10) { $model = "gemma3:12b"; $neden = "güçlü ekran kartı" }
elseif ($vramGB -ge 5 -or $ramGB -ge 16) { $model = "gemma3:4b"; $neden = "dengeli" }
elseif ($ramGB -ge 8) { $model = "gemma3:4b"; $neden = "dengeli (ekran kartı küçük, biraz yavaş olabilir)" }
else { $model = "gemma3:1b"; $neden = "hafif (bu modelle ekran soruları çalışmaz)" }
Yaz "  Seçilen model: $model - $neden" "Green"

# --- 2. Python -------------------------------------------------------------------------
Baslik "Python"
function PythonBul {
    foreach ($aday in @("py", "python")) {
        $k = Get-Command $aday -ErrorAction SilentlyContinue
        if (-not $k) { continue }
        try {
            $argumanlar = if ($aday -eq "py") { @("-3", "-c", "import sys;print(sys.executable)") } else { @("-c", "import sys;print(sys.executable)") }
            $yol = (& $k.Source @argumanlar) 2>$null
            if ($LASTEXITCODE -eq 0 -and $yol -and (Test-Path $yol)) { return $yol.Trim() }
        } catch {}
    }
    return $null
}
$python = PythonBul
if (-not $python) {
    Yaz "  Python bulunamadı, kuruluyor (winget)..."
    winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "User") + ";" + [Environment]::GetEnvironmentVariable("Path", "Machine")
    $python = PythonBul
    if (-not $python) { $python = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe" -ErrorAction SilentlyContinue | Select-Object -Last 1 -ExpandProperty FullName }
}
if (-not $python) { Yaz "  Python kurulamadı. python.org'dan kurup bu dosyayı tekrar çalıştır." "Red"; Read-Host "Kapatmak için Enter"; exit 1 }
$pythonw = Join-Path (Split-Path $python) "pythonw.exe"
if (-not (Test-Path $pythonw)) { $pythonw = $python }
Yaz "  Tamam: $python" "Green"

# --- 3. Ollama -------------------------------------------------------------------------
Baslik "Ollama (yapay zekâ motoru)"
function OllamaBul {
    $k = Get-Command ollama -ErrorAction SilentlyContinue
    if ($k) { return $k.Source }
    $y = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe"
    if (Test-Path $y) { return $y }
    return $null
}
$ollama = OllamaBul
if (-not $ollama) {
    Yaz "  Ollama bulunamadı, kuruluyor (winget)..."
    winget install -e --id Ollama.Ollama --accept-package-agreements --accept-source-agreements
    $ollama = OllamaBul
}
if (-not $ollama) { Yaz "  Ollama kurulamadı. ollama.com adresinden kurup tekrar çalıştır." "Red"; Read-Host "Kapatmak için Enter"; exit 1 }

function OllamaCalisiyor { try { Invoke-RestMethod "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null; return $true } catch { return $false } }
if (-not (OllamaCalisiyor)) {
    Start-Process $ollama -ArgumentList "serve" -WindowStyle Hidden
    for ($i = 0; $i -lt 30 -and -not (OllamaCalisiyor); $i++) { Start-Sleep 1 }
}
Yaz "  Tamam: $ollama" "Green"

Baslik "Model indiriliyor: $model (ilk seferde birkaç dakika sürebilir)"
& $ollama pull $model
if ($LASTEXITCODE -ne 0) { Yaz "  Model indirilemedi. İnternet bağlantını kontrol edip tekrar dene." "Red"; Read-Host "Kapatmak için Enter"; exit 1 }

# --- 4. Köprü --------------------------------------------------------------------------
Baslik "Lilium Masaüstü yerleştiriliyor"
New-Item -ItemType Directory -Force $Hedef | Out-Null
Copy-Item (Join-Path $Kaynak "lilium_kopru.py") $Hedef -Force

$ayarYolu = Join-Path $Hedef "ayarlar.json"
$anahtar = $null
if (Test-Path $ayarYolu) { try { $anahtar = (Get-Content $ayarYolu -Raw -Encoding UTF8 | ConvertFrom-Json).anahtar } catch {} }
if (-not $anahtar) {
    $b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    $anahtar = [Convert]::ToBase64String($b).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}
$ayar = [ordered]@{ site_adresi = $SiteAdresleri; model = $model; port = 8790; anahtar = $anahtar }
$ayar | ConvertTo-Json | Set-Content $ayarYolu -Encoding UTF8

# Çalışan eski köprüyü kapat (yalnızca bizim betiğimizi)
Get-CimInstance Win32_Process -Filter "Name like 'python%'" | Where-Object { $_.CommandLine -like "*lilium_kopru.py*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

$kisayol = Join-Path ([Environment]::GetFolderPath("Startup")) "Lilium Masaüstü.lnk"
$ws = New-Object -ComObject WScript.Shell
$k = $ws.CreateShortcut($kisayol)
$k.TargetPath = $pythonw
$k.Arguments = "`"$Hedef\lilium_kopru.py`""
$k.WorkingDirectory = $Hedef
$k.Description = "Lilium Masaüstü köprüsü"
$k.Save()
Yaz "  Windows açılışına eklendi." "Green"

Start-Process $pythonw -ArgumentList "`"$Hedef\lilium_kopru.py`"", "--esle" -WorkingDirectory $Hedef
Yaz ""
Yaz "Kurulum bitti! Lilium sitesi açılıp kendiliğinden eşleşecek." "Magenta"
Yaz "Kaldırmak için: '$kisayol' kısayolunu ve '$Hedef' klasörünü sil." "DarkGray"
Start-Sleep 4
