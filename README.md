# PDF Form Studio – Android

Vite + React অ্যাপটি Capacitor দিয়ে Android অ্যাপে রূপান্তরিত।

## লোকালি বানাতে
```bash
npm install
node scripts/make-assets.mjs
npm run build
npx cap add android
node scripts/patch-android.mjs
npx capacitor-assets generate --android
npx cap sync android
cd android && ./gradlew assembleDebug
```
APK: `android/app/build/outputs/apk/debug/`

## GitHub Actions
- **android-debug.yml** – প্রতি push/PR-এ debug APK তৈরি (Artifacts-এ পাবেন)।
- **android-release.yml** – `v*` ট্যাগ (যেমন `v1.0.0`) push করলে signed APK + AAB তৈরি হয়ে GitHub Release-এ যায়।

### Keystore তৈরি
```bash
keytool -genkeypair -v -keystore release.jks -alias pfs -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.jks > keystore.b64   # macOS: base64 -i release.jks
```
Repo → Settings → Secrets and variables → Actions-এ যোগ করুন:
`KEYSTORE_BASE64` (keystore.b64-এর কনটেন্ট), `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`

### রিলিজ
```bash
git tag v1.0.0 && git push origin v1.0.0
```
> keystore ফাইল হারাবেন না এবং কখনো commit করবেন না।
