# Still Sheet — Android Wrapper

This native Android wrapper registers **Still Sheet** directly in Android's **Open with** menu and **Share** sheet for PDFs from WhatsApp, File Manager, Gmail, Downloads, and other apps (including multi-PDF sharing).

It loads your **live published Still Sheet URL** so updates you make in AI Studio appear automatically without reinstalling the app, while caching assets for offline reading after the first load. Incoming PDFs are handed straight to Still Sheet via `window.QuietAndroid` and `https://quietpdf.local/pdf`.

## Option 1: Build Debug APK on GitHub (for testing on your phone)

1. Push this repository to GitHub (using the GitHub button in AI Studio).
2. Open the **Actions** tab and run **Build Still Sheet Android APK & Play Store AAB** (it also runs automatically on push to `main`).
3. Download the **StillSheet-debug-apk** artifact, unzip it on your Android phone, and install `app-debug.apk`.

## Option 2: Build Signed `.aab` on GitHub (for Google Play Store)

The workflow automatically builds a signed **Android App Bundle** (`app-release.aab`) once you add your signing secrets to GitHub. (If you haven't added them yet, the `.aab` job safely skips without failing.)

1. **Generate a release keystore once** (keep this file and passwords private & backed up—never commit it to Git):
   ```bash
   keytool -genkeypair -v -keystore stillsheet-release.jks -alias stillsheet -keyalg RSA -keysize 2048 -validity 10000
   ```
2. **Convert the keystore to Base64** (single line):
   - macOS: `base64 -i stillsheet-release.jks | tr -d '\n'`
   - Linux: `base64 -w 0 stillsheet-release.jks`
   - Windows (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("stillsheet-release.jks"))`
3. **Add these 4 repository secrets** in GitHub (**Settings → Secrets and variables → Actions → New repository secret**):
   - `ANDROID_KEYSTORE_BASE64` — the Base64 text from step 2
   - `ANDROID_KEYSTORE_PASSWORD` — your keystore password
   - `ANDROID_KEY_ALIAS` — the alias you used (e.g. `stillsheet`)
   - `ANDROID_KEY_PASSWORD` — your key password
4. **Run the workflow** in the **Actions** tab and download the **StillSheet-release-aab** artifact.
5. Upload `app-release.aab` in **Google Play Console**. Each run automatically increments `versionCode` using the GitHub run number (or pass custom `version_code` / `version_name` inputs when running manually).

## Option 3: Build locally in Android Studio

1. Open the `android/` folder in Android Studio.
2. (Optional) Pass `-PappUrl=https://your-domain.com` in Gradle or update the default URL in `android/app/build.gradle.kts`.
3. Choose **Build → Generate Signed App Bundle / APK** for a Play Store `.aab`, or **Build → Build APK(s)** for testing.
