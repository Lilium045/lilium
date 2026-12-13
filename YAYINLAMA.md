# Lilium Web: yayınlama notları

## Nasıl çalışıyor?
1. Kişi siteyi açar. Lilium ekran kartına (WebGPU), belleğe ve işlemciye bakar, ona uygun modeli önerir.
2. "Yükle ve başla" deyince model bir kez iner (1–5 GB), tarayıcının önbelleğinde kalır. Sonraki açılışlarda diskten, internetsiz yüklenir.
3. Model ayrı bir arka plan işçisinde (`worker.js`) çalışır; sayfa donmaz.
4. Hatırlatıcı, hava, saat/tarih, hesap, günün özeti gibi işler **kuralla** yapılır, yapay zekâ hiç çalışmaz: anında ve tutumlu.
5. Araştırma: Türkçe Vikipedi'den 4 kaynak toplanır, model sadece bunlara dayanarak [1] [2] numaralı özet yazar.
6. **Lilium Masaüstü** (isteğe bağlı, Windows): `indir/lilium-masaustu.zip` içindeki `kur.bat`
   - bilgisayarın ekran kartı belleğine göre `gemma3:12b / 4b / 1b` seçer, gerekirse Python ve Ollama'yı kurar,
   - köprüyü Windows açılışına ekler ve siteyi `#kopru=ANAHTAR` ile açıp otomatik eşler.
   - Bundan sonra site sohbet için bilgisayardaki daha güçlü Ollama modelini kullanır ve "bu hata ne demek?" gibi ekran sorularını cevaplar.

## Yayınlamadan önce (tek değişiklik)
`masaustu/kur.ps1` dosyasının başındaki adresi sitenin gerçek adresiyle değiştir, sonra zip'i yeniden oluştur:

```powershell
$SiteAdresleri = @("https://senin-adresin.github.io/lilium")
```

```powershell
Compress-Archive -Path masaustu\* -DestinationPath indir\lilium-masaustu.zip -Force
```

## Nereye yüklenir?
Klasör tamamen statik; sunucu kodu yok. Şunlardan herhangi biri olur (hepsi ücretsiz ve HTTPS verir, WebGPU için HTTPS şart):
- **GitHub Pages**: depoya yükle → Settings → Pages.
- **Netlify / Cloudflare Pages**: klasörü sürükle bırak.

## Bilinen sınırlar
- Tarayıcı içi model için Chrome/Edge 113+ gerekir (WebGPU). Firefox/Safari'de sohbet çalışmaz; kural komutları ve Masaüstü çalışır.
- Hatırlatıcılar sadece sekme açıkken çalar.
- Sesle söyleme, tarayıcının ses tanıma servisini kullanır (Chrome'da Google sunucusuna gider).
- Oyun çevirisi, pano/dosya düzenleme ve oyun modu henüz Masaüstü köprüsüne taşınmadı; bunlar için orijinal Lilium dosyaları (`beyin.py`, `komutlar.py` vb.) gerekir.
