# Line98 Renew — Gói đóng gói hoàn chỉnh cho Play Store & App Store (v3)

Gói dự án **Line98 Renew** tích hợp sẵn:
- Mã nguồn game hoàn chỉnh (`www/index.html` + `www/js/native-bridge.js`): mặc định Tiếng Anh + VI / 日本語 / 中文, bàn cờ phẳng 9×9, bóng 3D cổ điển, tiếng nổ bóng bay PCM âm lượng lớn, nhạc nền thư giãn Ambient Lo-Fi, nút **💣 Xóa 5 (AD)** (Rewarded Ad), **quảng cáo xen kẽ (Interstitial Ad)** khi bấm **Chơi lại / Chơi mới**, và khung **Large Banner 320×100**.
- Bộ **App Icon** & **Splash Screen** độ phân giải cao (`assets/`).
- Script tùy biến nhanh **App ID / Email / AdMob Publisher ID** bằng 1 lệnh (`scripts/configure-app.js`).
- Trang **Privacy Policy song ngữ (EN/VI)** + **`app-ads.txt`** sẵn sàng host miễn phí trên GitHub Pages (`docs/`).
- Pipeline **GitHub Actions** tự động build **Android APK & Release AAB** (`.github/workflows/build-android.yml`) và tự deploy **GitHub Pages** (`.github/workflows/deploy-privacy-policy.yml`).
- Pipeline **Codemagic** build **iOS IPA** lên TestFlight / App Store từ máy Windows (`codemagic.yaml`).

---

## Bước 1: Đổi App ID, Email hỗ trợ & AdMob Publisher ID (1 lệnh)
Giải nén file ZIP, mở PowerShell/Terminal trong thư mục `line98-renew-app` và chạy:

```bash
npm run configure -- --id=com.tenban.line98renew --email=emailcuaban@gmail.com --pub=pub-1234567890123456 --dev="Ten Nha Phat Trien"
```

Lệnh này tự động cập nhật đồng bộ ở:
- `capacitor.config.json` (`appId`)
- `codemagic.yaml` (`bundle_identifier`)
- `docs/index.html` (Privacy Policy song ngữ)
- `docs/app-ads.txt` (Google AdMob Publisher ID)

---

## Bước 2: Chạy thử & thay AdMob ID thật
1. Khởi tạo dự án cục bộ (nếu muốn mở bằng Android Studio):
   ```bash
   npm run setup:all
   ```
   *(Mặc định đang gắn sẵn **Google Test ID** an toàn để test, không bị khóa tài khoản.)*
2. Khi chuẩn bị phát hành thật lên Store:
   - Mở `native-config/admob-ids.json`, đổi `"isTesting": false` và điền **App ID**, **Banner Ad Unit ID**, **Interstitial Ad Unit ID** và **Rewarded Ad Unit ID** thật của Android và iOS (có thể chỉnh `interstitialCooldownSec`, mặc định `60` giây cho nút Chơi mới giữa ván; nút Chơi lại lúc Game Over luôn hiển thị).
   - Chạy:
     ```bash
     npm run patch:native
     npm run sync
     ```

---

## Bước 3: Host miễn phí Privacy Policy & `app-ads.txt` trên GitHub Pages
1. Tạo 1 repository trên GitHub (ví dụ `line98-renew`) và đẩy toàn bộ thư mục `line98-renew-app` lên nhánh `main`.
2. Vào **Settings → Pages** của repo → mục **Source** chọn **GitHub Actions**.
3. Workflow `Deploy Privacy Policy & app-ads.txt to GitHub Pages` sẽ tự chạy và tạo link:
   - **Privacy Policy URL:** `https://<username>.github.io/<repo>/` *(dùng dán vào Google Play Console & App Store Connect)*
   - **app-ads.txt URL:** `https://<username>.github.io/<repo>/app-ads.txt` *(lưu ý: để AdMob đọc `app-ads.txt` ở root domain miễn phí, bạn đặt tên repo là `<username>.github.io` hoặc gắn tên miền riêng).*

---

## Bước 4: Tự động build Android APK & Play Store AAB bằng GitHub Actions
Mỗi khi bạn `git push` lên `main` (hoặc vào tab **Actions → Build Android → Run workflow**), GitHub sẽ tự build miễn phí trên cloud:
- **`line98-renew-debug-apk`**: Tải file `.apk` cài ngay vào điện thoại Android để chơi thử.
- **`line98-renew-release-aab`**: File `.aab` để tải lên Google Play Console.

### Cách ký tự động bản Release `.aab` bằng GitHub Secrets
1. Tạo Keystore 1 lần trên máy Windows (yêu cầu đã cài JDK / Android Studio):
   ```powershell
   keytool -genkey -v -keystore line98-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias line98key
   ```
   *(Giữ kỹ file `line98-release.jks` và mật khẩu ở nơi an toàn, không commit lên Git!)*
2. Chuyển file `.jks` sang chuỗi Base64 trong PowerShell:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("line98-release.jks")) | Set-Clipboard
   ```
3. Trên GitHub repo, vào **Settings → Secrets and variables → Actions → New repository secret** và thêm 4 biến:
   - `ANDROID_KEYSTORE_BASE64`: dán chuỗi Base64 vừa copy
   - `ANDROID_KEYSTORE_PASSWORD`: mật khẩu keystore
   - `ANDROID_KEY_ALIAS`: `line98key`
   - `ANDROID_KEY_PASSWORD`: mật khẩu key
4. Chạy lại workflow **Build Android** → tải về file `app-release.aab` đã ký sẵn và upload thẳng lên **Google Play Console**.

---

## Bước 5: Build iOS `.ipa` lên App Store từ Windows qua Codemagic
1. Tạo App ID khớp với `appId` ở Bước 1 trên [Apple Developer Portal](https://developer.apple.com) và tạo ứng dụng mới trên [App Store Connect](https://appstoreconnect.apple.com).
2. Tạo **App Store Connect API Key (`.p8`)** và thêm vào **Integrations** trên Codemagic (đổi tên `YOUR_ASC_INTEGRATION_NAME` trong `codemagic.yaml` cho khớp).
3. Kết nối repo GitHub vào Codemagic → chạy workflow `ios-appstore-release` → Codemagic tự ký và gửi thẳng bản build lên **TestFlight / App Store Connect**.
