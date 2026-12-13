// Lilium Sudoku: bulmaca üretir, oynatır; "çöz" denince insan gibi adım adım çözer ve her adımı anlatır.
// Hücre adı: sütun harfi (A-I) + satır numarası (1-9), ör. G2.

const ZORLUK = { kolay: 40, orta: 32, zor: 27, uzman: 23 };      // Hedef ipucu sayısı
const ZORLUK_AD = { kolay: "Kolay", orta: "Orta", zor: "Zor", uzman: "Uzman" };
const ad = (i) => "ABCDEFGHI"[i % 9] + (Math.floor(i / 9) + 1);
const satir = (i) => Math.floor(i / 9), sutun = (i) => i % 9, kutu = (i) => Math.floor(satir(i) / 3) * 3 + Math.floor(sutun(i) / 3);

// Her hücrenin aynı satır/sütun/kutudaki komşuları
const BIRIMLER = [];
for (let r = 0; r < 9; r++) BIRIMLER.push({ tur: "satır", h: [...Array(9)].map((_, c) => r * 9 + c) });
for (let c = 0; c < 9; c++) BIRIMLER.push({ tur: "sütun", h: [...Array(9)].map((_, r) => r * 9 + c) });
for (let b = 0; b < 9; b++) BIRIMLER.push({ tur: "kutu", h: [...Array(9)].map((_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)) });
const KOMSU = [...Array(81)].map((_, i) => [...new Set(BIRIMLER.filter((b) => b.h.includes(i)).flatMap((b) => b.h))].filter((j) => j !== i));

function adaylar(t, i) {
  if (t[i]) return [];
  const var_ = new Set(KOMSU[i].map((j) => t[j]));
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !var_.has(d));
}

const karistir = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Geri izlemeli çözücü: en az adaylı hücreden başlar. sinir: kaç çözüm bulunca dursun.
function cozumSay(t, sinir = 2, rastgele = false) {
  t = t.slice(); let sayi = 0, ilk = null;
  (function adim() {
    let en = -1, enA = null;
    for (let i = 0; i < 81; i++) if (!t[i]) {
      const a = adaylar(t, i);
      if (!a.length) return;
      if (!enA || a.length < enA.length) { en = i; enA = a; if (a.length === 1) break; }
    }
    if (en < 0) { sayi++; ilk ||= t.slice(); return; }
    for (const d of rastgele ? karistir(enA) : enA) { t[en] = d; adim(); if (sayi >= sinir) return; }
    t[en] = 0;
  })();
  return { sayi, cozum: ilk };
}

export function uret(zorluk = "orta") {
  const tam = cozumSay(Array(81).fill(0), 1, true).cozum;
  const t = tam.slice(), hedef = ZORLUK[zorluk] ?? 32;
  let dolu = 81;
  for (const i of karistir([...Array(81).keys()])) {
    if (dolu <= hedef) break;
    const eski = t[i]; t[i] = 0;
    if (cozumSay(t, 2).sayi !== 1) t[i] = eski; else dolu--;
  }
  return { bulmaca: t, cozum: tam };
}

// Bir sonraki mantıklı adımı bul: önce "gizli tekil" (birimde rakamın tek yeri), sonra "tek aday".
export function sonrakiAdim(t, cozum) {
  for (const tur of ["kutu", "satır", "sütun"]) {
    for (const b of BIRIMLER.filter((x) => x.tur === tur)) {
      for (let d = 1; d <= 9; d++) {
        if (b.h.some((i) => t[i] === d)) continue;
        const yerler = b.h.filter((i) => !t[i] && adaylar(t, i).includes(d));
        if (yerler.length === 1) {
          const yer = { kutu: "Bu 3×3 karede", "satır": `${satir(yerler[0]) + 1}. satırda`, "sütun": `${"ABCDEFGHI"[sutun(yerler[0])]} sütununda` }[tur];
          return { i: yerler[0], d, birim: b.h, yazi: `${yer} ${d} rakamının girebileceği tek yer ${ad(yerler[0])}.` };
        }
      }
    }
  }
  for (let i = 0; i < 81; i++) {
    const a = adaylar(t, i);
    if (a.length === 1) return { i, d: a[0], birim: [i, ...KOMSU[i]], yazi: `${ad(i)} hücresine satırı, sütunu ve karesi yüzünden yalnızca ${a[0]} girebilir.` };
  }
  // Basit kurallar tıkandı: en az adaylı hücrede çözümden doğru rakamı seç.
  let en = -1, enA = null;
  for (let i = 0; i < 81; i++) if (!t[i]) { const a = adaylar(t, i); if (!enA || a.length < enA.length) { en = i; enA = a; } }
  if (en < 0) return null;
  return { i: en, d: cozum[en], birim: [en], yazi: `Burada basit kurallar yetmiyor. ${ad(en)} için ${enA.join(", ")} adayları var; ileriye bakınca doğrusu ${cozum[en]}.` };
}

// --- Arayüz ----------------------------------------------------------------------------------
export function sudokuOlustur({ zorluk = "orta", anlat = () => {}, bitti = () => {} } = {}) {
  const kok = document.createElement("div");
  kok.className = "sdk";
  kok.innerHTML = `
    <div class="sdk-ust">
      <div class="sdk-zorluk" role="tablist">${Object.keys(ZORLUK).map((z) => `<button data-z="${z}">${ZORLUK_AD[z]}</button>`).join("")}</div>
      <span class="sdk-rozet sdk-sure">00:00</span><span class="sdk-rozet sdk-hata">Hata: 0</span>
    </div>
    <div class="sdk-govde">
      <div class="sdk-sol">
        <div class="sdk-izgara" tabindex="0" aria-label="Sudoku tablosu"></div>
        <div class="sdk-tuslar">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button data-d="${d}">${d}</button>`).join("")}<button data-d="0">Sil</button></div>
      </div>
      <div class="sdk-sag">
        <div class="sdk-kart sdk-anlatim"><div class="sdk-kim"><svg><use href="#lilium"/></svg><div><b>Lilium</b><span class="sdk-durum">Seni izliyorum</span></div></div><p class="sdk-balon">Bir hücre seç ve rakam gir. İstersen “sudoku çöz” de, adım adım anlatayım.</p></div>
        <div class="sdk-kart sdk-kontrol">
          <button class="birincil sdk-coz">▶ Çöz</button>
          <button class="ikincil sdk-ipucu">💡 İpucu</button>
          <button class="ikincil sdk-yeni">↻ Yeni bulmaca</button>
          <label class="sdk-hiz">Yavaş <input type="range" min="0" max="100" value="45" aria-label="Çözme hızı"> Hızlı</label>
          <label class="sdk-aday"><input type="checkbox" checked> Adayları göster</label>
        </div>
        <div class="sdk-kart sdk-not">Sesle: <b>“sudoku çöz”</b>, <b>“ipucu ver”</b>, <b>“zor sudoku aç”</b>, <b>“çözmeyi bırak”</b><br>Klavye: rakamlar, oklar, <b>Sil</b></div>
      </div>
    </div>`;
  const q = (s) => kok.querySelector(s);
  const izgara = q(".sdk-izgara");
  for (let i = 0; i < 81; i++) {
    const h = document.createElement("div");
    h.className = "sdk-h"; h.dataset.i = i;
    if (sutun(i) % 3 === 2 && sutun(i) < 8) h.classList.add("sg");
    if (satir(i) % 3 === 2 && satir(i) < 8) h.classList.add("sa");
    izgara.append(h);
  }
  const hucreler = [...izgara.children];

  let oyun, t, verilen, cozen, secili = -1, hata = 0, bas = 0, sayac = null, cozuyor = false, bitti_ = false, isik = [];

  function ciz() {
    const adayGoster = q(".sdk-aday input").checked;
    hucreler.forEach((h, i) => {
      h.className = "sdk-h" + (h.classList.contains("sg") ? " sg" : "") + (h.classList.contains("sa") ? " sa" : "");
      if (sutun(i) % 3 === 2 && sutun(i) < 8) h.classList.add("sg");
      if (satir(i) % 3 === 2 && satir(i) < 8) h.classList.add("sa");
      if (verilen[i]) h.classList.add("verilen");
      else if (t[i] && cozen[i]) h.classList.add("lilium");
      else if (t[i] && t[i] !== oyun.cozum[i]) h.classList.add("yanlis");
      if (i === secili) h.classList.add("secili");
      else if (secili >= 0 && (KOMSU[secili].includes(i))) h.classList.add("komsu");
      if (secili >= 0 && t[secili] && t[i] === t[secili]) h.classList.add("ayni");
      if (isik.includes(i)) h.classList.add("isik");
      if (t[i]) h.textContent = t[i];
      else if (adayGoster) { const a = adaylar(t, i); h.innerHTML = `<div class="sdk-adaylar">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<i>${a.includes(d) ? d : ""}</i>`).join("")}</div>`; }
      else h.textContent = "";
    });
    q(".sdk-hata").textContent = `Hata: ${hata}`;
    kok.querySelectorAll(".sdk-zorluk button").forEach((b) => b.classList.toggle("secili", b.dataset.z === zorluk));
    q(".sdk-coz").textContent = cozuyor ? "■ Durdur" : "▶ Çöz";
    q(".sdk-durum").textContent = cozuyor ? "Çözüyor…" : bitti_ ? "Bitti" : "Seni izliyorum";
  }

  function saat() {
    const sn = Math.floor((Date.now() - bas) / 1000);
    q(".sdk-sure").textContent = `${String(Math.floor(sn / 60)).padStart(2, "0")}:${String(sn % 60).padStart(2, "0")}`;
  }

  function soyle(yazi) { q(".sdk-balon").textContent = yazi; }

  function yeni(z = zorluk) {
    zorluk = z; dur();
    oyun = uret(zorluk);
    t = oyun.bulmaca.slice(); verilen = t.map(Boolean); cozen = Array(81).fill(false);
    secili = -1; hata = 0; bitti_ = false; isik = [];
    bas = Date.now(); clearInterval(sayac); sayac = setInterval(saat, 1000); saat();
    soyle(`${ZORLUK_AD[zorluk]} bir bulmaca hazırladım. Bir hücre seç ve rakam gir; takılırsan “ipucu ver” de.`);
    ciz();
  }

  function bittiMi() {
    if (t.every((x, i) => x === oyun.cozum[i])) {
      bitti_ = true; cozuyor = false; clearInterval(sayac); isik = [];
      const sure = q(".sdk-sure").textContent;
      const yazi = cozen.some(Boolean) && cozen.filter(Boolean).length > 10 ? `Bulmaca çözüldü (${sure}).` : `Tebrikler, bulmacayı ${sure} sürede ${hata ? `${hata} hatayla` : "hatasız"} çözdün! 🌸`;
      soyle(yazi); ciz(); bitti(yazi);
      return true;
    }
    return false;
  }

  function koy(i, d, lilium = false) {
    if (bitti_ || verilen[i]) return;
    t[i] = d; cozen[i] = lilium && d > 0;
    if (!lilium && d && d !== oyun.cozum[i]) { hata++; soyle(`${ad(i)} için ${d} olmaz; aynı satırda, sütunda ya da karede çakışıyor veya ileride tıkatıyor.`); }
    ciz(); bittiMi();
  }

  function ipucu() {
    if (bitti_) return "Bulmaca zaten bitti.";
    // Önce yanlış girilmiş bir rakam varsa onu söyle.
    const yanlis = t.findIndex((x, i) => x && !verilen[i] && x !== oyun.cozum[i]);
    if (yanlis >= 0) { secili = yanlis; isik = [yanlis]; const y = `${ad(yanlis)} hücresindeki ${t[yanlis]} yanlış görünüyor; önce onu sil.`; soyle(y); ciz(); return y; }
    const a = sonrakiAdim(t, oyun.cozum);
    if (!a) return "Yapacak adım kalmadı.";
    secili = a.i; isik = a.birim; soyle(a.yazi); koy(a.i, a.d, true);
    return a.yazi;
  }

  const bekleme = () => 1600 - Number(q(".sdk-hiz input").value) * 15;
  async function coz() {
    if (cozuyor || bitti_) return;
    cozuyor = true; ciz();
    // Yanlış rakamlar silinir
    t.forEach((x, i) => { if (x && !verilen[i] && x !== oyun.cozum[i]) t[i] = 0; });
    while (cozuyor && !bitti_) {
      const a = sonrakiAdim(t, oyun.cozum);
      if (!a) break;
      secili = a.i; isik = a.birim; soyle(a.yazi); koy(a.i, a.d, true);
      await new Promise((r) => setTimeout(r, bekleme()));
    }
    cozuyor = false; isik = []; ciz();
  }
  function dur() { if (cozuyor) { cozuyor = false; soyle("Durdum. Kaldığın yerden devam edebilirsin."); ciz(); } }

  // Etkileşim
  izgara.addEventListener("click", (e) => { const h = e.target.closest(".sdk-h"); if (!h) return; secili = +h.dataset.i; isik = []; ciz(); izgara.focus({ preventScroll: true }); });
  izgara.addEventListener("keydown", (e) => {
    if (secili < 0) secili = 0;
    const k = e.key;
    if (/^[1-9]$/.test(k)) koy(secili, +k);
    else if (["Backspace", "Delete", "0"].includes(k)) koy(secili, 0);
    else if (k.startsWith("Arrow")) {
      const r = satir(secili), c = sutun(secili);
      secili = { ArrowUp: ((r + 8) % 9) * 9 + c, ArrowDown: ((r + 1) % 9) * 9 + c, ArrowLeft: r * 9 + (c + 8) % 9, ArrowRight: r * 9 + (c + 1) % 9 }[k];
      ciz();
    } else return;
    e.preventDefault();
  });
  q(".sdk-tuslar").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && secili >= 0) koy(secili, +b.dataset.d); });
  kok.querySelectorAll(".sdk-zorluk button").forEach((b) => (b.onclick = () => yeni(b.dataset.z)));
  q(".sdk-coz").onclick = () => (cozuyor ? dur() : coz());
  q(".sdk-ipucu").onclick = () => { const y = ipucu(); anlat(y, true); };
  q(".sdk-yeni").onclick = () => yeni();
  q(".sdk-aday input").onchange = ciz;

  yeni(zorluk);
  return {
    kok, yeni, coz, dur, ipucu,
    get cozuyor() { return cozuyor; },
    get zorluk() { return zorluk; },
    kapat() { cozuyor = false; clearInterval(sayac); },
  };
}
