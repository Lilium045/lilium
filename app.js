// Lilium web: bilgisayara göre model seçer, tarayıcıda (WebGPU) ya da Lilium Masaüstü üzerinden (Ollama) çalışır.
// Kuralla çözülebilen komutlar (hatırlatıcı, hava, saat, hesap...) yapay zekâya hiç gitmez: hızlı ve tutumlu.

import { sudokuOlustur } from "./sudoku.js?v=1";

const WEBLLM = "https://esm.run/@mlc-ai/web-llm";
const KOPRU_PORT = 8790;
const GECMIS_SINIRI = 10;              // Modele gönderilen son mesaj sayısı (bağlam kısa = hızlı)

// Türkçe için tercih sırası. İndirme boyutları yaklaşık (MB).
const ADAYLAR = [
  { id: "gemma-2-9b-it-q4f16_1-MLC",          ad: "Gemma 2 · 9B",   seviye: 3, indirme: 5000, aciklama: "En akıllısı; güçlü ekran kartı ister" },
  { id: "Qwen2.5-7B-Instruct-q4f16_1-MLC",    ad: "Qwen 2.5 · 7B",  seviye: 3, indirme: 4300, aciklama: "Güçlü ekran kartları için" },
  { id: "gemma-2-2b-it-q4f16_1-MLC",          ad: "Gemma 2 · 2B",   seviye: 2, indirme: 1500, aciklama: "Çoğu bilgisayar için dengeli" },
  { id: "Qwen2.5-3B-Instruct-q4f16_1-MLC",    ad: "Qwen 2.5 · 3B",  seviye: 2, indirme: 1800, aciklama: "Dengeli, kod ve matematikte iyi" },
  { id: "gemma-2-2b-it-q4f32_1-MLC",          ad: "Gemma 2 · 2B (uyumlu)", seviye: 2, indirme: 1600, aciklama: "Eski ekran kartları için" },
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",  ad: "Qwen 2.5 · 1.5B", seviye: 1, indirme: 900,  aciklama: "Hafif bilgisayarlar için" },
  { id: "Qwen2.5-1.5B-Instruct-q4f32_1-MLC",  ad: "Qwen 2.5 · 1.5B (uyumlu)", seviye: 1, indirme: 1000, aciklama: "Hafif ve eski ekran kartları için" },
  // 0.5B denendi: Türkçede anlamsız cevaplar veriyor, bu yüzden en küçük seçenek 1.5B.
];

const SISTEM = () => `Sen Lilium'sun: kullanıcının bilgisayarında çalışan, Türkçe konuşan, sıcak ve yardımsever bir kişisel asistansın.
Bugün ${new Date().toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.
- Kullanıcı hangi dilde yazarsa o dilde, varsayılan olarak Türkçe cevap ver.
- Kısa ve net ol: genelde 1-4 cümle. Kullanıcı ayrıntı isterse uzat; gerekirse madde kullan.
- Emin olmadığın bilgiyi uydurma; bilmiyorsan söyle.
- Hatırlatıcı kurduğunu, internete baktığını, ekranı gördüğünü ya da bilgisayarda bir şey yaptığını ASLA söyleme; bunları Lilium'un kendi araçları yapar.
  Böyle bir istek gelirse uygun komutu öner, örneğin: "20 dakika sonra çayı hatırlat", "İstanbul'da hava nasıl", "fotosentez araştır",
  "good morning'i Türkçeye çevir", "şarkıyı geç".${ayarlar?.isim ? `\n- Kullanıcının adı ${ayarlar.isim}.` : ""}`;

// --- Küçük yardımcılar ------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const kacis = (m) => String(m ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kucuk = (s) => s.toLocaleLowerCase("tr").replace(/[’`´]/g, "'").replace(/\s+/g, " ").trim();
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const depo = {
  al: (k, v = null) => { try { const x = localStorage.getItem("lilium." + k); return x === null ? v : JSON.parse(x); } catch { return v; } },
  koy: (k, v) => localStorage.setItem("lilium." + k, JSON.stringify(v)),
};
const sureYaz = (sn) => {
  sn = Math.round(sn);
  const s = Math.floor(sn / 3600), d = Math.floor((sn % 3600) / 60), k = sn % 60;
  return [s && `${s} saat`, d && `${d} dakika`, k && !s && `${k} saniye`].filter(Boolean).join(" ") || "0 saniye";
};
const mb = (x) => (x >= 1000 ? (x / 1000).toFixed(1).replace(".", ",") + " GB" : Math.round(x) + " MB");

// Çok basit, güvenli markdown: önce kaçış, sonra kalın/kod/liste.
function md(metin) {
  const bloklar = kacis(metin).split(/```/);
  return bloklar.map((b, i) => {
    if (i % 2) return `<pre><code>${b.replace(/^\w*\n/, "")}</code></pre>`;
    return b.split(/\n{2,}/).map((p) => {
      p = p.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>")
           .replace(/\[(\d+)\]/g, '<a class="atif" data-no="$1">$1</a>');
      const satirlar = p.split("\n");
      if (satirlar.every((s) => /^\s*([-*•]|\d+[.)])\s+/.test(s) || !s.trim())) {
        const sirali = /^\s*\d/.test(satirlar[0]);
        return `<${sirali ? "ol" : "ul"}>${satirlar.filter((s) => s.trim()).map((s) => `<li>${s.replace(/^\s*([-*•]|\d+[.)])\s+/, "")}</li>`).join("")}</${sirali ? "ol" : "ul"}>`;
      }
      return `<p>${p.replace(/\n/g, "<br>")}</p>`;
    }).join("");
  }).join("");
}

// --- Arayüz -----------------------------------------------------------------------------
const akis = $("akis"), girdi = $("girdi");
let ayarlar = { sesli: false, tema: null, sehir: "", model: null, beyin: "otomatik", ...depo.al("ayarlar", {}) };
const ayarKaydet = () => depo.koy("ayarlar", ayarlar);

function durum(yazi, d = "hazir") {
  const el = $("durum");
  el.dataset.d = d; el.querySelector("span").textContent = yazi; el.title = yazi;
}

function temaUygula() {
  const acik = ayarlar.tema ? ayarlar.tema === "acik" : matchMedia("(prefers-color-scheme: light)").matches;
  document.documentElement.dataset.tema = acik ? "acik" : "koyu";
  document.querySelector('meta[name="theme-color"]').content = acik ? "#fbe8ef" : "#1a0f20";
  $("acikTema").checked = acik;
}

function asagiKaydir() { const m = $("kaydir"); m.scrollTop = m.scrollHeight; }

function benimMesajim(metin) {
  $("karsilama")?.classList.add("gizli");
  const el = document.createElement("div");
  el.className = "mesaj ben";
  el.innerHTML = `<div class="balon">${kacis(metin)}</div>`;
  akis.append(el); asagiKaydir();
}

function liliumMesaji(html = '<span class="dusunuyor"><b></b><b></b><b></b></span>') {
  $("karsilama")?.classList.add("gizli");
  const el = document.createElement("div");
  el.className = "mesaj lilium";
  el.innerHTML = `<svg class="avatar"><use href="#lilium"/></svg><div class="icerik">${html}</div>`;
  akis.append(el); asagiKaydir();
  const icerik = el.querySelector(".icerik");
  return {
    el, icerik,
    yaz(h) { icerik.innerHTML = h; asagiKaydir(); },
    metin(m) { icerik.innerHTML = md(m); asagiKaydir(); },
  };
}

function sesliOku(metin) {
  if (!ayarlar.sesli || !("speechSynthesis" in window) || !metin) return;
  speechSynthesis.cancel();
  const s = new SpeechSynthesisUtterance(metin.replace(/<[^>]+>/g, " ").replace(/[*`#]|\[\d+\]/g, "").slice(0, 600));
  s.lang = "tr-TR";
  const ses = speechSynthesis.getVoices().find((v) => v.lang?.startsWith("tr"));
  if (ses) s.voice = ses;
  speechSynthesis.speak(s);
}

// Sohbet geçmişi (modele giden). Kural cevapları da eklenir ki "peki yarın?" gibi devam soruları anlaşılsın.
let gecmis = [];
const gecmiseEkle = (role, content) => { gecmis.push({ role, content }); gecmis = gecmis.slice(-GECMIS_SINIRI); };

// --- Donanımı ölçme ve model seçme ------------------------------------------------------
let donanim = null;

// Bilinen ekran kartlarının belleği (GB). Tarayıcı belleği doğrudan söylemediği için adından tahmin edilir.
// Sıra önemli: daha özel adlar (ör. "4070 ti super") genelden ("4070") önce gelir.
const EKRAN_BELLEGI = [
  // NVIDIA dizüstü (aynı adlı masaüstü kartından az bellekli)
  [/rtx 50(90).*laptop/, 24], [/rtx 50(80).*laptop/, 16], [/rtx 50(70 ti).*laptop/, 12], [/rtx 50(70|60).*laptop/, 8], [/rtx 5050.*laptop/, 8],
  [/rtx 4090.*laptop/, 16], [/rtx 4080.*laptop/, 12], [/rtx 40(70|60).*laptop/, 8], [/rtx 4050.*laptop/, 6],
  [/rtx 3080 ti.*laptop/, 16], [/rtx 3080.*laptop/, 8], [/rtx 3070.*laptop/, 8], [/rtx 3060.*laptop/, 6], [/rtx 3050.*laptop/, 4],
  [/rtx 20[678]0.*(laptop|max-q|mobile)/, 6],
  // NVIDIA masaüstü
  [/rtx 5090/, 32], [/rtx 5080/, 16], [/rtx 5070 ti/, 16], [/rtx 5070/, 12], [/rtx 5060 ti/, 16], [/rtx 5060/, 8], [/rtx 5050/, 8],
  [/rtx 4090/, 24], [/rtx 4080/, 16], [/rtx 4070 ti super/, 16], [/rtx 4070/, 12], [/rtx 4060 ti/, 8], [/rtx 4060/, 8],
  [/rtx 3090/, 24], [/rtx 3080 ti/, 12], [/rtx 3080/, 10], [/rtx 3070/, 8], [/rtx 3060 ti/, 8], [/rtx 3060/, 12], [/rtx 3050/, 8],
  [/rtx 2080 ti/, 11], [/rtx 20[78]0/, 8], [/rtx 2060/, 6], [/gtx 16[56]0 (ti|super)/, 6], [/gtx 1660/, 6], [/gtx 1650/, 4],
  [/gtx 1080 ti/, 11], [/gtx 10[78]0/, 8], [/gtx 1060/, 6], [/gtx 1050/, 4], [/mx ?\d{3}/, 2], [/titan rtx/, 24],
  [/rtx a6000|rtx 6000/, 48], [/rtx a5000|rtx 5000/, 24], [/rtx a4000|rtx 4000/, 16],
  // AMD
  [/rx 9070/, 16], [/rx 9060 xt/, 16], [/rx 7900 xtx/, 24], [/rx 7900 xt/, 20], [/rx 7900 gre/, 16], [/rx 7800/, 16], [/rx 7700/, 12],
  [/rx 7600 xt/, 16], [/rx 7600/, 8], [/rx 6[89]\d0/, 16], [/rx 67\d0/, 12], [/rx 66\d0/, 8], [/rx 65\d0|rx 64\d0/, 4],
  [/rx 5700|rx 5600/, 8], [/rx 5500/, 4], [/rx 5[78]0/, 8],
  // Intel Arc
  [/arc.*b580/, 12], [/arc.*b570/, 10], [/arc.*a770/, 16], [/arc.*a750|arc.*a580/, 8], [/arc.*a380/, 6], [/arc.*a3\d0m|arc.*a5\d0m/, 4],
];

function webglKarti() {
  // WebGL, ekran kartının tam adını verir (ör. "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x2504) Direct3D11 ...)").
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const ek = gl?.getExtension("WEBGL_debug_renderer_info");
    let ad = gl && gl.getParameter(ek ? ek.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    if (!ad) return "";
    const angle = ad.match(/^ANGLE \((.*)\)$/);
    if (angle) ad = angle[1].split(", ").find((p, i) => i === 1 || p.includes("GeForce") || p.includes("Radeon")) || angle[1];
    return ad.replace(/\(0x[0-9a-f]+\)/gi, "").replace(/\s*(Direct3D|D3D|vs_|OpenGL|Vulkan|Metal).*$/i, "")
             .replace(/\((TM|R)\)/gi, "").replace(/\s+/g, " ").trim();
  } catch { return ""; }
}

function cihazBilgisi() {
  const ua = navigator.userAgent, uad = navigator.userAgentData;
  const mobil = uad?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(ua);
  const sistem = uad?.platform || (/Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" :
    /iPhone|iPad/.test(ua) ? "iOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "");
  const tarayici = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return { mobil, sistem: sistem.replace("macOS", "macOS"), tarayici };
}

async function donanimOlc() {
  const c = cihazBilgisi();
  const d = { webgpu: false, f16: false, gpu: "", uretici: "", tur: "?", vramGB: null, vramKesin: false,
              bellek: navigator.deviceMemory || null, bellekKesin: false, islemci: "", cekirdek: navigator.hardwareConcurrency || null,
              tamponMB: 0, seviye: -1, ...c };
  d.gpu = webglKarti();
  try {
    const adaptor = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (adaptor) {
      d.webgpu = true;
      d.f16 = adaptor.features.has("shader-f16");
      const bilgi = adaptor.info || (adaptor.requestAdapterInfo ? await adaptor.requestAdapterInfo() : {});
      d.uretici = (bilgi.vendor || "").toLowerCase();
      d.gpu ||= bilgi.description || [bilgi.vendor, bilgi.architecture].filter(Boolean).join(" ");
      d.tamponMB = Math.round(adaptor.limits.maxBufferSize / 1048576);
      d.yazilim = adaptor.isFallbackAdapter || bilgi.isFallbackAdapter || /swiftshader|llvmpipe|basic render|microsoft basic/i.test(d.gpu);
    }
  } catch (e) { console.warn("WebGPU ölçülemedi", e); }
  if (!d.uretici) d.uretici = /nvidia|geforce|quadro/i.test(d.gpu) ? "nvidia" : /amd|radeon/i.test(d.gpu) ? "amd" : /intel/i.test(d.gpu) ? "intel" : /apple/i.test(d.gpu) ? "apple" : "";
  donanimiYorumla(d);
  return d;
}

// Masaüstü köprüsü bağlıysa Windows'tan okunan kesin değerler tahminlerin yerine geçer.
function kopruDonanimiEkle(d, k) {
  if (!k) return;
  if (k.gpu) d.gpu = k.gpu;
  if (k.vram_gb) { d.vramGB = k.vram_gb; d.vramKesin = true; }
  if (k.ram_gb) { d.bellek = k.ram_gb; d.bellekKesin = true; }
  if (k.islemci) d.islemci = k.islemci;
  if (k.cekirdek) d.cekirdek = k.cekirdek;
  donanimiYorumla(d);
}

function donanimiYorumla(d) {
  const ad = d.gpu.toLowerCase();
  const tumlesik = /intel/.test(ad) && !/arc/.test(ad) ||
                   /uhd|iris|integrated|vega \d+ graphics|radeon\s*(\d{3}m|graphics)|radeon 7\d0m|radeon 8\d0m/.test(ad);
  d.tur = d.yazilim ? "yazılım" : d.uretici === "apple" || /apple m\d/.test(ad) ? "birleşik" : tumlesik ? "tümleşik" :
          /nvidia|geforce|quadro|rtx|radeon rx|rx \d|arc/.test(ad) || d.uretici === "nvidia" ? "harici" : "bilinmiyor";
  if (!d.vramKesin) {
    const eslesen = EKRAN_BELLEGI.find(([r]) => r.test(ad));
    d.vramGB = eslesen ? eslesen[1] : null;
  }
  // Birleşik/tümleşik bellekte model sistem belleğini paylaşır.
  const ram = d.bellek || 4;
  const vram = d.vramGB ?? (d.tur === "birleşik" ? ram * 0.6 : d.tur === "tümleşik" ? Math.min(ram / 2, 4) : null);
  d.kullanilabilirGB = vram;
  // Seviye: 3 güçlü (7-9B), 2 orta (2-3B), 1 hafif (1.5B), 0 çok zayıf
  if (!d.webgpu || d.yazilim) d.seviye = d.webgpu ? 0 : -1;
  else if (vram !== null) d.seviye = vram >= 8 && d.f16 ? 3 : vram >= 3.5 ? 2 : vram >= 2 ? 1 : 0;
  else d.seviye = d.tur === "harici" ? 2 : ram >= 8 ? 2 : ram >= 4 ? 1 : 0;
  if (d.mobil) d.seviye = Math.min(d.seviye, 1);
  if (d.tur === "tümleşik" && !d.f16) d.seviye = Math.min(d.seviye, 1);
}

function oneriNedeni(d, oneri) {
  if (d.mobil) return "Telefon ve tabletlerde pil ve ısınma için hafif bir model seçtim.";
  const vram = d.vramGB ? `${d.vramGB} GB${d.vramKesin ? "" : " (tahmini)"} ekran belleği` : null;
  if (d.tur === "tümleşik") return `Tümleşik ekran kartı sistem belleğini paylaşıyor; bilgisayarı yormayan bir model seçtim.`;
  if (d.tur === "birleşik") return `Bu cihazda ekran kartı ve bellek ortak; ${oneri.ad} rahat çalışır.`;
  if (d.seviye >= 3) return `${vram || "Güçlü ekran kartı"} var. Hızlı başlamak için dengeli modeli önerdim; istersen ayarlardan daha akıllı Gemma 2 9B'ye geçebilirsin.`;
  if (vram) return `${vram} var; ${oneri.ad} bu kartta akıcı çalışır.`;
  return "Ekran kartının belleğini tam ölçemedim; güvenli tarafta kalan bir model seçtim.";
}

function bellekYazi(d) {
  if (!d.bellek) return "Bilinmiyor";
  if (d.bellekKesin) return `${d.bellek} GB`;
  return d.bellek >= 8 ? "En az 8 GB" : `Yaklaşık ${d.bellek} GB`;
}

function uygunAdaylar() {
  // f16 desteklemeyen kartta f16 modeller çalışmaz.
  return ADAYLAR.filter((a) => donanim?.f16 || !a.id.includes("q4f16"));
}

function oneriModel() {
  const liste = uygunAdaylar();
  // Güçlü kartta bile ilk seferde dev indirme yerine dengeli modelle başla; 9B'yi ayarlardan seçebilir.
  const hedef = Math.min(donanim.seviye, 2);
  return liste.find((a) => a.seviye === hedef) || liste.find((a) => a.seviye <= hedef) || liste[liste.length - 1];
}

const adayBul = (id) => ADAYLAR.find((a) => a.id === id);

// --- Beyin: tarayıcı (WebLLM) ya da masaüstü (Ollama, köprü üzerinden) --------------------
let webllm = null, motor = null, yuklenenModel = null, yukleniyor = null, uretiyor = false, durdurucu = null;

async function webllmAl() {
  if (!webllm) webllm = await import(WEBLLM);
  return webllm;
}

async function onbellekteMi(id) {
  try { return await (await webllmAl()).hasModelInCache(id); } catch { return false; }
}

async function tarayiciBeyniniYukle(id, ilerlemeEl) {
  if (yuklenenModel === id && motor) return;
  if (yukleniyor) return yukleniyor;
  const aday = adayBul(id);
  yukleniyor = (async () => {
    durum(`${aday.ad} yükleniyor…`, "calisiyor");
    const w = await webllmAl();
    if (!w.prebuiltAppConfig.model_list.some((m) => m.model_id === id)) throw new Error("Bu model WebLLM listesinde yok: " + id);
    const ilerle = (p) => {
      const yuzde = Math.round((p.progress || 0) * 100);
      durum(`${aday.ad} · %${yuzde}`, "calisiyor");
      if (ilerlemeEl) {
        ilerlemeEl.querySelector(".ilerleme i").style.width = yuzde + "%";
        ilerlemeEl.querySelector(".ilerleme-yazi").textContent = turkceIlerleme(p.text, yuzde);
      }
    };
    if (motor) { try { await motor.unload(); } catch {} }
    const isci = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    motor = await w.CreateWebWorkerMLCEngine(isci, id, { initProgressCallback: ilerle });
    yuklenenModel = id;
    ayarlar.model = id; ayarKaydet();
    navigator.storage?.persist?.();   // Tarayıcı yer açmak için modeli silmesin
    durum(`${aday.ad} hazır`, "hazir");
  })();
  try { await yukleniyor; } catch (e) { motor = null; yuklenenModel = null; durum("Model yüklenemedi", "hata"); throw e; }
  finally { yukleniyor = null; }
}

function turkceIlerleme(metin = "", yuzde) {
  if (/fetch|download|loading model from/i.test(metin)) return `İndiriliyor… %${yuzde}`;
  if (/cache/i.test(metin)) return `Bilgisayardan yükleniyor… %${yuzde}`;
  if (/shader|compil|gpu/i.test(metin)) return "Ekran kartına hazırlanıyor…";
  if (/finish/i.test(metin)) return "Hazır!";
  return `Hazırlanıyor… %${yuzde}`;
}

const kopru = {
  anahtar: depo.al("kopruAnahtar", ""),
  bilgi: null,
  adres: `http://127.0.0.1:${KOPRU_PORT}`,
  async istek(yol, govde, sinyal) {
    const r = await fetch(this.adres + yol, {
      method: govde ? "POST" : "GET", signal: sinyal,
      headers: { "X-Lilium-Anahtar": this.anahtar, ...(govde ? { "Content-Type": "application/json" } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    });
    if (r.status === 401) throw new Error("Eşleme anahtarı yanlış.");
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).hata || `Masaüstü hatası (${r.status})`);
    return r;
  },
  async kontrol() {
    this.bilgi = null;
    if (!this.anahtar) return null;
    try {
      const r = await this.istek("/durum", null, AbortSignal.timeout(2500));
      this.bilgi = await r.json();
    } catch (e) { this.bilgi = null; }
    kopruDurumYaz();
    return this.bilgi;
  },
};

function kopruDurumYaz() {
  const el = $("kopruDurum");
  if (!kopru.anahtar) el.textContent = "· bağlı değil";
  else if (!kopru.bilgi) el.textContent = "· eşleşti ama şu an kapalı";
  else el.textContent = `· bağlı${kopru.bilgi.model ? " (" + kopru.bilgi.model + ")" : ""}`;
}

const masaustuBeyniVar = () => !!(kopru.bilgi && kopru.bilgi.model);
function hangiBeyin() {
  if (ayarlar.beyin === "masaustu" && masaustuBeyniVar()) return "masaustu";
  if (ayarlar.beyin === "otomatik" && masaustuBeyniVar() && !motor) return "masaustu";
  return motor ? "tarayici" : null;
}

// Akışlı cevap üretir; her parça geldikçe parca(metinSimdiyeKadar) çağrılır.
async function uret(mesajlar, { maxToken = 600, sicaklik = 0.6, parca = () => {} } = {}) {
  const beyin = hangiBeyin();
  if (!beyin) throw new Error("BEYIN_YOK");
  let metin = "";
  uretiyor = true; gonderDugmesi();
  try {
    if (beyin === "tarayici") {
      // Gemma sistem mesajı desteklemez: yönergeyi ilk kullanıcı mesajına ekle.
      let m = mesajlar;
      if (yuklenenModel.startsWith("gemma") && m[0]?.role === "system") {
        const [sis, ...kalan] = m;
        const ilk = kalan.findIndex((x) => x.role === "user");
        m = kalan.map((x, i) => (i === ilk ? { ...x, content: sis.content + "\n\n" + x.content } : x));
        while (m.length && m[0].role !== "user") m.shift();
      }
      durdurucu = () => motor.interruptGenerate();
      const akisCevap = await motor.chat.completions.create({ messages: m, stream: true, max_tokens: maxToken, temperature: sicaklik });
      for await (const c of akisCevap) { metin += c.choices[0]?.delta?.content || ""; parca(metin); }
    } else {
      const kontrol = new AbortController();
      durdurucu = () => kontrol.abort();
      const r = await kopru.istek("/sohbet", { messages: mesajlar, max_tokens: maxToken, temperature: sicaklik }, kontrol.signal);
      const okuyucu = r.body.getReader(), coz = new TextDecoder();
      let tampon = "";
      try {
        while (true) {
          const { value, done } = await okuyucu.read();
          if (done) break;
          tampon += coz.decode(value, { stream: true });
          const satirlar = tampon.split("\n"); tampon = satirlar.pop();
          for (const s of satirlar) {
            if (!s.trim()) continue;
            const j = JSON.parse(s);
            if (j.hata) throw new Error(j.hata);
            metin += j.message?.content || ""; parca(metin);
          }
        }
      } catch (e) { if (e.name !== "AbortError") throw e; }
    }
  } catch (e) {
    if (beyin === "masaustu" && e instanceof TypeError) {      // fetch: köprü kapandı
      kopru.kontrol().then(beyinDurumu);
      throw new Error("Lilium Masaüstü'ne ulaşamadım; kapanmış olabilir. Tekrar açınca kaldığımız yerden devam ederiz.");
    }
    throw e;
  } finally { uretiyor = false; durdurucu = null; gonderDugmesi(); }
  return metin.trim();
}

// --- Kurulum kartı ----------------------------------------------------------------------
function donanimKutulari() {
  const d = donanim;
  const tur = { "harici": "Harici", "tümleşik": "Tümleşik", "birleşik": "Birleşik bellek", "yazılım": "Yazılım (yavaş)", "bilinmiyor": "" }[d.tur] || "";
  const vram = d.vramGB ? `${d.vramGB} GB${d.vramKesin ? "" : " (tahmini)"}` : d.tur === "tümleşik" || d.tur === "birleşik" ? "Sistem belleğiyle ortak" : "Ölçülemedi";
  const hiz = !d.webgpu ? "Yerel yapay zekâ desteklenmiyor" : d.f16 ? "WebGPU · hızlı mod (f16)" : "WebGPU · uyumlu mod";
  return `
    <div><small>Ekran kartı</small>${kacis(d.gpu || "Bilinmiyor")}${tur ? `<span class="alt" style="display:block;font-size:11.5px">${kacis(tur)}</span>` : ""}</div>
    <div><small>Ekran belleği</small>${kacis(vram)}</div>
    <div><small>Sistem belleği</small>${kacis(bellekYazi(d))}</div>
    <div><small>İşlemci</small>${kacis(d.islemci || (d.cekirdek ? d.cekirdek + " iş parçacığı" : "Bilinmiyor"))}${d.islemci && d.cekirdek ? `<span class="alt" style="display:block;font-size:11.5px">${d.cekirdek} iş parçacığı</span>` : ""}</div>
    <div><small>Cihaz</small>${kacis([d.sistem, d.mobil ? "telefon/tablet" : "bilgisayar"].filter(Boolean).join(" · "))}<span class="alt" style="display:block;font-size:11.5px">${kacis(d.tarayici)}</span></div>
    <div><small>Hızlandırma</small>${kacis(hiz)}</div>`;
}

function kurulumKarti() {
  const m = liliumMesaji();
  const tel = donanim.mobil, cihaz = tel ? (/iPad|Tablet/i.test(navigator.userAgent) ? "Tabletini" : "Telefonunu") : "Bilgisayarını";
  if (!donanim.webgpu) {
    const tarayiciOneri = tel ? (/iOS/.test(donanim.sistem) ? "iOS 26 ve sonrasındaki Safari'de" : "Android'de Chrome'un güncel sürümünde") : "Chrome ya da Edge'in güncel sürümüyle açarsan";
    m.yaz(`<div class="kart"><h3>${cihaz} tanıdım</h3>
      <div class="donanim">${donanimKutulari()}</div>
      <p class="alt">Bu tarayıcı yerel yapay zekâyı çalıştıramıyor (WebGPU yok). ${tarayiciOneri} sohbet de çalışır.
      Şimdilik hatırlatıcı, hava durumu, araştırma, çeviri, saat ve hesap komutları çalışıyor.</p>
      ${tel ? "" : `<div class="dugmeler" style="margin-top:12px"><button class="ikincil" data-ac="masaustu">Lilium Masaüstü'nü kur</button></div>`}</div>`);
    m.icerik.querySelector('[data-ac="masaustu"]')?.addEventListener("click", () => ayarlariAc());
    return;
  }
  const oneri = oneriModel();
  const mobilVeri = tel && navigator.connection?.type !== "wifi" ? " İndirme büyük; Wi-Fi'deyken başlatmanı öneririm." : "";
  m.yaz(`<div class="kart"><h3>${cihaz} tanıdım</h3>
    <p class="alt">Senin donanımına uygun bir yapay zekâ beyni seçtim. Bir kez iner, sonra ${tel ? "cihazında" : "bilgisayarında"}, internetsiz ve gizli çalışır; yazdıkların hiçbir yere gönderilmez.${mobilVeri}</p>
    <div class="donanim">${donanimKutulari()}</div>
    <div class="model-oneri"><svg style="width:34px;height:34px;flex:none"><use href="#lilium"/></svg>
      <div><b>${kacis(oneri.ad)}</b><span>${kacis(oneri.aciklama)} · yaklaşık ${mb(oneri.indirme)} indirme</span></div></div>
    <p class="alt" style="margin:-4px 0 14px">${kacis(oneriNedeni(donanim, oneri))}${!donanim.vramKesin && !donanim.mobil && /Windows/.test(donanim.sistem) ? " Kesin ölçüm için Lilium Masaüstü'nü kurabilirsin." : ""}</p>
    <div class="yukleme gizli"><div class="ilerleme"><i></i></div><div class="alt ilerleme-yazi">Başlıyor…</div></div>
    <div class="dugmeler"><button class="birincil" data-ac="yukle">Yükle ve başla</button><button class="ikincil" data-ac="sec">Başka beyin seç</button></div></div>`);
  const kart = m.icerik;
  kart.querySelector('[data-ac="sec"]').onclick = () => ayarlariAc();
  kart.querySelector('[data-ac="yukle"]').onclick = async (e) => {
    e.target.disabled = true;
    kart.querySelector(".yukleme").classList.remove("gizli");
    try {
      await tarayiciBeyniniYukle(oneri.id, kart);
      kart.querySelector(".dugmeler").innerHTML = `<span class="alt">✓ ${kacis(oneri.ad)} hazır. Artık bana her şeyi sorabilirsin.</span>`;
      girdi.focus();
    } catch (hata) {
      e.target.disabled = false;
      kart.querySelector(".ilerleme-yazi").textContent = "Yüklenemedi: " + hataMetni(hata) + " Daha küçük bir beyin seçmeyi dene.";
    }
  };
}

function hataMetni(e) {
  const m = String(e?.message || e);
  if (/out of memory|OOM|allocation|device lost/i.test(m)) return "Ekran kartının belleği yetmedi.";
  if (/quota|storage/i.test(m)) return "Diskte ya da tarayıcıda yeterli yer yok.";
  if (/failed to fetch|network/i.test(m) && !/Lilium/.test(m)) return "İnternet bağlantısı koptu.";
  return m.slice(0, 160);
}

// --- Komutlar (kuralla, yapay zekâsız) ----------------------------------------------------
const SAYI_KELIMELERI = { "bir buçuk": 1.5, "iki buçuk": 2.5, "on beş": 15, "yirmi beş": 25, "kırk beş": 45, bir: 1, iki: 2, "üç": 3, "dört": 4, "beş": 5,
  "altı": 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yirmi: 20, otuz: 30, "kırk": 40, elli: 50, "altmış": 60, "doksan": 90 };

function sayilariCevir(s) {
  s = s.replace(/yarım saat/g, "30 dakika").replace(/çeyrek saat/g, "15 dakika");
  const kelimeler = Object.keys(SAYI_KELIMELERI).sort((a, b) => b.length - a.length).join("|");
  return s.replace(new RegExp(`(^|\\s)(${kelimeler})(?=\\s*(saniye|sn|dakika|dk|saat|gün))`, "g"), (_, b, k) => b + SAYI_KELIMELERI[k]);
}

function sureBul(s) {
  let sn = 0, bulundu = false;
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*(saniye|sn|dakika|dk|saat|gün)/g)) {
    const x = parseFloat(m[1].replace(",", "."));
    sn += x * { saniye: 1, sn: 1, dakika: 60, dk: 60, saat: 3600, "gün": 86400 }[m[2]];
    bulundu = true;
  }
  return bulundu ? sn : null;
}

function isiSadele(t) {
  t = t.replace(/^(bana|beni|lütfen|da|de)\s+/g, "").replace(/\s+(bana|lütfen)$/g, "").trim();
  return t.replace(/(\S+)(m[ae]y[ıi])$/, (_, k, ek) => k + (ek[1] === "a" ? "mak" : "mek")).replace(/^\S/, (c) => c.toLocaleUpperCase("tr"));
}

// Hatırlatıcılar
let hatirlaticilar = depo.al("hatirlaticilar", []);
const hatKaydet = () => { depo.koy("hatirlaticilar", hatirlaticilar); yaklasanlariCiz(); };

// --- Sol sütun: saat, hava, yaklaşanlar ----------------------------------------------------
function saatCiz() {
  const t = new Date(), iki = (x) => String(x).padStart(2, "0");
  $("saatYazi").innerHTML = `${iki(t.getHours())}:${iki(t.getMinutes())}<small>${iki(t.getSeconds())}</small>`;
  const tarih = t.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
  if ($("tarihYazi").textContent !== tarih) $("tarihYazi").textContent = tarih;
  const sa = t.getHours();
  const selam = (sa < 5 ? "İyi geceler" : sa < 11 ? "Günaydın" : sa < 17 ? "İyi günler" : sa < 22 ? "İyi akşamlar" : "İyi geceler") + (ayarlar.isim ? `, ${ayarlar.isim}` : "") + " 🌸";
  if ($("selamYazi").textContent !== selam) $("selamYazi").textContent = selam;
}

function kalanYaz(ms) {
  const dk = Math.round((ms - Date.now()) / 60000);
  if (dk < 1) return "şimdi";
  if (dk < 60) return `${dk} dk`;
  if (dk < 60 * 24) return `${Math.floor(dk / 60)} sa${dk % 60 ? " " + (dk % 60) + " dk" : ""}`;
  return `${Math.round(dk / 1440)} gün`;
}

function yaklasanlariCiz() {
  const el = $("yakinIc");
  if (!el) return;
  const rozet = $("bugunRozet");
  if (rozet) { rozet.textContent = hatirlaticilar.length; rozet.classList.toggle("gizli", !hatirlaticilar.length); }
  // Süren çalışma oturumu en üstte ilerleme çubuğuyla
  const calisma = hatirlaticilar.find((h) => h.tur === "çalışma");
  const ust = calisma ? (() => {
    const oran = Math.max(0, Math.min(100, ((Date.now() - calisma.baslangic) / (calisma.zaman - calisma.baslangic)) * 100));
    return `<div class="calisma"><div class="ust-s"><span>📚 Çalışma · ${kalanYaz(calisma.zaman)} kaldı</span><button data-id="${calisma.id}" title="Bitir" aria-label="Çalışmayı bitir">✕</button></div><div class="bar"><i style="width:${oran}%"></i></div></div>`;
  })() : "";
  const liste = hatirlaticilar.filter((h) => h !== calisma).sort((a, b) => a.zaman - b.zaman).slice(0, 4);
  if (!liste.length && !ust) { el.innerHTML = `<div class="ipucu">Yaklaşan bir şey yok.<br><q>20 dakika sonra çayı hatırlat</q> diyebilirsin.</div>`; return; }
  const ikon = (h) => h.tur === "zamanlayıcı" ? "⏳ Zamanlayıcı" : h.tur === "alarm" ? `🔔 ${h.metin}` : h.metin;
  el.innerHTML = ust + `<ul class="yakin-liste">${liste.map((h) => {
    const t = new Date(h.zaman), bugun = t.toDateString() === new Date().toDateString();
    const saat = t.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    return `<li><b>${bugun ? saat : zamanYaz(h.zaman)}</b><span title="${kacis(h.metin)}">${kacis(ikon(h))}</span><em>${kalanYaz(h.zaman)}</em><button data-id="${h.id}" title="İptal et" aria-label="İptal et">✕</button></li>`;
  }).join("")}</ul>${liste.length + (calisma ? 1 : 0) < hatirlaticilar.length ? `<div class="ipucu" style="margin-top:6px">+${hatirlaticilar.length - liste.length - (calisma ? 1 : 0)} tane daha</div>` : ""}`;
  el.querySelectorAll("button[data-id]").forEach((b) => (b.onclick = () => { hatirlaticilar = hatirlaticilar.filter((h) => h.id !== b.dataset.id); hatKaydet(); }));
}

let havaZamani = 0;
async function havaCiz(zorla = false) {
  if (!ayarlar.sehir) {
    $("havaYer").textContent = "Hava";
    $("havaIc").innerHTML = `<div class="ipucu">Şehrini söylersen burada hava durumu görünür: <q>şehrim İzmir</q></div>`;
    return;
  }
  if (!zorla && Date.now() - havaZamani < 15 * 60_000) return;
  havaZamani = Date.now();
  try {
    const h = await havaGetir(ayarlar.sehir);
    const [emoji, tarif] = HAVA[h.current.weather_code] || ["🌡️", ""];
    const min = h.daily.temperature_2m_min[0], max = h.daily.temperature_2m_max[0], su = h.current.temperature_2m;
    const yer = Math.max(0, Math.min(100, ((su - min) / Math.max(1, max - min)) * 100));
    $("havaYer").textContent = h.yer;
    $("havaIc").innerHTML = `<div class="hava-sat tikla" title="Ayrıntılı hava durumu"><span class="e">${emoji}</span><span class="d">${Math.round(su)}°</span></div>
      <div class="hava-alt">${kacis(buyukBasla(tarif))} · hissedilen ${Math.round(h.current.apparent_temperature)}°</div>
      <div class="aralik"><span>${Math.round(min)}° / ${Math.round(max)}°</span><span class="cubuk"><i style="left:${yer}%"></i></span><span>☂️ %${h.daily.precipitation_probability_max[0] ?? 0}</span></div>`;
    $("havaIc").querySelector(".tikla").onclick = () => isle("hava nasıl");
  } catch { havaZamani = 0; $("havaIc").innerHTML = `<div class="ipucu">Hava durumuna şu an ulaşamadım.</div>`; }
}

async function bildirimIzni() {
  if ("Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch {} }
}

function hatirlaticiEkle(zaman, metin, tur = "hatırlatıcı") {
  hatirlaticilar.push({ id: crypto.randomUUID(), zaman, metin, tur, baslangic: Date.now() });
  hatKaydet(); bildirimIzni();
}

function zamanYaz(ms) {
  const t = new Date(ms), bugun = new Date();
  const yarin = new Date(); yarin.setDate(bugun.getDate() + 1);
  const saat = t.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  if (t.toDateString() === bugun.toDateString()) return `bugün ${saat}`;
  if (t.toDateString() === yarin.toDateString()) return `yarın ${saat}`;
  return t.toLocaleDateString("tr-TR", { day: "numeric", month: "long" }) + " " + saat;
}

let sesBaglami = null;
function zilCal() {
  try {
    sesBaglami ||= new AudioContext();
    const c = sesBaglami, simdi = c.currentTime;
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = [880, 1046, 1318][i]; o.type = "sine";
      g.gain.setValueAtTime(0.0001, simdi + t); g.gain.exponentialRampToValueAtTime(0.25, simdi + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, simdi + t + 0.22);
      o.connect(g).connect(c.destination); o.start(simdi + t); o.stop(simdi + t + 0.25);
    });
  } catch {}
}

function hatirlaticilariDenetle() {
  const simdi = Date.now(), gelenler = hatirlaticilar.filter((h) => h.zaman <= simdi);
  if (!gelenler.length) return;
  hatirlaticilar = hatirlaticilar.filter((h) => h.zaman > simdi); hatKaydet();
  for (const h of gelenler) {
    const gec = simdi - h.zaman > 90_000;
    const yazi = h.tur === "zamanlayıcı" ? "⏰ Zamanlayıcı bitti!" : h.tur === "çalışma" ? `📚 Çalışma bitti${gec ? ` (${zamanYaz(h.zaman)})` : ""}! Şimdi 5 dakika mola ver, su iç. 🌸` : `⏰ ${gec ? "Kaçırdığın hatırlatıcı" : "Hatırlatma"}: **${h.metin}**${gec ? ` (${zamanYaz(h.zaman)})` : ""}`;
    liliumMesaji().metin(yazi);
    zilCal(); sesliOku(yazi);
    if ("Notification" in window && Notification.permission === "granted") {
      try { new Notification("Lilium", { body: yazi.replace(/[*⏰]/g, "").trim(), icon: "simge.png", tag: h.id }); } catch {}
    }
  }
}

function hatirlaticiKomutu(s) {
  const sade = sayilariCevir(s);
  if (/hatırlatıcı(lar)?(ım)?[ıi]?\s+(göster|listele)|hatırlatıcılarım|neler hatırlatacaksın/.test(sade)) {
    if (!hatirlaticilar.length) return "Kurulu hatırlatıcın yok.";
    return "Kurulu hatırlatıcıların:\n" + hatirlaticilar.slice().sort((a, b) => a.zaman - b.zaman)
      .map((h) => `- ${zamanYaz(h.zaman)} · ${h.tur === "zamanlayıcı" ? "Zamanlayıcı" : h.metin}`).join("\n");
  }
  if (/(hatırlatıcı|zamanlayıcı|alarm)\S*\s+(iptal|sil|kaldır|temizle|kapat)/.test(sade)) {
    const n = hatirlaticilar.length; hatirlaticilar = []; hatKaydet();
    return n ? `${n} hatırlatıcıyı iptal ettim.` : "Zaten kurulu hatırlatıcı yoktu.";
  }
  const sure = sureBul(sade);
  // Çalışma oturumu: "45 dakika çalışacağım", "pomodoro başlat", "çalışma modu"
  if (/çalışmayı (bitir|bırak|durdur|iptal)|çalışma(yı)? bitti/.test(sade)) {
    const n = hatirlaticilar.length; hatirlaticilar = hatirlaticilar.filter((h) => h.tur !== "çalışma"); hatKaydet();
    return n !== hatirlaticilar.length ? "Çalışmayı bitirdim. Eline sağlık! 🌸" : "Süren bir çalışma yoktu.";
  }
  if (/pomodoro|çalışma (modu|oturumu|zamanı)|(ders )?çalış(acağım|ıcam|ıcağım|maya başla|ıyorum)|odaklan/.test(sade) && !/hatırlat/.test(sade)) {
    const sn = sure || 25 * 60;
    hatirlaticilar = hatirlaticilar.filter((h) => h.tur !== "çalışma");
    hatirlaticiEkle(Date.now() + sn * 1000, "Çalışma", "çalışma");
    return `📚 ${sureYaz(sn)} çalışma başladı. Süre solda görünüyor; bitince haber veririm. Kolay gelsin!`;
  }
  if (/zamanlayıcı|geri sayım/.test(sade) && sure) {
    hatirlaticiEkle(Date.now() + sure * 1000, "Zamanlayıcı", "zamanlayıcı");
    return `⏱️ ${sureYaz(sure)} sonra haber veririm.\n\n<span class="not">Bu sekme açık kaldığı sürece çalışır.</span>`;
  }
  if (!/hatırlat|uyandır|alarm kur/.test(sade)) return null;

  // Göreli: "20 dakika sonra annemi aramayı hatırlat"
  if (sure && /(sonra|içinde)/.test(sade)) {
    const m = sade.match(/(?:sonra|içinde)\s+(.*?)\s*(?:hatırlat|uyandır)/);
    const metin = /uyandır/.test(sade) ? "Uyanma vakti!" : isiSadele(m?.[1] || "") || "Hatırlatma";
    hatirlaticiEkle(Date.now() + sure * 1000, metin);
    return `Tamam, ${sureYaz(sure)} sonra (${zamanYaz(Date.now() + sure * 1000)}) hatırlatacağım: **${metin}**\n\n<span class="not">Bu sekme açık kaldığı sürece çalışır.</span>`;
  }
  // Mutlak: "yarın sabah saat 7'de beni uyandır", "saat 15:30'da toplantıyı hatırlat"
  const z = sade.match(/saat\s*(\d{1,2})(?:[:.](\d{2}))?\s*'?\s*(?:d[ae]|t[ae])?(?=\s)/) ||
            sade.match(/(?:^|\s)(\d{1,2})(?:[:.](\d{2}))?\s*'?\s*(?:d[ae]|t[ae])?(?=\s)/);
  if (z && (/saat/.test(z[0]) || z[2] || /'?\s*[dt][ae]$/.test(z[0].trim()))) {
    let sa = +z[1], dk = +(z[2] || 0);
    if (sa > 23 || dk > 59) return null;
    if (sa < 12 && /(akşam|öğleden sonra|gece)/.test(sade) && !(sa < 5 && /gece/.test(sade))) sa += 12;
    const t = new Date(); t.setHours(sa, dk, 0, 0);
    if (/yarın/.test(sade)) t.setDate(t.getDate() + 1);
    else if (t.getTime() <= Date.now()) t.setDate(t.getDate() + 1);
    const sonra = sade.slice(sade.indexOf(z[0]) + z[0].length);
    const m = sonra.match(/^\s*(.*?)\s*(?:hatırlat|uyandır)/);
    const metin = /uyandır/.test(sade) ? "Uyanma vakti!" : isiSadele((m?.[1] || "").replace(/^(sabah|akşam|öğlen|gece)\s+/, "")) || "Hatırlatma";
    hatirlaticiEkle(t.getTime(), metin);
    return `Tamam, ${zamanYaz(t.getTime())} için kurdum: **${metin}**\n\n<span class="not">Bu sekme açık kaldığı sürece çalışır.</span>`;
  }
  return "Ne zaman hatırlatayım? Örneğin: “20 dakika sonra çayı hatırlat” ya da “saat 15:30'da toplantıyı hatırlat”.";
}

// Hava durumu (Open-Meteo: ücretsiz, anahtarsız)
const HAVA = { 0: ["☀️", "açık"], 1: ["🌤️", "az bulutlu"], 2: ["⛅", "parçalı bulutlu"], 3: ["☁️", "kapalı"], 45: ["🌫️", "sisli"], 48: ["🌫️", "kırağılı sis"],
  51: ["🌦️", "hafif çisenti"], 53: ["🌦️", "çisenti"], 55: ["🌧️", "yoğun çisenti"], 56: ["🌧️", "dondurucu çisenti"], 57: ["🌧️", "dondurucu çisenti"],
  61: ["🌦️", "hafif yağmurlu"], 63: ["🌧️", "yağmurlu"], 65: ["🌧️", "şiddetli yağmurlu"], 66: ["🌧️", "dondurucu yağmur"], 67: ["🌧️", "dondurucu yağmur"],
  71: ["🌨️", "hafif karlı"], 73: ["🌨️", "karlı"], 75: ["❄️", "yoğun karlı"], 77: ["🌨️", "kar taneli"], 80: ["🌦️", "sağanak"], 81: ["🌧️", "sağanak"],
  82: ["⛈️", "şiddetli sağanak"], 85: ["🌨️", "kar sağanağı"], 86: ["🌨️", "yoğun kar sağanağı"], 95: ["⛈️", "gök gürültülü"], 96: ["⛈️", "dolu ve fırtına"], 99: ["⛈️", "dolu ve fırtına"] };
const YER_DEGIL = new Set(["bugün", "yarın", "burada", "dışarıda", "orada", "şu", "bu", "acaba", "sabah", "akşam", "nasıl", "hafta", "sonu"]);

async function konumBul(sehir) {
  if (sehir) {
    const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(sehir)}`)).json();
    const y = r.results?.[0];
    if (!y) throw new Error(`“${sehir}” diye bir yer bulamadım.`);
    return { lat: y.latitude, lon: y.longitude, ad: y.name };
  }
  const p = await new Promise((ok, red) => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(ok, red, { timeout: 8000, maximumAge: 3600_000 }) : red(new Error("konum yok")));
  return { lat: p.coords.latitude, lon: p.coords.longitude, ad: "Bulunduğun yer" };
}

async function havaGetir(sehir) {
  const k = await konumBul(sehir);
  const r = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${k.lat}&longitude=${k.lon}&timezone=auto&forecast_days=2` +
    "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code")).json();
  return { ...r, yer: k.ad };
}

async function havaKomutu(s, m) {
  if (!/hava|kaç derece|sıcaklık|yağmur yağ|kar yağ|şemsiye/.test(s) || /hava ?yolu|havale|havalimanı|havalı|havuz|klima|nedir|kimdir|araştır|kirliliğ/.test(s)) return null;
  let sehir = s.match(/([\p{L}]+)\s*'?\s*(?:da|de|ta|te)\s+(?:bugün\s+|yarın\s+)?(?:hava|kaç derece|yağmur|kar)/u)?.[1];
  if (sehir && YER_DEGIL.has(sehir)) sehir = null;
  sehir ||= ayarlar.sehir || null;
  const yarin = /yarın/.test(s);
  m.yaz('<span class="dusunuyor"><b></b><b></b><b></b></span>');
  try {
    const h = await havaGetir(sehir);
    let kod, derece, alt;
    if (yarin) {
      kod = h.daily.weather_code[1]; derece = `${Math.round(h.daily.temperature_2m_min[1])}° / ${Math.round(h.daily.temperature_2m_max[1])}°`;
      alt = `Yarın · yağış ihtimali %${h.daily.precipitation_probability_max[1] ?? 0}`;
    } else {
      kod = h.current.weather_code; derece = `${Math.round(h.current.temperature_2m)}°`;
      alt = `Hissedilen ${Math.round(h.current.apparent_temperature)}° · rüzgâr ${Math.round(h.current.wind_speed_10m)} km/sa · bugün ${Math.round(h.daily.temperature_2m_min[0])}°–${Math.round(h.daily.temperature_2m_max[0])}°, yağış %${h.daily.precipitation_probability_max[0] ?? 0}`;
    }
    const [emoji, tarif] = HAVA[kod] || ["🌡️", "bilinmiyor"];
    m.yaz(`<div class="kart"><div class="hava"><span class="emoji">${emoji}</span><div><div class="derece">${derece}</div>
      <b>${kacis(h.yer)}</b> · ${kacis(tarif)}<div class="alt">${kacis(alt)}</div></div></div></div>`);
    if (!ayarlar.sehir && sehir) { ayarlar.sehir = sehir.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase("tr")); ayarKaydet(); havaCiz(true); }
    return `${h.yer}: ${yarin ? "yarın" : "şu an"} ${tarif}, ${derece}.`;
  } catch (e) {
    const yazi = e?.code === 1 || /konum/.test(e?.message) ? "Konumunu bilmiyorum. “Şehrim Ankara” diyerek şehrini söyleyebilirsin." : (e.message || "Hava durumuna ulaşamadım.");
    m.metin(yazi);
    return yazi;
  }
}

// --- Çeviri: Google (hızlı, her zaman) ya da bilgisayardaki güçlü model (bağlama göre) -----------
const DIL_KODLARI = { "türkçe": "tr", "ingilizce": "en", "almanca": "de", "fransızca": "fr", "ispanyolca": "es", "italyanca": "it",
  "rusça": "ru", "arapça": "ar", "japonca": "ja", "korece": "ko", "çince": "zh-CN", "portekizce": "pt", "azerice": "az", "farsça": "fa", "yunanca": "el" };
const DIL_ADI = Object.fromEntries(Object.entries(DIL_KODLARI).map(([ad, kod]) => [kod, ad.replace(/^\S/, (c) => c.toLocaleUpperCase("tr"))]));

// Ekrandan ya da PDF'ten kopyalanmış alt alta satırları doğal metne çevirir ("investi-" + "gate" -> "investigate").
function satirlariBirlestir(metin) {
  const konusmaci = (s) => { const k = s.split(/\s+/); return k.length > 0 && k.length <= 3 && k.every((x) => /^\p{Lu}/u.test(x)) && !/[.!?,;:]$/.test(s); };
  let sonuc = "";
  metin.split(/\r?\n/).map((s) => s.trim()).forEach((satir, i) => {
    if (!satir) { if (sonuc && !sonuc.endsWith("\n\n")) sonuc += "\n\n"; return; }
    if (!sonuc || sonuc.endsWith("\n\n")) sonuc += satir;
    else if (sonuc.endsWith("-") && !sonuc.endsWith(" -")) sonuc = sonuc.slice(0, -1) + satir;
    else if ((i === 1 && konusmaci(sonuc)) || (/[.!?:…"”]$/.test(sonuc) && /^\p{Lu}/u.test(satir))) sonuc += "\n" + satir;
    else sonuc += " " + satir;
  });
  return sonuc.trim();
}

async function googleIstek(metin, hedef, kaynak) {
  const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=${kaynak}&tl=${hedef}&q=${encodeURIComponent(metin)}`);
  if (!r.ok) throw new Error("Google çevirisi " + r.status);
  const j = await r.json();
  return { metin: (j[0] || []).map((p) => p?.[0] || "").join(""), kaynak: j[2] };
}

// Birden çok metni tek istekte çevirir (hem hızlı, hem cümleler birlikte görülür); aynı sırada döner.
async function googleCevir(metinler, hedef = "tr", kaynak = "auto") {
  const cikti = await googleIstek(metinler.join("\n\n"), hedef, kaynak);
  const parcalar = cikti.metin.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parcalar.length === metinler.length) return parcalar;
  return Promise.all(metinler.map(async (m) => (await googleIstek(m, hedef, kaynak)).metin.trim()));
}

const CEVIRI_YONERGESI = (dil) => `Sen usta bir çevirmensin. Verilen metni ${dil} diline çevir. Kelimelerin sözlükteki ilk anlamını değil, cümlenin ve bağlamın gerektirdiği anlamı seç (ör. 'investigate' bir suç bağlamında 'soruşturmak'tır). Deyimleri birebir değil, hedef dildeki karşılığıyla çevir. Özel adları çevirme. Doğal ve akıcı yaz. Sadece çeviriyi yaz, açıklama ekleme.`;

// Bilgisayardaki güçlü model (Lilium Masaüstü) varsa bağlama göre onunla, yoksa Google ile.
// Tarayıcıdaki küçük modeller çeviride Google'dan zayıf kaldığı için onlar kullanılmaz.
async function akilliCevir(metin, hedef, parca) {
  if (hangiBeyin() === "masaustu") {
    try {
      const t = await uret([{ role: "system", content: CEVIRI_YONERGESI(DIL_ADI[hedef] || hedef) }, { role: "user", content: metin.slice(0, 6000) }],
        { maxToken: 1200, sicaklik: 0.2, parca });
      if (t) return { metin: t, motor: `${kopru.bilgi.model} · bağlama göre` };
    } catch (e) { if (e.name === "AbortError") throw e; console.warn("Model çevirisi olmadı, Google'a geçiliyor", e); }
  }
  let sonuc = await googleIstek(metin, hedef, "auto");
  if (sonuc.kaynak === hedef && hedef === "tr") sonuc = await googleIstek(metin, (hedef = "en"), "auto");   // Türkçe yazıyı Türkçeye çevirme
  return { metin: sonuc.metin, motor: "Google Çeviri", hedef };
}

function dilBul(s) {
  return Object.keys(DIL_KODLARI).sort((a, b) => b.length - a.length).find((d) => s.includes(d.slice(0, -1))) || null;
}

// "hello world'ü Türkçeye çevir", "çevir: good morning", "bunu Almancaya çevir: ..."
async function ceviriKomutu(s, hamN, m) {
  if (!/(çevir|tercüme)/.test(s) || /(kopyaladığ|panodaki|panoda|panoyu|ekran|pencere|oyun)/.test(s)) return null;
  let x = s.match(/^(?:çevir|tercüme et)\S*\s*:?\s*(.+)$/du);
  let metin = null;
  if (x) {
    let [bas, son] = x.indices[1];
    const d = s.slice(bas).match(/^(\p{L}+?)['’]?y?[ae]\s*:?\s+/u);       // "çevir İngilizceye: ..."
    if (d && dilBul(d[1])) bas += d[0].length;
    metin = hamN.slice(bas, son);
  } else if ((x = s.match(/^(.+?)\s*:?\s*(?:cümlesini|metnini|kelimesini|ifadesini|yazısını|sözünü)?\s*(\p{L}+)\s+(?:çevir|tercüme et)\S*\s*\??$/du)) && dilBul(x[2])) {
    metin = hamN.slice(x.indices[1][0], x.indices[1][1]).replace(/['’](?:y?[ıiuü]|n[ıiuü])$/u, "");
  }
  if (!metin) return null;
  metin = metin.replace(/^["“'«]|["”'»]$/g, "").trim();
  if (!metin) return null;
  const dil = dilBul(s.replace(metin.toLocaleLowerCase("tr"), ""));
  return ceviriYap(metin, dil ? DIL_KODLARI[dil] : "tr", m);
}

async function ceviriYap(metin, hedef, m, panoyaYaz = false) {
  m.yaz('<span class="dusunuyor"><b></b><b></b><b></b></span>');
  const sonuc = await akilliCevir(metin, hedef, (t) => { m.metin(t); m.icerik.lastElementChild?.classList.add("imlec"); });
  m.metin(sonuc.metin);
  let not = `${DIL_ADI[sonuc.hedef || hedef] || ""} · ${sonuc.motor}`;
  if (panoyaYaz) { try { await navigator.clipboard.writeText(sonuc.metin); not += " · ✓ panoya kopyalandı"; } catch {} }
  m.icerik.insertAdjacentHTML("beforeend", `<p class="not">${kacis(not)}</p>`);
  return sonuc.metin;
}

// --- Araştırma: Türkçe + İngilizce + akademik kaynaklar, güvenilirlik puanı, sağdaki panelde -----
const GUVEN_KURALLARI = [
  [/(^|\.)(wikipedia\.org|britannica\.com|nasa\.gov|nature\.com|science\.org|stanford\.edu|who\.int|nih\.gov|arxiv\.org|doi\.org|springer\.com|sciencedirect\.com|dergipark\.org\.tr|tdk\.gov\.tr)$/, 3],
  [/\.(edu|gov|int|ac\.uk|edu\.tr|gov\.tr|k12\.tr)$/, 3],
  [/(eksisozluk|uludagsozluk|incisozluk|onedio|quora|reddit|forum|blogspot|wordpress|medium\.com|tiktok|instagram|twitter|facebook)/, 1],
];
const guvenPuani = (alan) => (GUVEN_KURALLARI.find(([r]) => r.test(alan))?.[1]) ?? 2;
const GUVEN_AD = { 3: "Güvenilir", 2: "Orta", 1: "Zayıf" };

async function vikiAra(dil, sorgu, adet) {
  const api = `https://${dil}.wikipedia.org/w/api.php?format=json&origin=*&`;
  const ara = await (await fetch(api + `action=query&list=search&srlimit=${adet}&srsearch=` + encodeURIComponent(sorgu))).json();
  const basliklar = (ara.query?.search || []).map((x) => x.title);
  if (!basliklar.length) return [];
  const veri = await (await fetch(api + `action=query&prop=extracts|info|pageimages&exintro=1&explaintext=1&exlimit=${adet}&inprop=url&pithumbsize=320&redirects=1&titles=` +
    encodeURIComponent(basliklar.join("|")))).json();
  const yonlenen = Object.fromEntries((veri.query?.redirects || []).map((r) => [r.to, r.from]));
  const sayfalar = Object.values(veri.query?.pages || {}).filter((p) => p.extract?.trim().length > 60);
  const sira = (p) => basliklar.indexOf(yonlenen[p.title] || p.title);
  sayfalar.sort((a, b) => sira(a) - sira(b));
  return sayfalar.map((p) => ({ baslik: p.title, adres: p.fullurl, metin: p.extract.trim().slice(0, 1800), uzunluk: p.length || 0,
    resim: p.thumbnail?.source, alan: `${dil}.wikipedia.org`, dil, tur: "ansiklopedi" }));
}

async function akademikAra(ingilizce) {
  const kelimeler = ingilizce.toLowerCase().split(/[^a-z0-9]+/).filter((k) => k.length > 3);
  if (!kelimeler.length) return [];
  const r = await (await fetch("https://api.crossref.org/works?rows=12&filter=has-abstract:true&select=DOI,title,abstract,container-title,is-referenced-by-count,URL&query.bibliographic=" +
    encodeURIComponent(ingilizce), { signal: AbortSignal.timeout(7000) })).json();
  return (r.message?.items || [])
    .filter((i) => { const t = (i.title?.[0] || "").toLowerCase(); return kelimeler.every((k) => t.includes(k.replace(/s$/, ""))); })
    .sort((a, b) => (b["is-referenced-by-count"] || 0) - (a["is-referenced-by-count"] || 0)).slice(0, 2)
    .map((i) => ({ baslik: i.title[0].replace(/<[^>]+>/g, ""), adres: "https://doi.org/" + i.DOI, alan: "doi.org", dil: "en", tur: "akademik", ust: i["container-title"]?.[0],
      metin: i.abstract.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/^\s*(Abstract|Summary)\s*/i, "").trim().slice(0, 1500) }));
}

async function videolarAl(konu) {
  if (!kopru.bilgi?.ozellikler?.includes("video")) return null;
  try { return (await (await kopru.istek("/videolar", { sorgu: konu }, AbortSignal.timeout(8000))).json()).videolar || []; }
  catch { return []; }
}

function guvenDegerlendir(kaynaklar) {
  const say = (p) => kaynaklar.filter((k) => k.puan === p).length;
  const g = say(3), o = say(2), z = say(1);
  const nokta = g >= 3 ? 5 : g === 2 ? 4 : g === 1 ? 3 : o ? 2 : 1;
  const ad = nokta >= 4 ? "Güvenilir" : nokta === 3 ? "Orta" : "Dikkatli oku";
  const akademik = kaynaklar.some((k) => k.tur === "akademik"), ansiklopedi = kaynaklar.some((k) => k.tur === "ansiklopedi");
  const ikiDil = kaynaklar.some((k) => k.dil === "tr") && kaynaklar.some((k) => k.dil === "en");
  let yazi = akademik && ansiklopedi ? "Ansiklopedik ve akademik kaynaklar birlikte kullanıldı" : akademik ? "Akademik kaynaklar kullanıldı" : "Bilgiler ansiklopedi kaynaklarından alındı";
  yazi += ikiDil ? "; Türkçe ve İngilizce kaynaklar karşılaştırıldı." : ".";
  if (z) yazi += " Sözlük ve forum kaynakları bilgi için kullanılmadı.";
  if (!g) yazi += " Güvenilir kaynak bulamadım; bilgiyi başka yerden de doğrula.";
  const sayilar = [g && `${g} güvenilir`, o && `${o} orta`, z && `${z} zayıf`].filter(Boolean).join(", ");
  return { nokta, ad, yazi, sayilar: sayilar + " kaynak." };
}

const OZET_YONERGESI = `Aşağıda numaralı kaynaklar var; bazıları İngilizce olabilir. Kullanıcının merak ettiği konuyu SADECE bu kaynaklara dayanarak Türkçe, sade ve akıcı bir dille 3-5 cümleyle anlat.
Her cümlenin sonuna bilgiyi aldığın kaynağın numarasını köşeli parantezle yaz, örneğin [1] ya da [2][3]. Kaynaklarda olmayan bilgi ekleme; kaynaklar çelişiyorsa bunu belirt.
Başlık, madde işareti, yıldız kullanma; sadece paragraf yaz. Kaynaklar konuyu anlatmıyorsa sadece şunu yaz: KAYNAK_YETERSIZ`;

// Panel: araştırma sağda açılır, sohbet sola küçülür (View Transitions ile yumuşak geçiş).
const dar = () => matchMedia("(max-width: 900px)").matches;
function gecis(f) {
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(f);
  else f();
}
function panelAc(baslik, kok) {
  if (sudoku && kok !== sudoku.kok) { sudoku.kapat(); sudoku = null; }
  $("panelBaslik").textContent = baslik;
  const degistir = () => { $("panelIc").replaceChildren(kok); $("panelIc").scrollTop = 0; document.body.classList.add("panel-acik"); document.body.dataset.sekme = "sohbet"; sekmeGuncelle(); };
  const acikti = document.body.classList.contains("panel-acik");
  // Telefonda kendi kayma animasyonu var; masaüstünde View Transitions.
  acikti || dar() ? degistir() : gecis(degistir);
  if (!acikti) geriKaydi();
}
function panelKapat() {
  if (!document.body.classList.contains("panel-acik")) return;
  const f = () => { document.body.classList.remove("panel-acik"); sekmeGuncelle(); };
  dar() ? f() : gecis(f);
}

const buyukBasla = (t) => t.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase("tr"));
let sonArastirma = 0;

function arastirmaKonusu(s) {
  let x = s.match(/^(?:bana\s+)?(.+?)\s+(?:hakkında\s+)?(?:araştır|araştırır mısın|araştırma yap|hakkında bilgi ver|bilgi ver|merak ediyorum)\S*\s*\??$/);
  if (x) return x[1];
  if ((x = s.match(/^araştır\S*\s*:?\s+(.+)$/))) return x[1];
  if ((x = s.match(/^(.+?)\s+(?:nedir|kimdir|nerededir|ne demek|ne demektir|nasıl çalışır|nasıl oluşur)\s*\??$/)) && x[1].split(" ").length <= 5) return x[1];
  return null;
}

async function arastirmaKomutu(s, ham, m) {
  let konu = arastirmaKonusu(s);
  if (!konu) return null;
  konu = konu.replace(/\s+(hakkında|ile ilgili|konusunu|konusu)$/, "").replace(/['"“”]/g, "").trim();
  const no = ++sonArastirma, baslik = buyukBasla(konu);
  const kok = document.createElement("div");
  kok.innerHTML = `<form class="ara-form"><input placeholder="Başka bir şey merak et…" aria-label="Araştır"><button>Araştır</button></form>
    <h1 class="ar-baslik">${kacis(baslik)}</h1><div class="ar-yukleniyor"><span class="dusunuyor"><b></b><b></b><b></b></span> Kaynaklar toplanıyor: Türkçe, İngilizce ve akademik…</div>`;
  kok.querySelector("form").onsubmit = (e) => { e.preventDefault(); const v = e.target.querySelector("input").value.trim(); if (v) isle(`${v} araştır`); };
  panelAc(konu, kok);
  const yeniden = () => `<div class="dugmeler panel-ac-dugme"><button class="ikincil">Araştırmayı aç</button></div>`;
  m.yaz(md(`“${konu}” araştırılıyor, ${dar() ? "açtım" : "sağda açtım"}.`));

  let ing = konu;
  try { ing = (await googleCevir([konu], "en", "tr"))[0] || konu; } catch {}
  const [tr, en, ak, vid] = await Promise.all([
    vikiAra("tr", konu, 3).catch(() => []), vikiAra("en", ing, 2).catch(() => []), akademikAra(ing).catch(() => []), videolarAl(konu),
  ]);
  const kaynaklar = [...tr, ...en, ...ak].filter((k, i, a) => a.findIndex((x) => x.adres === k.adres) === i).slice(0, 8)
    .map((k, i) => ({ ...k, no: i + 1, puan: guvenPuani(k.alan) }));
  if (!kaynaklar.length) {
    kok.querySelector(".ar-yukleniyor").innerHTML = `“${kacis(konu)}” için kaynak bulamadım. İnternet bağlantını kontrol et ya da farklı kelimelerle dene.`;
    m.metin(`“${konu}” için kaynak bulamadım.`);
    return null;
  }
  const ingDahaAyrintili = en[0] && (!tr[0] || en[0].uzunluk > tr[0].uzunluk * 2.5);
  const guven = guvenDegerlendir(kaynaklar);
  const viki = tr[0] || en[0];
  kok.querySelector(".ar-yukleniyor").remove();
  kok.insertAdjacentHTML("beforeend", `
    <div class="ar-sayi"><i></i>${kaynaklar.length} kaynak</div>
    ${ingDahaAyrintili ? `<div class="ar-bilgi">🌐 İngilizce kaynaklar bu konuyu çok daha ayrıntılı anlatıyor, onlar da eklendi.</div>` : ""}
    <div class="ozet-k"><div class="ust"><svg><use href="#lilium"/></svg>Lilium'un özeti</div><div class="ozet"><span class="dusunuyor"><b></b><b></b><b></b></span></div>
      <div class="guven"><div class="rozet"><span class="kalkan">🛡️</span><span class="noktalar">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= guven.nokta ? "d" : ""}"></i>`).join("")}</span><b>${kacis(guven.ad.toLocaleUpperCase("tr"))}</b></div>
      <p>${kacis(guven.yazi)} ${kacis(guven.sayilar)}</p></div></div>
    <div class="bolum">Kaynaklar</div>
    <div class="ar-kaynaklar">${kaynaklar.map((k) => `<a class="ar-kaynak" data-no="${k.no}" href="${kacis(k.adres)}" target="_blank" rel="noopener">
      <div class="ust"><span>${kacis(k.alan)}</span><b>${k.no}</b></div>
      <div class="etiketler"><span class="etk g${k.puan}">${GUVEN_AD[k.puan]}</span>${k.dil === "en" ? '<span class="etk dil">EN</span>' : ""}${k.tur === "akademik" ? '<span class="etk dil">Makale</span>' : ""}</div>
      <h4>${kacis(k.baslik)}</h4><p>${kacis(k.ust ? k.ust + " · " + k.metin : k.metin).slice(0, 220)}</p></a>`).join("")}</div>
    ${viki ? `<div class="bolum">Vikipedi</div><div class="viki-k">${viki.resim ? `<img src="${kacis(viki.resim)}" alt="">` : ""}<div><h3>${kacis(viki.baslik)}</h3>
      <p>${kacis(viki.metin.split(/(?<=\.)\s/).slice(0, 2).join(" "))}</p><a href="${kacis(viki.adres)}" target="_blank" rel="noopener">Vikipedi'de oku →</a></div></div>` : ""}
    <div class="bolum">İlgili videolar</div>
    ${vid?.length ? `<div class="videolar">${vid.slice(0, 4).map((v) => `<a class="video" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener">
      <img src="https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg" alt="" loading="lazy"><h4>${kacis(v.baslik)}</h4><span>${kacis([v.kanal, v.sure].filter(Boolean).join(" · "))}</span></a>`).join("")}</div>`
      : `<a class="alt" href="https://www.youtube.com/results?search_query=${encodeURIComponent(konu)}" target="_blank" rel="noopener">YouTube'da “${kacis(konu)}” videolarını ara →</a>
         ${vid === null ? '<p class="alt" style="margin-top:4px">Lilium Masaüstü bağlıyken videolar burada görünür.</p>' : ""}`}`);
  const ozetEl = kok.querySelector(".ozet");
  atiflariBagla(kok);

  // Zayıf kaynaklar özete girmez.
  const kullanilan = kaynaklar.filter((k) => k.puan >= 2).slice(0, 5);
  const yedekOzet = async () => {
    if (tr[0]) return tr[0].metin.split(/(?<=\.)\s/).slice(0, 3).join(" ") + ` [${kaynaklar.find((k) => k.adres === tr[0].adres).no}]`;
    const ilk = kullanilan[0] || kaynaklar[0];
    let t = ilk.metin.split(/(?<=\.)\s/).slice(0, 3).join(" ");
    try { t = (await googleCevir([t], "tr"))[0]; } catch {}
    return t + ` [${ilk.no}]`;
  };
  let ozet = null;
  if (hangiBeyin()) {
    try {
      const metin = kullanilan.map((k) => `[${k.no}] ${k.baslik} (${k.alan})\n${k.metin.slice(0, 1200)}`).join("\n\n");
      ozet = await uret([{ role: "system", content: OZET_YONERGESI }, { role: "user", content: `Konu: ${konu}\n\nKaynaklar:\n${metin}` }],
        { maxToken: 450, sicaklik: 0.3, parca: (t) => { ozetEl.innerHTML = md(t.replace(/\*/g, "")); ozetEl.lastElementChild?.classList.add("imlec"); } });
    } catch (e) { if (e.name === "AbortError") throw e; console.warn(e); }
  }
  if (!ozet || ozet.includes("KAYNAK_YETERSIZ")) {
    ozet = await yedekOzet();
    ozetEl.innerHTML = md(ozet) + (hangiBeyin() ? "" : '<p class="not">Yapay zekâ beyni yüklü değil; en güvenilir kaynağın özetini gösteriyorum.</p>');
  } else ozetEl.innerHTML = md(ozet.replace(/\*/g, ""));
  atiflariBagla(kok);

  m.yaz(md(`“${konu}” hazır: ${kaynaklar.length} kaynak · güvenilirlik: **${guven.ad}**.`) + yeniden());
  m.icerik.querySelector(".panel-ac-dugme button").onclick = () => panelAc(konu, kok);
  return ozet.replace(/\[\d+\]/g, "");
}

function atiflariBagla(kok) {
  kok.querySelectorAll(".atif").forEach((a) => {
    const k = () => kok.querySelector(`.ar-kaynak[data-no="${a.dataset.no}"]`);
    a.onclick = () => k() && window.open(k().href, "_blank", "noopener");
    a.onmouseenter = () => k()?.classList.add("isik");
    a.onmouseleave = () => k()?.classList.remove("isik");
  });
}

// Pano: "kopyaladığımı İngilizceye çevir / özetle / düzelt"
async function panoKomutu(s, m) {
  if (!/(kopyaladığ|panodaki|panoda|panoyu)/.test(s)) return null;
  let gorev = null, hedef = null;
  if (/çevir|tercüme/.test(s)) hedef = DIL_KODLARI[dilBul(s)] || "tr";
  else if (/özetle|özet/.test(s)) gorev = "Aşağıdaki metni Türkçe olarak birkaç cümleyle özetle.";
  else if (/düzelt|yazım|imla/.test(s)) gorev = "Aşağıdaki metnin yazım ve dilbilgisi hatalarını düzelt; anlamı ve dili değiştirme. Sadece düzeltilmiş metni yaz.";
  else if (/açıkla|anlat/.test(s)) gorev = "Aşağıdaki metni Türkçe ve sade bir dille açıkla.";
  else return null;
  let metin;
  try { metin = await navigator.clipboard.readText(); }
  catch { m.metin("Panoyu okuyamadım; tarayıcı izin vermedi. Metni buraya yapıştırıp ne yapmamı istediğini yazabilirsin."); return null; }
  if (!metin?.trim()) { m.metin("Pano boş görünüyor. Önce bir yazı kopyala."); return null; }
  if (hedef) return ceviriYap(satirlariBirlestir(metin), hedef, m, true);
  if (!hangiBeyin()) { beyinYokMesaji(m); return null; }
  const sonuc = await uret([{ role: "system", content: gorev }, { role: "user", content: metin.slice(0, 6000) }],
    { maxToken: 900, sicaklik: 0.2, parca: (t) => { m.metin(t); m.icerik.lastElementChild?.classList.add("imlec"); } });
  m.metin(sonuc);
  try { await navigator.clipboard.writeText(sonuc); m.icerik.insertAdjacentHTML("beforeend", '<p class="not">✓ Panoya kopyalandı, Ctrl+V ile yapıştırabilirsin.</p>'); } catch {}
  return sonuc;
}

// Masaüstü gerektiren işler için ortak mesaj
function masaustuGerekli(m, ne) {
  if (donanim?.mobil) { m.metin(`${ne} bilgisayara kurulan **Lilium Masaüstü** ile çalışıyor; telefonda bu özellik yok. Bilgisayarındaki Lilium'a sorabilirsin.`); return null; }
  m.yaz(md(`${ne} için **Lilium Masaüstü** gerekiyor; tarayıcı güvenlik gereği bilgisayarındaki diğer programlara ulaşamaz.`) +
    `<div class="dugmeler" style="margin-top:10px"><button class="ikincil">Nasıl kurulur?</button></div>`);
  m.icerik.querySelector("button").onclick = () => ayarlariAc(true);
  return null;
}

// Ekran: "bu hata ne demek?", "ekranda ne var?", "ekrandakini çevir" -> Lilium Masaüstü gerekir
function ekranCevirisiMi(s) {
  return /(ekran|pencere|oyun)\S*\s+(?:\S+\s+){0,3}(çevir|tercüme)|^(?:bu\s+)?oyunu\s+çevir/.test(s);
}

function ekranSorusuMu(s) {
  const k = s.split(" ").map((w) => w.replace(/[,.!?]/g, ""));
  if (k.some((w) => w.startsWith("çevir"))) return false;
  const ekran = k.some((w) => w.startsWith("ekran") || w.startsWith("pencere"));
  const buSey = k.includes("bu") && k.some((w) => /^(hata|soru|mesaj|uyarı|yazı|kod|problem|görsel|resim|ödev|sayfa|grafik)/.test(w));
  if (!(ekran || buSey)) return false;
  if (!k.some((w) => /^(ne|bak|açıkla|anlat|oku|çöz|yardım|nedir|neymiş|neler)/.test(w))) return false;
  return !(ekran && k.some((w) => /^(parlak|kıs|karart|kapat|kilitle|görüntüsü)/.test(w)));
}

async function ekranKomutu(ham, m, mod = "soru") {
  if (!kopru.bilgi) await kopru.kontrol();
  if (!kopru.bilgi?.ozellikler?.includes("ekran")) return masaustuGerekli(m, mod === "ceviri" ? "Ekrandaki yazıları çevirmem" : "Ekrana bakabilmem");
  const dil = dilBul(kucuk(ham));
  m.yaz(`<span class="dusunuyor"><b></b><b></b><b></b></span> <span class="not">${mod === "ceviri" ? "Arkadaki penceredeki yazıları okuyup çeviriyorum…" : "Arkadaki pencereye bakıyorum…"}</span>`);
  try {
    const r = await (await kopru.istek("/ekran", { soru: ham, mod, hedef: dil ? DIL_ADI[DIL_KODLARI[dil]] : "Türkçe" })).json();
    m.metin(`🖼️ **${r.pencere}**\n\n${r.cevap}`);
    return r.cevap;
  } catch (e) { m.metin("Ekrana bakamadım: " + e.message); return null; }
}

// --- Müzik: Spotify ve diğer çalarlar (medya tuşlarıyla, Lilium Masaüstü üzerinden) -------------
const SONRAKI_SOZLERI = ["şarkıyı değiştir", "şarkıyı geç", "sonraki şarkı", "sonrakine geç", "sonraki parça", "başka şarkı", "başka bir şarkı", "bu şarkıyı geç",
  "şarkıyı atla", "sıradaki şarkı", "sıradakine geç", "parçayı geç"];
const ONCEKI_SOZLERI = ["önceki şarkı", "öncekine", "bir önceki şarkı", "önceki parça", "önceki şarkıya"];
const NE_CALIYOR_SOZLERI = ["ne çalıyor", "hangi şarkı", "bu şarkı ne", "bu şarkının adı", "şarkının adı ne", "çalan şarkı ne", "bu hangi şarkı"];

function muzikIslemi(s, hamN) {
  const muzik = /şarkı|müzik|spotify|parça|playlist|albüm|çalan/.test(s);
  if (NE_CALIYOR_SOZLERI.some((k) => s.includes(k))) return { islem: "calan" };
  if (SONRAKI_SOZLERI.some((k) => s.includes(k)) || (muzik && /(geç|atla|değiştir)/.test(s))) return { islem: "sonraki" };
  if (ONCEKI_SOZLERI.some((k) => s.includes(k))) return { islem: "onceki" };
  if (/^(?:(?:müziği|şarkıyı|spotify'ı|spotifyı)\s+)?(?:durdur|duraklat)\S*$/.test(s) || (muzik && /durdur|duraklat/.test(s))) return { islem: "oynat", yazi: "Durdurdum." };
  if (/^(?:(?:müziğe|şarkıya|müziği)\s+)?devam\s*(?:et|ettir)?\S*$/.test(s) || (muzik && /devam/.test(s))) return { islem: "oynat", yazi: "Devam ediyor." };
  if (/^(?:bilgisayarın\s+)?ses(?:i|ini)?\s+(?:aç|yükselt|arttır|artır)\S*$/.test(s)) return { islem: "ses_ac", yazi: "Sesi açtım." };
  if (/^(?:bilgisayarın\s+)?ses(?:i|ini)?\s+(?:kıs|azalt|düşür)\S*$/.test(s)) return { islem: "ses_kis", yazi: "Sesi kıstım." };
  if (/^(?:bilgisayarın\s+)?ses(?:i|ini)?\s+kapat\S*$|^sessize al/.test(s)) return { islem: "sessiz", yazi: "Sesi kapattım/açtım." };
  const x = s.match(/^(?:spotify'?(?:da|dan)\s+)?(.+?)\s+(?:şarkısını|şarkılarını|parçasını|albümünü|listesini)?\s*(?:çal|aç|oynat|dinlet|başlat)\S*$/d);
  if (x && (muzik || /\s(çal|dinlet)\S*$/.test(s)) && !/(alarm|zil|video|youtube|kanal|uygulama|program|pencere|dosya|site|sayfa)/.test(s)) {
    const sorgu = hamN.slice(x.indices[1][0], x.indices[1][1]).replace(/['’](?:n?[ıiuü]n|y?[ıiuü])(?=\s|$)/gu, "").replace(/\s+(şarkısını|parçasını|albümünü)$/, "").trim();
    if (sorgu && !/^(müzik|şarkı|bir şarkı|bir şey|biraz müzik)$/.test(kucuk(sorgu))) return { islem: "ac", sorgu };
    return { islem: "oynat", yazi: "Müzik çalıyor." };
  }
  return null;
}

async function muzikKomutu(s, hamN, m) {
  const is = muzikIslemi(s, hamN);
  if (!is) return null;
  if (!kopru.bilgi) await kopru.kontrol();
  const var_ = kopru.bilgi?.ozellikler?.includes("medya");
  if (is.islem === "ac" && !var_) {
    m.yaz(md(`“${is.sorgu}” için Spotify'ı açayım:`) + `<div class="dugmeler" style="margin-top:10px">
      <a class="birincil" style="text-decoration:none" target="_blank" rel="noopener" href="https://open.spotify.com/search/${encodeURIComponent(is.sorgu)}">Spotify'da aç</a></div>
      <p class="not">Lilium Masaüstü kuruluysa bunu bilgisayardaki Spotify'da kendim açarım.</p>`);
    return `Spotify'da “${is.sorgu}” aramasını açmayı önerdim.`;
  }
  if (!var_) return masaustuGerekli(m, "Müziği yönetmem");
  try {
    if (is.islem === "calan") {
      const r = await (await kopru.istek("/calan", {})).json();
      const yazi = r.calan ? `🎵 Şu an çalıyor: **${r.calan.sarki}**${r.calan.sanatci ? " – " + r.calan.sanatci : ""}` : r.spotify ? "Spotify duraklatılmış görünüyor." : "Spotify açık görünmüyor.";
      m.metin(yazi); return yazi.replace(/\*/g, "");
    }
    if (is.islem === "ac") {
      const r = await (await kopru.istek("/muzik", { sorgu: is.sorgu })).json();
      const yazi = r.calan ? `🎵 **${r.calan.sarki}**${r.calan.sanatci ? " – " + r.calan.sanatci : ""} çalıyor.` : `Spotify'da “${is.sorgu}” aramasını açtım.`;
      m.metin(yazi); return yazi.replace(/\*/g, "");
    }
    const r = await (await kopru.istek("/medya", { islem: is.islem })).json();
    let yazi = is.yazi || (is.islem === "sonraki" ? "Sonraki şarkı." : "Önceki şarkı.");
    if (r.calan && /sonraki|onceki/.test(is.islem)) yazi = `🎵 Şimdi: **${r.calan.sarki}**${r.calan.sanatci ? " – " + r.calan.sanatci : ""}`;
    m.metin(yazi); return yazi.replace(/\*/g, "");
  } catch (e) { m.metin("Müziğe ulaşamadım: " + e.message); return null; }
}

// Günün özeti
async function gununOzeti(m) {
  const t = new Date();
  let satirlar = [`**${t.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}**`];
  try {
    const h = await havaGetir(ayarlar.sehir || null);
    const [e, tarif] = HAVA[h.current.weather_code] || ["🌡️", ""];
    satirlar.push(`${e} ${h.yer}: ${tarif}, ${Math.round(h.current.temperature_2m)}° (bugün ${Math.round(h.daily.temperature_2m_min[0])}°–${Math.round(h.daily.temperature_2m_max[0])}°, yağış %${h.daily.precipitation_probability_max[0] ?? 0})`);
  } catch { satirlar.push("🌡️ Hava durumu için şehrini söyle: “şehrim İzmir”"); }
  const gunSonu = new Date(); gunSonu.setHours(23, 59, 59, 999);
  const bugunkuler = hatirlaticilar.filter((h) => h.zaman <= gunSonu.getTime()).sort((a, b) => a.zaman - b.zaman);
  satirlar.push(bugunkuler.length ? "Bugünkü hatırlatıcıların:\n" + bugunkuler.map((h) => `- ${new Date(h.zaman).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })} · ${h.metin}`).join("\n")
    : "Bugün için hatırlatıcın yok.");
  const yazi = satirlar.join("\n\n");
  m.metin(yazi);
  return yazi;
}

function hesapKomutu(s) {
  let ifade = s.replace(/^(hesapla|hesap|kaç eder|kaçtır)\s*:?\s*/, "").replace(/\s*(kaç eder|kaçtır|eder mi|=)\s*\??$/, "").replace(/\?$/, "").trim();
  ifade = ifade.replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1*").replace(/÷/g, "/").replace(/\^/g, "**").replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s*artı\s*/g, "+").replace(/\s*eksi\s*/g, "-").replace(/\s*çarpı\s*/g, "*").replace(/\s*bölü\s*/g, "/");
  if (!/^[\d\s+\-*/().]+$/.test(ifade) || !/\d\s*[-+*/]/.test(ifade)) return null;
  try {
    const sonuc = Function(`"use strict"; return (${ifade});`)();
    if (!Number.isFinite(sonuc)) return null;
    return `${ifade.replace(/\*\*/g, "^").replace(/\*/g, "×")} = **${(+sonuc.toFixed(10)).toLocaleString("tr-TR", { maximumFractionDigits: 10 })}**`;
  } catch { return null; }
}

const YARDIM = `Şunları yapabilirim:
- **Sohbet ve yazı işleri:** soru cevaplama, metin yazma, düzeltme, çeviri, ödev açıklama
- **Hatırlatıcı:** “20 dakika sonra çayı hatırlat”, “yarın saat 9'da toplantıyı hatırlat”, “10 dakikalık zamanlayıcı”
- **Hava durumu:** “hava nasıl”, “yarın İzmir'de hava nasıl”, “şehrim Ankara”
- **Araştırma:** “kara delikleri araştır”, “Mimar Sinan kimdir” (Türkçe, İngilizce ve akademik kaynaklar, güvenilirlik puanıyla sağdaki panelde)
- **Çeviri:** “good morning'i Türkçeye çevir”, “çevir: Wie geht's?”, “kopyaladığımı İngilizceye çevir” (bağlama göre)
- **Pano:** “kopyaladığımı özetle / düzelt / açıkla”
- **Müzik:** “şarkıyı geç”, “önceki şarkı”, “durdur”, “ne çalıyor?”, “Tarkan'ın Şımarık şarkısını aç”, “sesi kıs”
- **Sudoku:** “sudoku aç”, “zor sudoku aç”, “ipucu ver”, “sudoku çöz” (adım adım anlatarak çözerim)
- **Çalışma:** “45 dakika çalışacağım”, “pomodoro başlat”, “çalışmayı bitir” (süre solda ilerleme çubuğuyla)
- **Merak:** “kara delikleri merak ediyorum” derseniz video mu makale mi istediğini sorarım
- **Hesap, saat, tarih:** “15*24+7”, “saat kaç”, “günün özeti”, “benim adım Ayşe”
- **Ekran:** “bu hata ne demek?”, “ekrandakini çevir” (oyunlarda da)

Müzik ve ekran işleri için Lilium Masaüstü gerekir. Mikrofon düğmesiyle konuşarak da söyleyebilirsin.`;
// Yalnızca kurallarla çözülen, anında cevaplar
function anlikKomut(s) {
  if (/^(neler yapabilirsin|ne yapabilirsin|yardım|komutlar)\??$/.test(s)) return YARDIM;
  if (/^(saat kaç|saat kac|şu an saat kaç)\??$/.test(s)) return `Saat ${new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}.`;
  if (/(bugün|bu gün).*(günlerden ne|ayın kaçı|tarih)|^tarih\??$|bugünün tarihi/.test(s))
    return `Bugün ${new Date().toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`;
  const sehir = s.match(/^(?:şehrim|ben)\s+([\p{L}\s]+?)(?:'?(?:da|de|ta|te) yaşıyorum)?$/u);
  if (sehir && (/^şehrim/.test(s) || /yaşıyorum$/.test(s))) {
    ayarlar.sehir = sehir[1].trim().replace(/(^|\s)\p{Ll}/gu, (c) => c.toLocaleUpperCase("tr")); ayarKaydet(); $("sehir").value = ayarlar.sehir;
    havaCiz(true);
    return `Tamam, şehrini **${ayarlar.sehir}** olarak kaydettim.`;
  }
  const isim = s.match(/^(?:benim\s+)?(?:adım|ismim)\s+([\p{L}\s]{2,30}?)(?:'?d[ıiuü]r)?\.?$|^bana\s+([\p{L}]{2,20})\s+de(?:\s+lütfen)?$/u);
  if (isim) {
    ayarlar.isim = (isim[1] || isim[2]).trim().replace(/(^|\s)\p{Ll}/gu, (c) => c.toLocaleUpperCase("tr")); ayarKaydet(); saatCiz();
    return `Memnun oldum, **${ayarlar.isim}**! 🌸`;
  }
  if (/^(sohbeti|ekranı) (temizle|sil)$/.test(s)) {
    gecmis = []; akis.querySelectorAll(".mesaj").forEach((x) => x.remove()); $("karsilama").classList.remove("gizli");
    panelKapat();
    return "";
  }
  return hesapKomutu(s) ?? hatirlaticiKomutu(s);
}

function beyinYokMesaji(m) {
  if (yukleniyor) { m.metin("Yapay zekâ beynim hâlâ yükleniyor; biraz sonra tekrar sor."); return; }
  m.yaz(md("Bunu cevaplamak için yapay zekâ beynimi yüklemem gerekiyor. Bilgisayarına uygun olanı bir kez indirmen yeterli.") +
    `<div class="dugmeler" style="margin-top:10px"><button class="birincil">Beyni seç ve yükle</button></div>`);
  m.icerik.querySelector("button").onclick = () => (donanim?.webgpu ? kurulumKarti() : ayarlariAc());
}

// --- Onay ve seçim kartları ---------------------------------------------------------------
// Kart açıkken yazılan/söylenen "evet", "hayır", "video", "makale" gibi cevaplar karta gider.
let bekleyen = null;
function soruKarti(m, { baslik, detay = "", secenekler, ipucu = "" }) {
  return new Promise((coz) => {
    m.yaz(`<div class="soru-k"><div class="soru-b">${kacis(baslik)}</div>${detay ? `<pre>${kacis(detay)}</pre>` : ""}
      <div class="dugmeler">${secenekler.map((x, i) => `<button class="${i ? "ikincil" : "birincil"}" data-i="${i}">${kacis(x.ad)}</button>`).join("")}</div>
      ${ipucu ? `<div class="ipucu-s">${kacis(ipucu)}</div>` : ""}</div>`);
    const k = m.icerik.querySelector(".soru-k");
    const bitir = (sec) => {
      if (k.classList.contains("bitti")) return;
      k.classList.add("bitti"); k.dataset.sonuc = sec.sonuc;
      if (bekleyen?.k === k) bekleyen = null;
      coz(sec.deger);
    };
    k.querySelectorAll("button").forEach((b) => (b.onclick = () => bitir(secenekler[+b.dataset.i])));
    bekleyen = { k, cevapla: (s) => { const sec = secenekler.find((x) => x.desen.test(s)); if (sec) bitir(sec); return !!sec; } };
  });
}
const onayla = (m, baslik, detay) => soruKarti(m, {
  baslik, detay, ipucu: "Ya da yazarak/sesli olarak “evet” veya “hayır” de.",
  secenekler: [
    { ad: "Evet, yap", desen: /^(evet|olur|tamam|yap|onayl|aynen|e)\b/, deger: true, sonuc: "Onaylandı" },
    { ad: "Hayır", desen: /^(hayır|yok|vazgeç|iptal|olmaz|h)\b/, deger: false, sonuc: "Vazgeçildi" },
  ],
});

// "fotosentezi", "kara delikleri", "Tarkan'ı" → "fotosentez", "kara delikler", "Tarkan" (son kelimenin belirtme eki)
function yalinHal(t) {
  if (/'/.test(t)) return t.replace(/'\S*$/, "");
  return t.replace(/(\S+)$/, (k) => {
    if (/(ler|lar)[iı]$/i.test(k)) return k.slice(0, -1);
    if (k.length >= 5 && /[aeıioöuüâîû](n|y)[ıiuü]$/i.test(k)) return k.slice(0, -2);
    if (k.length >= 5 && /[^aeıioöuüâîû][ıiuü]$/i.test(k)) return k.slice(0, -1).replace(/ğ$/, "k");
    return k;
  });
}

// "kara delikleri merak ediyorum" → video mu makale mi?
async function merakKomutu(konu, m) {
  // "X'i merak ediyorum" belirtme hâlindedir; "X hakkında" ise zaten yalın.
  const ekli = !/\s+(hakkında|ile ilgili|konusunu)$/.test(konu);
  konu = konu.replace(/\s+(hakkında|ile ilgili|konusunu)$/, "").replace(/["“”]/g, "").trim();
  if (ekli) konu = yalinHal(konu);
  const secim = await soruKarti(m, {
    baslik: `“${konu}” için ne açayım?`, ipucu: "Ya da “video” veya “makale” de.",
    secenekler: [
      { ad: "Video", desen: /^(video|izle)/, deger: "video", sonuc: "Video" },
      { ad: "Makale", desen: /^(makale|yazı|oku|araştır)/, deger: "makale", sonuc: "Makale" },
    ],
  });
  const m2 = liliumMesaji();
  if (secim === "makale") return (await arastirmaKomutu(`${kucuk(konu)} araştır`, konu, m2)) ?? "";
  const vid = await videolarAl(konu);
  const ara = `https://www.youtube.com/results?search_query=${encodeURIComponent(konu)}`;
  if (vid?.length) {
    m2.yaz(md(`“${konu}” için bulduğum videolar:`) + `<div class="videolar" style="margin-top:10px">${vid.slice(0, 4).map((v) => `<a class="video" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener">
      <img src="https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg" alt="" loading="lazy"><h4>${kacis(v.baslik)}</h4><span>${kacis([v.kanal, v.sure].filter(Boolean).join(" · "))}</span></a>`).join("")}</div>`);
  } else {
    m2.yaz(md(`“${konu}” videolarını YouTube'da açabilirsin.`) + `<div class="dugmeler" style="margin-top:10px"><a class="birincil" style="text-decoration:none" href="${ara}" target="_blank" rel="noopener">YouTube'da aç</a></div>`);
  }
  return `“${konu}” videoları hazır.`;
}

// --- Sudoku ----------------------------------------------------------------------------------
let sudoku = null;
const sudokuAcik = () => sudoku && $("panelIc").contains(sudoku.kok) && document.body.classList.contains("panel-acik");
function sudokuAc(zorluk) {
  if (sudoku && $("panelIc").contains(sudoku.kok)) {
    if (zorluk) sudoku.yeni(zorluk);
    if (!document.body.classList.contains("panel-acik")) { document.body.classList.add("panel-acik"); sekmeGuncelle(); geriKaydi(); }
    return;
  }
  sudoku?.kapat();
  sudoku = sudokuOlustur({ zorluk: zorluk || "orta", bitti: (yazi) => liliumMesaji().metin(yazi) });
  panelAc("Sudoku", sudoku.kok);
}
function sudokuKomutu(s) {
  const zorluk = (s.match(/\b(kolay|orta|zor|uzman)\b/) || [])[1];
  if (/sudoku/.test(s) && /çöz/.test(s) && !/bırak|durdur/.test(s) || sudokuAcik() && /^(çöz|çözer misin|sen çöz|çözsene)\??$/.test(s)) {
    if (!sudokuAcik()) sudokuAc(zorluk);
    sudoku.coz();
    return `Çözüyorum; her adımı ${dar() ? "sudoku ekranında" : "sağda"} anlatıyorum. Durdurmak için “çözmeyi bırak” de.`;
  }
  if (sudokuAcik() && /(çözmeyi|çözme) (bırak|durdur)|^(dur|durdur|yeter|bırak)$/.test(s) && sudoku.cozuyor) { sudoku.dur(); return "Durdum."; }
  if (sudokuAcik() && /ipucu/.test(s)) return sudoku.ipucu();
  if (/sudoku/.test(s)) {
    const yeni = /yeni|başka|değiştir/.test(s) || !!zorluk;
    sudokuAc(zorluk || (yeni && sudoku ? sudoku.zorluk : null));
    return `${zorluk ? zorluk[0].toLocaleUpperCase("tr") + zorluk.slice(1) : "Bir"} sudoku açtım. İyi eğlenceler! Takılırsan “ipucu ver”, çözmemi istersen “sudoku çöz” de.`;
  }
  return null;
}

// --- Ana akış: mesajı işle ---------------------------------------------------------------
async function isle(ham) {
  ham = ham.trim();
  if (!ham) return;
  benimMesajim(ham);
  const s = kucuk(ham);
  // Açık bir onay/seçim kartı varsa cevap ona gider.
  if (bekleyen?.k.isConnected && bekleyen.cevapla(s)) return;
  bekleyen = null;

  // Geri alınamayan toplu işler önce onay ister.
  if (/^(sohbeti|ekranı) (temizle|sil)$/.test(s) && akis.querySelectorAll(".mesaj").length > 3) {
    const m = liliumMesaji();
    if (await onayla(m, "Sohbeti temizleyeceğim.", "Ekrandaki tüm mesajlar silinir. Hatırlatıcıların ve ayarların kalır.")) anlikKomut(s);
    else liliumMesaji().metin("Tamam, dokunmadım.");
    return;
  }
  if (/(hatırlatıcı|zamanlayıcı|alarm)\S*\s+(iptal|sil|kaldır|temizle|kapat)/.test(s) && hatirlaticilar.length > 1) {
    const m = liliumMesaji();
    const detay = hatirlaticilar.slice().sort((a, b) => a.zaman - b.zaman).map((h) => `${zamanYaz(h.zaman)} · ${h.metin}`).join("\n");
    if (await onayla(m, `${hatirlaticilar.length} hatırlatıcının hepsini iptal edeceğim.`, detay)) liliumMesaji().metin(hatirlaticiKomutu(s));
    else liliumMesaji().metin("Tamam, hepsi duruyor.");
    return;
  }
  const sdk = sudokuKomutu(s);
  if (sdk !== null) { liliumMesaji().metin(sdk); gecmiseEkle("user", ham); gecmiseEkle("assistant", sdk); sesliOku(sdk); return; }

  const anlik = anlikKomut(s);
  if (anlik !== null) {
    if (anlik) { liliumMesaji().yaz(md(anlik).replace(/&lt;span class=&quot;not&quot;&gt;(.*?)&lt;\/span&gt;/g, '<span class="not">$1</span>')); sesliOku(anlik); }
    if (anlik) { gecmiseEkle("user", ham); gecmiseEkle("assistant", anlik.replace(/<[^>]+>/g, "")); }
    return;
  }
  const m = liliumMesaji();
  const hamN = ham.replace(/[’`´]/g, "'").replace(/\s+/g, " ").trim();      // s ile aynı uzunlukta: konumlar ortak
  let cevap = null;
  try {
    const merak = s.match(/^(?:bana\s+)?(.+?)\s+(?:merak ediyorum|merak ettim|öğrenmek istiyorum)\s*\??$/);
    if (/^(günün özeti|bugün ne var|günaydın)/.test(s)) cevap = await gununOzeti(m);
    else if (merak) { const b = s.indexOf(merak[1]); cevap = await merakKomutu(hamN.slice(b, b + merak[1].length), m); }
    else if (ekranCevirisiMi(s)) cevap = await ekranKomutu(ham, m, "ceviri");
    else if (ekranSorusuMu(s)) cevap = await ekranKomutu(ham, m);
    else cevap = (await havaKomutu(s, m)) ?? (await panoKomutu(s, m)) ?? (await muzikKomutu(s, hamN, m)) ??
                 (await ceviriKomutu(s, hamN, m)) ?? (await arastirmaKomutu(s, ham, m));
    if (cevap === null && m.icerik.querySelector(".dusunuyor") && m.icerik.children.length === 1) cevap = await sohbet(ham, m);
  } catch (e) {
    if (e.message === "BEYIN_YOK") beyinYokMesaji(m);
    else if (e.name === "AbortError") { if (m.icerik.querySelector(".dusunuyor")) m.metin("Durdurdum."); }
    else { console.error(e); m.metin("Bir sorun çıktı: " + hataMetni(e)); }
  }
  beyinDurumu();
  if (cevap) { gecmiseEkle("user", ham); gecmiseEkle("assistant", cevap); sesliOku(cevap); }
}

async function sohbet(ham, m) {
  if (!hangiBeyin()) { beyinYokMesaji(m); return null; }
  durum("Düşünüyor…", "calisiyor");
  const mesajlar = [{ role: "system", content: SISTEM() }, ...gecmis, { role: "user", content: ham }];
  const cevap = await uret(mesajlar, { parca: (t) => { m.metin(t); m.icerik.lastElementChild?.classList.add("imlec"); } });
  m.metin(cevap || "…");
  beyinDurumu();
  return cevap;
}

function beyinDurumu() {
  const b = hangiBeyin();
  if (b === "tarayici") durum(`${adayBul(yuklenenModel)?.ad} hazır`, "hazir");
  else if (b === "masaustu") durum(`Masaüstü · ${kopru.bilgi.model}`, "hazir");
  else if (!yukleniyor) durum("Beyin yüklü değil", "bekliyor");
}

// --- Giriş: yazma, gönderme, ses ----------------------------------------------------------
function gonderDugmesi() {
  $("gonderIkon").innerHTML = uretiyor ? '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>' : '<path d="M12 19V5M5 12l7-7 7 7"/>';
  $("gonder").title = uretiyor ? "Durdur" : "Gönder";
  $("gonder").disabled = !uretiyor && !girdi.value.trim();
}

$("yaz").onsubmit = (e) => {
  e.preventDefault();
  if (uretiyor) { durdurucu?.(); return; }
  const metin = girdi.value; girdi.value = ""; boyutla(); gonderDugmesi();
  isle(metin);
};
girdi.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("yaz").requestSubmit(); } });
const boyutla = () => { girdi.style.height = "auto"; girdi.style.height = Math.min(girdi.scrollHeight, 160) + "px"; };
girdi.addEventListener("input", () => { boyutla(); gonderDugmesi(); });
$("oneriler").onclick = (e) => { if (e.target.tagName === "BUTTON") isle(e.target.textContent); };

// Sesle söyleme (Chrome/Edge). Not: tarayıcı sesi tanımak için kendi sunucusuna gönderebilir.
const Tanima = window.SpeechRecognition || window.webkitSpeechRecognition;
let tanima = null;
if (!Tanima) $("mikrofon").classList.add("gizli");
$("mikrofon").onclick = () => {
  if (tanima) { tanima.stop(); return; }
  tanima = new Tanima();
  tanima.lang = "tr-TR"; tanima.interimResults = true;
  $("mikrofon").classList.add("acik"); durum("Dinliyorum…", "calisiyor");
  let son = "";
  tanima.onresult = (e) => { son = [...e.results].map((r) => r[0].transcript).join(""); $("duydum").textContent = `Duydum: “${son}”`; };
  tanima.onerror = (e) => { $("duydum").textContent = e.error === "not-allowed" ? "Mikrofon izni verilmedi." : ""; };
  tanima.onend = () => {
    tanima = null; $("mikrofon").classList.remove("acik"); beyinDurumu();
    setTimeout(() => ($("duydum").textContent = ""), 2500);
    if (son.trim()) isle(son);
  };
  tanima.start();
};

// --- Ayarlar ------------------------------------------------------------------------------
async function ayarlariAc(masaustuneKaydir = false) {
  const sec = $("beyinSec");
  const oneri = donanim?.webgpu ? oneriModel() : null;
  const secenekler = [];
  if (masaustuBeyniVar()) secenekler.push(`<option value="masaustu">Lilium Masaüstü · ${kacis(kopru.bilgi.model)} (Ollama)</option>`);
  for (const a of ADAYLAR) {
    const uygun = donanim?.webgpu && uygunAdaylar().includes(a);
    const cok = uygun && a.seviye > Math.max(donanim.seviye, 0) ? " · bilgisayarına ağır gelebilir" : "";
    const ind = uygun && (await onbellekteMi(a.id)) ? " · indirildi" : ` · ~${mb(a.indirme)}`;
    secenekler.push(`<option value="${a.id}" ${uygun ? "" : "disabled"}>${kacis(a.ad)}${a === oneri ? " ★ önerilen" : ""}${ind}${cok}</option>`);
  }
  sec.innerHTML = secenekler.join("");
  sec.value = ayarlar.beyin === "masaustu" && masaustuBeyniVar() ? "masaustu" : (yuklenenModel || ayarlar.model || oneri?.id || "");
  beyinNotu();
  $("donanimAyar").innerHTML = donanim ? donanimKutulari() : "";
  $("sesliOku").checked = ayarlar.sesli;
  $("sehir").value = ayarlar.sehir || "";
  $("isim").value = ayarlar.isim || "";
  $("kopruAnahtar").value = kopru.anahtar;
  kopruDurumYaz();
  const telefon = donanim?.mobil && !kopru.bilgi;
  $("masaustuAyar").classList.toggle("gizli", !!telefon);
  $("mobilMasaustuNot").classList.toggle("gizli", !telefon);
  $("ayarlar").showModal();
  if (masaustuneKaydir) $("masaustuIndir").scrollIntoView({ block: "center" });
}

function beyinNotu() {
  const v = $("beyinSec").value;
  if (v === "masaustu") { $("beyinNot").textContent = "Bilgisayarındaki Ollama kullanılır. Genelde daha güçlüdür; tarayıcıya model indirmez."; $("beyinSil").classList.add("gizli"); return; }
  const a = adayBul(v);
  $("beyinNot").textContent = a ? `${a.aciklama}. ${v === yuklenenModel ? "Şu an bu kullanılıyor." : ""}` : "";
  $("beyinSil").classList.toggle("gizli", !a);
}

$("ayarlarDugme").onclick = () => ayarlariAc();
$("ayarKapat").onclick = () => $("ayarlar").close();
$("ayarlar").addEventListener("click", (e) => { if (e.target === $("ayarlar")) $("ayarlar").close(); });
$("beyinSec").onchange = beyinNotu;
$("beyinYukle").onclick = async () => {
  const v = $("beyinSec").value;
  if (v === "masaustu") { ayarlar.beyin = "masaustu"; ayarKaydet(); $("ayarlar").close(); beyinDurumu(); return; }
  ayarlar.beyin = "otomatik"; ayarKaydet();
  $("ayarlar").close();
  const m = liliumMesaji(`<div class="kart"><h3>${kacis(adayBul(v).ad)} yükleniyor</h3><div class="ilerleme"><i></i></div><div class="alt ilerleme-yazi">Başlıyor…</div></div>`);
  try { await tarayiciBeyniniYukle(v, m.icerik); m.metin(`✓ **${adayBul(v).ad}** hazır.`); }
  catch (e) { m.metin("Yüklenemedi: " + hataMetni(e) + " Daha küçük bir beyin seçmeyi dene."); }
};
$("beyinSil").onclick = async () => {
  const v = $("beyinSec").value, a = adayBul(v);
  if (!a || !confirm(`${a.ad} bilgisayarından silinsin mi? Tekrar kullanmak için yeniden indirmen gerekir.`)) return;
  if (v === yuklenenModel) { try { await motor.unload(); } catch {} motor = null; yuklenenModel = null; }
  try { await (await webllmAl()).deleteModelAllInfoInCache(v); } catch {}
  if (ayarlar.model === v) { ayarlar.model = null; ayarKaydet(); }
  beyinDurumu(); ayarlariAc();
};
$("sesliOku").onchange = (e) => { ayarlar.sesli = e.target.checked; ayarKaydet(); if (!ayarlar.sesli) speechSynthesis?.cancel(); };
$("acikTema").onchange = (e) => { ayarlar.tema = e.target.checked ? "acik" : "koyu"; ayarKaydet(); temaUygula(); };
$("sehir").onchange = (e) => { ayarlar.sehir = e.target.value.trim(); ayarKaydet(); havaCiz(true); };
$("isim").onchange = (e) => { ayarlar.isim = e.target.value.trim(); ayarKaydet(); saatCiz(); };
$("panelKapat").onclick = panelKapat;
$("donDugme").onclick = panelKapat;
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("ayarlar").open) geriDon(); });
$("kopruBagla").onclick = async () => {
  kopru.anahtar = $("kopruAnahtar").value.trim(); depo.koy("kopruAnahtar", kopru.anahtar);
  $("kopruDurum").textContent = "· deneniyor…";
  await kopru.kontrol(); beyinDurumu();
  if (kopru.bilgi) ayarlariAc();
};

// --- Telefon: alt sekmeler, geri tuşu, kaydırma, ana ekrana ekleme ---------------------------
function sekmeGuncelle() {
  const s = document.body.classList.contains("panel-acik") ? "arastirma" : document.body.dataset.sekme || "sohbet";
  document.querySelectorAll("#altnav button[data-sekme]").forEach((b) => b.classList.toggle("secili", b.dataset.sekme === s));
}
// Android geri tuşu/hareketi uygulamadan çıkmasın, önce sohbete dönsün.
function geriKaydi() { if (dar() && !history.state?.lilium) history.pushState({ lilium: 1 }, ""); }
function hepsiniKapat() { panelKapat(); document.body.dataset.sekme = "sohbet"; sekmeGuncelle(); }
function geriDon() { if (history.state?.lilium) history.back(); else hepsiniKapat(); }
addEventListener("popstate", hepsiniKapat);

function arastirmaBos() {
  const kok = document.createElement("div");
  const ornekler = ["Kara delikler", "Osmanlı mimarisi", "Fotosentez", "Yapay zekâ"];
  kok.innerHTML = `<div class="ar-baslik">Neyi merak ediyorsun?</div>
    <p style="color:var(--muted);font-size:14px;line-height:1.55;margin-bottom:16px">Vikipedi ve akademik kaynaklara bakar, güvenilirliklerini puanlayıp özetlerim.</p>
    <form class="ara-form"><input placeholder="ör. kara delikler" aria-label="Araştırılacak konu"><button>Araştır</button></form>
    <div class="bolum">Örnekler</div>
    <div class="oneriler" style="justify-content:flex-start">${ornekler.map((x) => `<button type="button">${x}</button>`).join("")}</div>`;
  const ara = (k) => { if (k.trim()) isle(`${k.trim()} araştır`); };
  kok.querySelector("form").onsubmit = (e) => { e.preventDefault(); ara(kok.querySelector("input").value); };
  kok.querySelectorAll(".oneriler button").forEach((b) => (b.onclick = () => ara(b.textContent)));
  return kok;
}

function sekmeAc(s) {
  if (s === "ayarlar") return ayarlariAc();
  if (s === "sohbet") return geriDon();
  if (s === "arastirma") {
    if ($("panelIc").childElementCount) { document.body.classList.add("panel-acik"); document.body.dataset.sekme = "sohbet"; sekmeGuncelle(); geriKaydi(); }
    else panelAc("Araştırma", arastirmaBos());
    return;
  }
  document.body.classList.remove("panel-acik");
  document.body.dataset.sekme = s;
  $("yan").scrollTop = 0;
  sekmeGuncelle(); geriKaydi();
}
document.querySelectorAll("#altnav button[data-sekme]").forEach((b) => (b.onclick = () => sekmeAc(b.dataset.sekme)));
$("geriOk").onclick = geriDon;

$("kisayollar").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  hepsiniKapat(); if (history.state?.lilium) history.back();
  if (b.dataset.k) return isle(b.dataset.k);
  girdi.value = b.dataset.yaz;
  girdi.dispatchEvent(new Event("input"));
  girdi.focus();
  const imlec = b.dataset.yaz.startsWith(" ") ? 0 : girdi.value.length;
  girdi.setSelectionRange(imlec, imlec);
});

// Alt çubuğun yüksekliği (araştırma paneli onun üstünde biter)
new ResizeObserver(([g]) => document.documentElement.style.setProperty("--altnav-h", g.target.offsetHeight + "px")).observe($("altnav"));

// Klavye açıkken alt çubuğu gizle, yazma alanı klavyenin hemen üstünde dursun.
const dokunmatik = matchMedia("(pointer: coarse)");
addEventListener("focusin", (e) => { if (dokunmatik.matches && dar() && e.target.matches("textarea, input[type=text], input:not([type])")) document.body.classList.add("klavye"); });
addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement?.matches("textarea, input")) document.body.classList.remove("klavye"); }, 50));

// Soldan sağa kaydırınca geri dön (iPhone'da ana ekrandan açınca geri tuşu yok).
let kaydirBas = null;
addEventListener("touchstart", (e) => {
  const t = e.touches[0];
  const acik = document.body.classList.contains("panel-acik") || document.body.dataset.sekme === "bugun";
  kaydirBas = acik && dar() && t.clientX < 28 ? { x: t.clientX, y: t.clientY } : null;
}, { passive: true });
addEventListener("touchend", (e) => {
  if (!kaydirBas) return;
  const t = e.changedTouches[0];
  if (t.clientX - kaydirBas.x > 70 && Math.abs(t.clientY - kaydirBas.y) < 60) geriDon();
  kaydirBas = null;
}, { passive: true });

// Ana ekrana ekleme
const uygulamaModu = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let kurulumIstegi = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); kurulumIstegi = e; if (!uygulamaModu()) $("yukleW").classList.remove("gizli"); });
addEventListener("appinstalled", () => $("yukleW").classList.add("gizli"));
$("yukleDugme").onclick = async () => {
  if (!kurulumIstegi) return;
  kurulumIstegi.prompt();
  const { outcome } = await kurulumIstegi.userChoice;
  if (outcome === "accepted") $("yukleW").classList.add("gizli");
  kurulumIstegi = null;
};
function iosKurulumIpucu() {
  if (uygulamaModu() || !/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
  $("yukleYazi").innerHTML = "Safari'de alttaki <b>Paylaş</b> düğmesine dokun, sonra <b>Ana Ekrana Ekle</b>'yi seç. Lilium uygulama gibi tam ekran açılır.";
  $("yukleDugme").parentElement.classList.add("gizli");
  $("yukleW").classList.remove("gizli");
}
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost"))
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Çevrimdışı önbellek kurulamadı", e));

// Açılış animasyonu: lilyum açar, "Hoş geldin" der. Aynı oturumda bir kez gösterilir.
function acilisGoster() {
  const el = $("acilis");
  let gosterildi = false;
  try { gosterildi = sessionStorage.getItem("lilium.acilis") === "1"; sessionStorage.setItem("lilium.acilis", "1"); } catch {}
  if (gosterildi) { el.remove(); return; }
  const sa = new Date().getHours();
  const selam = sa < 5 ? "İyi geceler" : sa < 11 ? "Günaydın" : sa < 17 ? "İyi günler" : sa < 22 ? "İyi akşamlar" : "İyi geceler";
  $("acilisBaslik").textContent = ayarlar.isim ? `Hoş geldin, ${ayarlar.isim}` : "Merhaba, ben Lilium";
  $("acilisAlt").textContent = `${selam}. Hazırlanıyorum…`;
  const sure = matchMedia("(prefers-reduced-motion: reduce)").matches ? 500 : 2100;
  setTimeout(() => { el.classList.add("git"); setTimeout(() => el.remove(), 600); }, sure);
}

// --- Başlangıç ----------------------------------------------------------------------------
async function basla() {
  acilisGoster();
  iosKurulumIpucu(); sekmeGuncelle();
  temaUygula();
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", temaUygula);
  gonderDugmesi();

  // Lilium Masaüstü kurulumu sayfayı #kopru=ANAHTAR ile açar (adres çubuğundaki # kısmı sunucuya gitmez).
  const kare = new URLSearchParams(location.hash.slice(1));
  if (kare.get("kopru")) { kopru.anahtar = kare.get("kopru"); depo.koy("kopruAnahtar", kopru.anahtar); history.replaceState(null, "", location.pathname + location.search); }
  // Ana ekran simgesine basılı tutunca çıkan kısayollar (#komut=…, #sekme=…)
  if (kare.get("komut") || kare.get("sekme")) {
    history.replaceState(null, "", location.pathname + location.search);
    if (kare.get("sekme")) sekmeAc(kare.get("sekme"));
    if (kare.get("komut")) isle(kare.get("komut"));
  }

  hatirlaticilariDenetle();
  saatCiz(); yaklasanlariCiz(); havaCiz();
  setInterval(() => { hatirlaticilariDenetle(); saatCiz(); }, 1000);
  setInterval(() => { yaklasanlariCiz(); havaCiz(); }, 30_000);

  durum(cihazBilgisi().mobil ? "Cihazın tanınıyor…" : "Bilgisayarın tanınıyor…", "calisiyor");
  const [d] = await Promise.all([donanimOlc(), kopru.kontrol()]);
  donanim = d;
  kopruDonanimiEkle(donanim, kopru.bilgi?.donanim);

  if (kopru.bilgi && kare.get("kopru")) liliumMesaji().metin(`✓ **Lilium Masaüstü** ile eşleştim${kopru.bilgi.model ? `; bilgisayarındaki **${kopru.bilgi.model}** modelini kullanabilirim` : ""}. Artık “bu hata ne demek?” gibi ekran sorularını da sorabilirsin.`);

  // Daha önce indirilmiş bir model varsa sessizce yükle (diskten, internetsiz).
  if (donanim.webgpu && ayarlar.model && !(ayarlar.beyin === "masaustu" && masaustuBeyniVar())) {
    if (await onbellekteMi(ayarlar.model)) {
      tarayiciBeyniniYukle(ayarlar.model).catch(() => kurulumKarti());
      return;
    }
  }
  beyinDurumu();
  if (!masaustuBeyniVar()) kurulumKarti();
}

// Sayfa açıkken eşleme bağlantısı gelirse (aynı sekmede #kopru=...) yeniden başlat.
addEventListener("hashchange", () => { if (location.hash.includes("kopru=")) location.reload(); });

basla();
