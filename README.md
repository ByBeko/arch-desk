<p align="center"><img src="assets/icon-128.png" width="96" alt="Cyaturn Desk" /></p>

<h1 align="center">Cyaturn Desk</h1>

<p align="center">Windows 11 için masaüstü katmanı: widget'lar, çalan şarkının videosu ve sözleriyle canlı arka plan, şeffaf görev çubuğu, duvar kağıdı motoru, müzik, oyun ve ekran araçları.</p>

<p align="center"><img src="assets/banner.png" width="720" alt="" /></p>

## Kurulum

[Releases](../../releases) sayfasından **Cyaturn Desk Setup** dosyasını indirip çalıştırın. Cyaturn Desk tepsi simgesinden yönetilir; yönetim paneli `Ctrl+Alt+P` ile açılır.

> Uygulama imzalı değildir; Windows SmartScreen ilk açılışta uyarı gösterebilir (**Ek bilgi → Yine de çalıştır**).

## Geliştirme

```powershell
npm install
npm start
```

Kurulum dosyası üretmek için:

```powershell
npm run dist
```

Çıktı `dist/` klasörüne yazılır. Logo değişirse `assets/icon-*.png` güncellendikten sonra `npm run icons` ile `assets/icon.ico` yeniden üretilir.

Çalışan örneği kapatmak için tepsi simgesi → Çıkış, ya da `npx electron . --quit`.

Aura Desk ya da Arch Desk'ten geçenlerin ayarları ilk açılışta `%USERPROFILE%\.arch-desk` / `.aura-desk` klasöründen `%USERPROFILE%\.cyaturn-desk` klasörüne kendiliğinden taşınır.


## Yönetim paneli (Ctrl+Alt+P)

Tepsi simgesi de açar.

| Sayfa | İçerik |
|---|---|
| Ekran Düzeni | Widget ekle / kaldır, sürükleyerek yerleştir (ızgaraya ve diğer widget'lara hizalanır), boyutunu ayarla (%50–%200, tıkla ya da tekerlek), tümünü hizala, konumları sıfırla |
| Görev Çubuğu | Müzik widget'ının konumu ve boyutu, şeffaflık modu |
| Açılır Pencereler | Medya ve ses penceresi |
| Duvar Kağıdı | Seçici, otomatik değiştirme |
| Saat & Hava | Dil, boyut, font, şehir, dünya saatleri |

Kaldırılan sağ panel widget'ları (hava durumu, saat, medya kartı) Ekran Düzeni sayfasından geri eklenebilir.

Masaüstündeki **Uygulamalar** kutusu Başlat menüsündeki tüm uygulamaları gösterir; arayıp tıklayarak açabilirsiniz.

Kendi resim (jpg, png, webp, gif, bmp) veya video (mp4, webm) duvar kağıdınızı seçicideki **Ekle** düğmesiyle ya da panelin Duvar Kağıdı sayfasından ekleyebilirsiniz.

## Masaüstü

Çalışma alanları (sanal masaüstleri; olmayan numaraya tıklayınca oluşturulur) · hava durumu · CPU/RAM/pil · zamanlayıcılar · tüm uygulamalar (aramalı).

## YouTube Music

YouTube Music, yönetim panelinin **YouTube Music** sayfasının içinde çalışır (**Ctrl+Alt+M** ya da tepsi menüsü doğrudan o sayfayı açar). Panel kapatılınca ya da başka sayfaya geçilince müzik çalmaya devam eder. Google burada girişi reddederse panel → YouTube Music → **Chrome'da aç** kullanılabilir.

## Şeffaf görev çubuğu

- **Yarı şeffaf:** ek program gerekmez; görev çubuğunun tamamı saydamlaşır.
- **Tam şeffaf / renkli / bulanık / akrilik:** kurulu **TranslucentTB** gerekir. Cyaturn Desk ayarını yazar, arka planda başlatır ve tepsi simgesini gizler.

## Monitör başına duvar kağıdı

İki ya da daha fazla monitörde seçicinin üstündeki listeden hedef monitörü seçip karta tıklayın.

## Wallpaper Engine olmadan

Kendi eklediğiniz ve seçicideki **İndir** ile aldığınız duvar kağıtları Cyaturn Desk'in kendi motoruyla gösterilir: resimler Windows duvar kağıdı olarak ayarlanır; video ve web içerikleri en alttaki bir pencerede oynatılır (masaüstü simgelerini örter). İndirilen *sahne* öğelerinden yalnızca ana görsel alınır (hareket ve efektler gelmez). Wallpaper Engine ayarları sayfası yalnızca Wallpaper Engine ile çalışır.

## Oyun özellikleri

- **Oyunlarım:** Steam, Epic, Riot, Roblox ve elle eklenen oyunlar; oynama süresi ve oyuna özel profil.
- **Oyun Modu:** güç planı, bellek, seçilen uygulamalara kapanma isteği; istenirse oyun açılınca otomatik.
- **Oyun içi gösterge (Ctrl+Alt+F):** FPS, CPU, RAM, NVIDIA ekran kartı, süre; yalnızca pencereli / kenarlıksız oyunlarda görünür. FPS, Intel PresentMon 2.6.0 (`native/bin/PresentMon.exe`, MIT lisansı) ile ölçülür ve panel → Oyun Modu → **FPS yetkisi** gerektirir.
- **Temizlik & Hız:** geçici dosya ve önbellek temizliği, açılış programları, DNS önbelleği.

## Kısayollar

| Kısayol | İşlev |
|---|---|
| Ctrl+Alt+P | Yönetim paneli |
| Ctrl+Alt+M | YouTube Music |
| Ctrl+Alt+A | Launchpad (tüm uygulamalar, tam ekran) |
| Ctrl+Alt+W | Duvar kağıdı seçici |
| Ctrl+Alt+→ / ← | Sonraki / önceki duvar kağıdı |
| Ctrl+Alt+R | Rastgele duvar kağıdı |
| Ctrl+Alt+H | Widget'ları gizle/göster |

## Notlar

- Saat yazı tipi panelde **Saat & Hava** sayfasından seçilir: 8 hazır font (lisansları `src/renderer/fonts`), Anurati ya da kendi dosyanız.
- Açık duvar kağıdının Wallpaper Engine ayarları panelin **Duvar Kağıdı** sayfasındadır.
- **FluentFlyout** açıkken Cyaturn Desk'in ses/medya penceresiyle çakışır.
- Ayarlar: `%USERPROFILE%\.cyaturn-desk\settings.json`

## Fragma

Ayrı kurulan **fragma** programı yönetim panelinin **Fragma** sayfasından yönetilir: durum, aç/kapat, site listesi ve ekleme, engel testi, uygulama desteği. Cyaturn Desk kapanınca fragma çalışmaya devam eder.

## NVIDIA

- **3D ayarları:** güç yönetimi, düşük gecikme, dikey eşitleme, doku kalitesi, kare hızı sınırı ve iş parçacığı iyileştirmesi oyun başına sürücü profiline yazılır (`native/nvhelper.cpp`, NVIDIA'nın resmî NVAPI başlıkları, MIT: `native/bin/LICENSE-nvapi.txt`). Eski değerler yedeklenir ve geri alınabilir.

Panel → **NVIDIA**: ekran kartı bilgisi, oyunları NVIDIA kartında çalıştırma (Windows grafik tercihi, geri alınabilir) ve ekran yenileme hızı (15 saniyelik onayla). Hiçbiri kendiliğinden uygulanmaz.

## Ek widget'lar

Panel → Ekran Düzeni: analog saat, 5 günlük hava, diskler, ağ hızı, ekran kartı, bilgisayar süresi, yıl ilerlemesi, geri sayım günleri, alışkanlıklar, su takibi, hızlı bağlantılar, hesap makinesi, döviz, fotoğraf çerçevesi, selamlama, saatlik hava, güneş, hava kalitesi, namaz vakitleri, ay evresi, ses, hızlı işlemler, klasörler, birim çevirici, parola üretici, zar ve yazı tura, nefes egzersizi, kripto fiyatları.

Görev çubuğu bilgi widget'ı panel → Görev Çubuğu sayfasındadır. Bilgilere ek olarak düğmeleri vardır (ekran alıntısı, masaüstü, kilitle, sustur, duvar kağıdı, hesap makinesi); kronometre ve 25 dakikalık sayaç tıklayınca başlar, sağ tıklayınca sıfırlanır; ses öğelerinin üzerinde fare tekerleği sesi değiştirir.

İnternetten veri alan widget'lar: open-meteo.com (hava), aladhan.com (namaz vakitleri), open.er-api.com (döviz), coingecko.com (kripto).

## Pano geçmişi

Panel → **Pano Geçmişi** (`Ctrl+Alt+V`): kopyalanan metinleri listeler; arama, yeniden kopyalama, sabitleme ve silme vardır. Başlangıçta kapalıdır. En fazla 300 kayıt `%USERPROFILE%\.cyaturn-desk\clipboard.dat` dosyasında Windows hesabına bağlı şifreyle saklanır; hiçbir yere gönderilmez. Parola yöneticilerinin gizli işaretledikleri kaydedilmez, diğer kopyalanan parolalar kaydedilebilir. Masaüstü widget'ı (Ekran Düzeni) son kayıtları gösterir; görev çubuğu öğesi (Görev Çubuğu) tıklanınca küçük bir liste açar.

## Müzik

YouTube Music ve SoundCloud panelin içinde çalar; Spotify, Apple Music ve Deezer kopya korumalı ses kullandığı için tarayıcı penceresinde açılır.

## Grafik, renk ve sürücü

- Ana sayfada yeni NVIDIA sürücüsü varsa bildirim çıkar.
- **Renk ve filtreler:** tüm ekrana doygunluk, parlaklık, karşıtlık ve sıcaklık (özel tam ekranda görünmeyebilir).
- **Oyun grafik ayarları:** League of Legends ve Roblox için Performans / Dengeli / Kalite; özgün dosya yedeklenir.
- **DLSS** ayarları 566 ve üzeri NVIDIA sürücüsünde görünür.

## Müzik videosu ve sözler arka planı

Görev çubuğu müzik widget'ındaki **ekran/söz düğmesi** (sonraki şarkı düğmesinin yanında) ya da Dinamik ada'daki aynı düğme, çalan şarkının **videosunu** (sessiz) ve **sözlerini** masaüstünün arka planı yapar. Tekrar basınca kapanır. Panel → Görev Çubuğu sayfasından sözler ya da video ayrı ayrı kapatılabilir.

- Video YouTube'da aranır; gömülmesi yasak videolar atlanır. Video süresi şarkıyla aynıysa sese göre senkronlanır, değilse sessizce döner. Video bulunamazsa kapak resmi bulanık gösterilir.
- Sözler lrclib.net'ten gelir; senkron söz varsa satır satır, yoksa düz metin olarak kayar.
- Arka plan açıkken masaüstü simgeleri görünmez (widget'lar görünür kalır).

## Yeni widget'lar

- **Arama** (varsayılan açık): uygulama, web, YouTube ve şarkı arama. "Müzikte çal" sonucu şarkıyı YouTube Music'te arar; çalınca arka plan videosu ve sözleri de gelir. Oklar seçer, Enter açar.
- **Denetim merkezi:** Wi‑Fi, Bluetooth, Odak, Bildirimler ve Hızlı ayarlar (Windows sayfalarını açar), karanlık mod anahtarı, ses ve parlaklık (yalnızca dizüstü ekranlarda), çalan şarkı.
- **Plak çalar:** çalan şarkının kapağı dönen bir plakta.
- **Dinamik ada** (Panel → Görev Çubuğu): ekranın üst ortasında çalan şarkı; üzerine gelince büyür, şarkı değişince birkaç saniye açılır. Tam ekran uygulamalarda gizlenir.

İnternetten veri alan yeni kaynaklar: youtube.com (video), lrclib.net (şarkı sözleri).

## Videolardan gelen diğer özellikler

Hepsi Panel → Ekran Düzeni'nden açılır (başlangıçta kapalı):

- **Telefona dosya:** "Dosya gönder" ya da "Telefondan al" deyince bir QR kodu çıkar. Aynı Wi‑Fi'daki telefon kodu okutunca açılan sayfadan bilgisayardaki dosyaları indirir ya da telefondan dosya gönderir (İndirilenler'e kaydedilir). Adres rastgele bir anahtar içerir, yalnızca yerel ağda açıktır ve 15 dakika kullanılmazsa kapanır. İlk seferde Windows Güvenlik Duvarı izin isteyebilir.
- **Ekolayzer:** 5 bant ve hazır ayarlar (Düz, Bas, Vokal, Tiz, Pop, Rock, Elektronik). Cyaturn Desk içindeki YouTube Music ve SoundCloud'a uygulanır; Windows'un tüm sesine uygulanamaz (ses sürücüsü gerekir).
- **Dock:** ekranın altında sabitlenmiş uygulamalar, Launchpad ve müzik düğmesi; üzerine gelince büyür. Arama widget'ında bir uygulamanın yanındaki 📌 ile eklenir, sağ tıkla çıkarılır.
- **Launchpad** (`Ctrl+Alt+A`, Dock ya da tepsi menüsü): tüm uygulamalar tam ekran ızgarada, aramalı.
- **Menü çubuğu:** ekranın üstünde Cyaturn Desk menüsü, çalan şarkı, Wi‑Fi, ses, pil, tarih ve saat (saate tıklayınca Windows hızlı ayarları).
- **Temalar:** tüm Cyaturn Desk pencerelerinin vurgu rengi ve ses görselleştiricisinin biçimi (çubuk / dalga).
- **Göstergeler:** CPU, RAM, GPU ve C diski halka göstergeleri.
- **Kilit ekranı saati:** büyük saat, tarih ve şimdi çalıyor kartı.
- **Ada bildirimleri:** Dinamik ada; zamanlayıcı bitince, telefondan dosya gelince, şarja takılınca ve pil %20'nin altına inince kısa bir bildirim gösterir. Windows'un diğer uygulama bildirimleri gösterilemez (Windows bu izni yalnızca Mağaza uygulamalarına verir).

Eklenmeyenler: görev çubuğunun tamamen yerine geçen çubuk ve telefon aramaları (NotchPixel).

## Ekran ve eşitleme

Panel → **Ekran & Grafik**:

- **Çözünürlük ve yenileme hızı:** her ekran için desteklenen çözünürlükler ve hızlar listelenir. "Uygula"dan sonra 15 saniye içinde onaylanmazsa eski ayara dönülür. Oyun açıkken değiştirilmez.
- **Dikey eşitleme (V-Sync):** Sürücü varsayılanı, Uygulama belirlesin, Kapalı, Açık ya da Hızlı (Fast Sync). NVIDIA sürücüsüyle Oyunlarım'daki bütün oyunlara yazılır; eski değerler yedeklenir.
- **Pencereli oyunlar için iyileştirme** ve **değişken yenileme hızı:** Windows'un grafik ayarlarıdır (diğer ayarlar korunur).

## Performans

Oyun açıkken (pencereli olsa da) masaüstündeki müzik videosu, sözler, ses görselleştirici ve animasyonlar durur; Dinamik ada gizlenir.
