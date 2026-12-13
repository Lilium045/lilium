"""Lilium Masaüstü Köprüsü: Lilium web sitesine, tarayıcının tek başına yapamadığı işleri açar.

  /durum   -> köprü ve Ollama durumu
  /sohbet  -> bilgisayardaki Ollama modeliyle akışlı sohbet (tarayıcıya model indirmeden, daha güçlü)
  /ekran   -> arkadaki pencerenin görüntüsünü alıp Ollama'daki görsel modele sorar ("bu hata ne demek?")
              mod "ceviri": penceredeki (oyundaki) yazıları bağlama göre çevirir
  /medya   -> medya tuşları: sonraki / önceki şarkı, oynat-duraklat, ses
  /calan   -> Spotify'da çalan şarkı (pencere başlığından)
  /muzik   -> Spotify'da arama açar ("Tarkan'ın Şımarık şarkısını aç")
  /videolar-> araştırma paneli için ilgili YouTube videoları

Güvenlik:
  * Sadece bu bilgisayardan (127.0.0.1) bağlanılabilir.
  * Her istek, ilk çalıştırmada üretilen gizli eşleme anahtarını taşımak zorundadır.
  * Tarayıcıdan sadece ayarlar.json'daki site adreslerinden gelen isteklere izin verilir.
  * Ekran görüntüsü sadece bu bilgisayardaki Ollama'ya gider; hiçbir yere gönderilmez ve kaydedilmez.

Sadece Python'un kendi kütüphanelerini kullanır (ek paket gerekmez). Windows içindir.
Çalıştırma: python lilium_kopru.py          (ilk seferde --esle ile siteyi açıp otomatik eşler)
"""
import ctypes
import json
import secrets
import struct
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
import zlib
from base64 import b64encode
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SURUM = "1.1"
KLASOR = Path(__file__).resolve().parent
AYAR_DOSYASI = KLASOR / "ayarlar.json"
OLLAMA = "http://127.0.0.1:11434"
EN_GENIS = 1600

EKRAN_YONERGESI = """Kullanıcının bilgisayar ekranındaki bir pencerenin görüntüsü ekte. Kullanıcının sorusunu bu görüntüye bakarak
Türkçe cevapla. Kısa ve net ol; gerekirse birkaç madde kullanabilirsin.
- Bir hata mesajı soruluyorsa: ne anlama geldiğini ve nasıl çözüleceğini söyle.
- Bir ders sorusu ya da ödev soruluyorsa: çözümü adım adım açıkla.
- Sadece "ne var" deniyorsa: ekranda ne olduğunu birkaç cümleyle anlat.
Görüntüde olmayan bir şeyi uydurma; okuyamadığın yer varsa söyle."""


def gunluk(*parcalar):
    print(time.strftime("%H:%M:%S"), *parcalar, flush=True)


# --- Ayarlar -------------------------------------------------------------------------------
def ayarlari_oku():
    ayar = {"site_adresi": ["http://localhost:8000"], "model": "", "port": 8790}
    try:
        ayar.update(json.loads(AYAR_DOSYASI.read_text("utf-8-sig")))     # PowerShell BOM'lu yazabilir
    except (OSError, ValueError):
        pass
    if isinstance(ayar["site_adresi"], str):
        ayar["site_adresi"] = [ayar["site_adresi"]]
    if not ayar.get("anahtar"):
        ayar["anahtar"] = secrets.token_urlsafe(24)
        AYAR_DOSYASI.write_text(json.dumps(ayar, ensure_ascii=False, indent=2), "utf-8")
    return ayar


AYAR = ayarlari_oku()
IZINLI_KAYNAKLAR = {urllib.parse.urlsplit(a)._replace(path="", query="", fragment="").geturl().rstrip("/")
                    for a in AYAR["site_adresi"]}


def kaynak_izinli(kaynak):
    if not kaynak:
        return False
    if kaynak in IZINLI_KAYNAKLAR:
        return True
    host = urllib.parse.urlsplit(kaynak).hostname or ""
    return host in ("localhost", "127.0.0.1")         # Geliştirme sırasında yerel sayfa


# --- Ollama ----------------------------------------------------------------------------------
def ollama_istek(yol, govde=None, zaman=5):
    veri = json.dumps(govde).encode() if govde is not None else None
    istek = urllib.request.Request(OLLAMA + yol, data=veri, headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(istek, timeout=zaman)


def kurulu_modeller():
    try:
        with ollama_istek("/api/tags", zaman=2) as y:
            return [m["name"] for m in json.load(y).get("models", [])]
    except Exception:
        return None


def model_sec():
    modeller = kurulu_modeller()
    if modeller is None:
        return None, False
    istenen = AYAR.get("model")
    if istenen and (istenen in modeller or istenen + ":latest" in modeller):
        return istenen, True
    tercih = sorted((m for m in modeller if m.startswith("gemma")), reverse=True) or [m for m in modeller if "embed" not in m]
    return (tercih[0] if tercih else None), True


# --- Donanım (siteye kesin bilgi verir; tarayıcı bunları ölçemez) ----------------------------
def donanim_bilgisi():
    import os
    import winreg
    bilgi = {"cekirdek": os.cpu_count()}

    class Bellek(ctypes.Structure):
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong), ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong), ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
    try:
        b = Bellek()
        b.dwLength = ctypes.sizeof(Bellek)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(b))
        bilgi["ram_gb"] = round(b.ullTotalPhys / 1024 ** 3)
    except Exception:
        pass
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as k:
            bilgi["islemci"] = " ".join(winreg.QueryValueEx(k, "ProcessorNameString")[0].replace("(R)", "").replace("(TM)", "").split())
    except OSError:
        pass
    sinif = r"SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, sinif) as ana:
            for i in range(winreg.QueryInfoKey(ana)[0]):
                alt = winreg.EnumKey(ana, i)
                if not alt.isdigit():
                    continue
                try:
                    with winreg.OpenKey(ana, alt) as k:
                        try:
                            bayt = int(winreg.QueryValueEx(k, "HardwareInformation.qwMemorySize")[0])
                        except OSError:
                            deger = winreg.QueryValueEx(k, "HardwareInformation.MemorySize")[0]
                            bayt = int.from_bytes(deger[:4], "little") if isinstance(deger, bytes) else int(deger)
                        gb = round(bayt / 1024 ** 3)
                        if gb > bilgi.get("vram_gb", 0):
                            bilgi["vram_gb"] = gb
                            bilgi["gpu"] = winreg.QueryValueEx(k, "DriverDesc")[0]
                except OSError:
                    continue
    except OSError:
        pass
    return bilgi


DONANIM = None


# --- Ekran görüntüsü (ekran_sorusu.py'den uyarlandı, numpy gerektirmez) ----------------------
user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32


def _baslik(hwnd):
    uzunluk = user32.GetWindowTextLengthW(hwnd)
    tampon = ctypes.create_unicode_buffer(uzunluk + 1)
    user32.GetWindowTextW(hwnd, tampon, uzunluk + 1)
    return tampon.value


def _uygun_mu(hwnd):
    if not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd):
        return False
    baslik = _baslik(hwnd)
    if not baslik or baslik.startswith("Lilium") or baslik in ("Program Manager", "Windows Giriş Deneyimi"):
        return False
    if user32.GetWindowLongW(hwnd, -20) & 0x80:            # Araç penceresi
        return False
    alan = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(alan))
    return alan.right - alan.left > 300 and alan.bottom - alan.top > 200


def hedef_pencere():
    """Öndeki pencere; Lilium sekmesi öndeyse z-sırasında hemen arkasındaki uygun pencere."""
    hwnd = user32.GetForegroundWindow()
    for _ in range(200):
        if not hwnd:
            return None
        if _uygun_mu(hwnd):
            return hwnd
        hwnd = user32.GetWindow(hwnd, 2)                   # GW_HWNDNEXT
    return None


def pencere_goruntusu(hwnd):
    try:
        user32.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass
    alan = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(alan))
    gen, yuk = alan.right - alan.left, alan.bottom - alan.top
    ekran_dc = user32.GetDC(None)
    bellek_dc = gdi32.CreateCompatibleDC(ekran_dc)
    bit = gdi32.CreateCompatibleBitmap(ekran_dc, gen, yuk)
    eski = gdi32.SelectObject(bellek_dc, bit)
    try:
        user32.PrintWindow(hwnd, bellek_dc, 2)              # PW_RENDERFULLCONTENT
        bilgi = (ctypes.c_byte * 40)()
        struct.pack_into("<IiiHHIIiiII", bilgi, 0, 40, gen, -yuk, 1, 32, 0, 0, 0, 0, 0, 0)
        tampon = ctypes.create_string_buffer(gen * yuk * 4)
        gdi32.GetDIBits(bellek_dc, bit, 0, yuk, tampon, bilgi, 0)
        ham = tampon.raw
    finally:
        gdi32.SelectObject(bellek_dc, eski)
        gdi32.DeleteObject(bit)
        gdi32.DeleteDC(bellek_dc)
        user32.ReleaseDC(None, ekran_dc)
    return ham, gen, yuk


def png_yap(bgra, gen, yuk):
    """BGRA -> (gerekirse küçültülmüş) RGB PNG. Kanal ayırma C hızında dilimlemeyle yapılır."""
    adim = max(1, -(-gen // EN_GENIS))
    satir_bayt = gen * 4
    yeni_gen = len(range(0, gen, adim))
    satirlar = []
    for y in range(0, yuk, adim):
        satir = bgra[y * satir_bayt:(y + 1) * satir_bayt]
        rgb = bytearray(yeni_gen * 3)
        rgb[0::3] = satir[2::4 * adim]
        rgb[1::3] = satir[1::4 * adim]
        rgb[2::3] = satir[0::4 * adim]
        satirlar.append(b"\x00" + bytes(rgb))
    yeni_yuk = len(satirlar)

    def parca(tur, veri):
        return struct.pack(">I", len(veri)) + tur + veri + struct.pack(">I", zlib.crc32(tur + veri) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + parca(b"IHDR", struct.pack(">IIBBBBB", yeni_gen, yeni_yuk, 8, 2, 0, 0, 0))
            + parca(b"IDAT", zlib.compress(b"".join(satirlar), 6)) + parca(b"IEND", b""))


CEVIRI_YONERGESI = """Ekteki görüntü kullanıcının ekranındaki bir pencere (çoğunlukla bir oyun). Görüntüdeki okunabilir yazıları {hedef} diline çevir.
- Kelimenin sözlükteki ilk anlamını değil, cümleye ve oyunun/uygulamanın bağlamına uyan anlamını seç.
- Karakter, yer, eşya ve yetenek adlarını çevirme. Deyimleri birebir değil, karşılığıyla çevir.
- Konuşmacı adı varsa "Ad: çeviri" biçiminde yaz. Diyalogları önce, menü ve arayüz yazılarını sonra, kısa maddelerle yaz.
- Kısa ve doğal yaz. Okuyamadığın yeri uydurma. Sadece çeviriyi yaz, açıklama ekleme."""


def ekran_sor(soru, mod="soru", hedef="Türkçe"):
    model, ollama_var = model_sec()
    if not ollama_var:
        raise RuntimeError("Ollama çalışmıyor. Başlat menüsünden Ollama'yı aç.")
    if not model:
        raise RuntimeError("Ollama'da model yok. Kurulumu tekrar çalıştır.")
    hwnd = hedef_pencere()
    if not hwnd:
        raise RuntimeError("Bakacağım bir pencere bulamadım.")
    baslik = _baslik(hwnd)
    png = png_yap(*pencere_goruntusu(hwnd))
    bas = time.time()
    yonerge = CEVIRI_YONERGESI.format(hedef=hedef) if mod == "ceviri" else EKRAN_YONERGESI
    with ollama_istek("/api/chat", {
        "model": model, "stream": False, "keep_alive": "30m", "think": False,
        "options": {"num_ctx": 8192, "num_predict": 900, "temperature": 0.2 if mod == "ceviri" else 0.3},
        "messages": [{"role": "system", "content": yonerge},
                     {"role": "user", "content": soru, "images": [b64encode(png).decode()]}]}, zaman=180) as y:
        cevap = json.load(y)
    gunluk(f"Ekran sorusu {time.time() - bas:.1f} sn'de cevaplandı ({baslik[:40]}).")
    metin = (cevap.get("message", {}).get("content") or "").strip().replace("**", "")
    return {"pencere": baslik, "cevap": metin or "Ekranda bir şey çıkaramadım."}


# --- Müzik (muzik.py'den: medya tuşları + Spotify penceresi) ------------------------------------
MEDYA_TUSLARI = {"sonraki": 0xB0, "onceki": 0xB1, "oynat": 0xB3, "sessiz": 0xAD, "ses_kis": 0xAE, "ses_ac": 0xAF}


def medya_tusu(islem):
    tus = MEDYA_TUSLARI[islem]
    for _ in range(5 if islem in ("ses_ac", "ses_kis") else 1):    # Ses: her basış %2, beş basış ~%10
        user32.keybd_event(tus, 0, 1, 0)                            # KEYEVENTF_EXTENDEDKEY
        user32.keybd_event(tus, 0, 1 | 2, 0)                        # + KEYEVENTF_KEYUP


def _surec_adi(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    tutamac = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid.value)   # PROCESS_QUERY_LIMITED_INFORMATION
    if not tutamac:
        return ""
    try:
        tampon = ctypes.create_unicode_buffer(520)
        boy = wintypes.DWORD(520)
        if ctypes.windll.kernel32.QueryFullProcessImageNameW(tutamac, 0, tampon, ctypes.byref(boy)):
            return Path(tampon.value).name.lower()
        return ""
    finally:
        ctypes.windll.kernel32.CloseHandle(tutamac)


def spotify_durumu():
    """Spotify'ın ana penceresinin başlığı çalarken 'Sanatçı - Şarkı', dururken 'Spotify ...' olur."""
    basliklar = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def gez(hwnd, _):
        if user32.GetWindowTextLengthW(hwnd) and _surec_adi(hwnd) == "spotify.exe":
            basliklar.append(_baslik(hwnd))
        return True
    user32.EnumWindows(gez, 0)
    basliklar = [b for b in basliklar if b and b not in ("Default IME", "MSCTFIME UI")]
    if not basliklar:
        return {"spotify": False, "calan": None}
    for b in basliklar:
        if " - " in b and not b.startswith("Spotify"):
            sanatci, sarki = b.split(" - ", 1)
            return {"spotify": True, "calan": {"sanatci": sanatci.strip(), "sarki": sarki.strip()}}
    return {"spotify": True, "calan": None}


def muzik_ac(sorgu):
    """Spotify uygulamasında aramayı açar; uygulama yoksa web sürümünü."""
    import os
    try:
        os.startfile("spotify:search:" + urllib.parse.quote(sorgu))
    except OSError:
        webbrowser.open("https://open.spotify.com/search/" + urllib.parse.quote(sorgu))
        return {"spotify": False, "calan": None, "web": True}
    return {"spotify": True, "calan": None}


# --- İlgili videolar (araştırma paneli için) -------------------------------------------------
TARAYICI = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
            "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.6"}


def videolar(sorgu, adet=4):
    import re
    adres = "https://www.youtube.com/results?hl=tr&gl=TR&search_query=" + urllib.parse.quote(sorgu)
    with urllib.request.urlopen(urllib.request.Request(adres, headers=TARAYICI), timeout=8) as y:
        sayfa = y.read().decode("utf-8", "replace")
    veri = re.search(r"var ytInitialData = (\{.*?\});</script>", sayfa, re.S)
    if not veri:
        return []
    bulunan = []

    def gez(o):
        if len(bulunan) >= adet:
            return
        if isinstance(o, dict):
            v = o.get("videoRenderer")
            if v and v.get("videoId"):
                bulunan.append({"id": v["videoId"],
                                "baslik": "".join(r.get("text", "") for r in v.get("title", {}).get("runs", [])),
                                "kanal": (v.get("ownerText", {}).get("runs") or [{}])[0].get("text", ""),
                                "sure": v.get("lengthText", {}).get("simpleText", "")})
                return
            for deger in o.values():
                gez(deger)
        elif isinstance(o, list):
            for deger in o:
                gez(deger)
    gez(json.loads(veri.group(1)))
    return bulunan


# --- Yerel sunucu ----------------------------------------------------------------------------
class Isleyici(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _ortak_basliklar(self):
        kaynak = self.headers.get("Origin", "")
        if kaynak_izinli(kaynak):
            self.send_header("Access-Control-Allow-Origin", kaynak)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Lilium-Anahtar")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def _json(self, kod, veri):
        govde = json.dumps(veri, ensure_ascii=False).encode()
        self.send_response(kod)
        self._ortak_basliklar()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(govde)))
        self.end_headers()
        self.wfile.write(govde)

    def _yetkili(self):
        kaynak = self.headers.get("Origin")
        if kaynak and not kaynak_izinli(kaynak):
            self._json(403, {"hata": "Bu siteye izin verilmiyor."})
            return False
        if not secrets.compare_digest(self.headers.get("X-Lilium-Anahtar", ""), AYAR["anahtar"]):
            self._json(401, {"hata": "Eşleme anahtarı yanlış."})
            return False
        return True

    def _govde(self):
        uzunluk = min(int(self.headers.get("Content-Length") or 0), 2_000_000)
        return json.loads(self.rfile.read(uzunluk) or b"{}")

    def do_OPTIONS(self):
        self.send_response(204)
        self._ortak_basliklar()
        self.end_headers()

    def do_GET(self):
        if not self._yetkili():
            return
        if self.path.split("?")[0] == "/durum":
            model, ollama_var = model_sec()
            ozellikler = (["sohbet", "ekran"] if model else []) + ["medya", "video"]
            global DONANIM
            if DONANIM is None:
                DONANIM = donanim_bilgisi()
            self._json(200, {"surum": SURUM, "ollama": ollama_var, "model": model, "ozellikler": ozellikler,
                             "donanim": DONANIM})
        else:
            self._json(404, {"hata": "Yok"})

    def do_POST(self):
        if not self._yetkili():
            return
        yol = self.path.split("?")[0]
        try:
            istek = self._govde()
        except ValueError:
            return self._json(400, {"hata": "Bozuk istek"})
        if yol == "/ekran":
            try:
                self._json(200, ekran_sor(str(istek.get("soru", "Ekranda ne var?"))[:1000],
                                          "ceviri" if istek.get("mod") == "ceviri" else "soru",
                                          str(istek.get("hedef") or "Türkçe")[:20]))
            except Exception as hata:
                gunluk("Ekran sorusu olmadı:", repr(hata)[:200])
                self._json(500, {"hata": str(hata) if isinstance(hata, RuntimeError) else "Model cevap veremedi."})
        elif yol == "/medya":
            islem = istek.get("islem")
            if islem not in MEDYA_TUSLARI:
                return self._json(400, {"hata": "Bilinmeyen işlem"})
            medya_tusu(islem)
            if islem in ("sonraki", "onceki"):
                time.sleep(0.9)                            # Spotify başlığı yeni şarkıya geçsin
            self._json(200, spotify_durumu())
        elif yol == "/calan":
            self._json(200, spotify_durumu())
        elif yol == "/muzik":
            sorgu = str(istek.get("sorgu", "")).strip()[:200]
            if not sorgu:
                return self._json(400, {"hata": "Ne çalayım?"})
            self._json(200, muzik_ac(sorgu))
        elif yol == "/videolar":
            try:
                self._json(200, {"videolar": videolar(str(istek.get("sorgu", ""))[:200])})
            except Exception as hata:
                gunluk("Videolar alınamadı:", repr(hata)[:200])
                self._json(200, {"videolar": []})
        elif yol == "/sohbet":
            self._sohbet(istek)
        else:
            self._json(404, {"hata": "Yok"})

    def _sohbet(self, istek):
        model, ollama_var = model_sec()
        if not model:
            return self._json(503, {"hata": "Ollama çalışmıyor ya da model yok."})
        mesajlar = [{"role": str(m.get("role")), "content": str(m.get("content", ""))[:12000]}
                    for m in istek.get("messages", [])[-24:] if m.get("role") in ("system", "user", "assistant")]
        try:
            yanit = ollama_istek("/api/chat", {
                "model": model, "stream": True, "keep_alive": "30m", "think": False, "messages": mesajlar,
                "options": {"num_ctx": 8192, "num_predict": int(istek.get("max_tokens", 600)),
                            "temperature": float(istek.get("temperature", 0.6))}}, zaman=180)
        except Exception as hata:
            return self._json(502, {"hata": "Ollama'ya ulaşamadım: " + type(hata).__name__})
        self.send_response(200)
        self._ortak_basliklar()
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.end_headers()                                 # HTTP/1.0: bağlantı kapanınca akış biter
        try:
            with yanit:
                for satir in yanit:
                    self.wfile.write(satir)
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass                                           # Kullanıcı "durdur"a bastı


def main():
    port = int(AYAR.get("port", 8790))
    try:
        sunucu = ThreadingHTTPServer(("127.0.0.1", port), Isleyici)
    except OSError:
        gunluk(f"{port} portu dolu; Lilium Masaüstü zaten çalışıyor olabilir.")
        return
    sunucu.daemon_threads = True
    model, ollama_var = model_sec()
    gunluk(f"Lilium Masaüstü {SURUM} çalışıyor: http://127.0.0.1:{port}")
    gunluk("Ollama:", ("model " + model) if model else ("çalışıyor ama model yok" if ollama_var else "kapalı"))
    gunluk("İzin verilen siteler:", ", ".join(sorted(IZINLI_KAYNAKLAR)))
    if "--esle" in sys.argv:
        adres = AYAR["site_adresi"][0].rstrip("/") + "/#kopru=" + urllib.parse.quote(AYAR["anahtar"])
        threading.Timer(1.0, webbrowser.open, args=(adres,)).start()
        gunluk("Eşleme için Lilium sitesi açılıyor.")
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
