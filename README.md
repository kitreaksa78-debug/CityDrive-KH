# City Drive KH

ហ្គេមបើកបរក្នុង **ទីក្រុងឆ្នេរ 3D** សម្រាប់ browser និង Android។

- ទីក្រុងទំនើប **ធំ 2 ដង**: 14 × 8 ប្លុក · **1,120 អគារ** ពី 500 ម៉ូដែល CC0
- **154 ដើមឈើ** (42 ដូង/ត្នោត + 112 ដើមឈើទីក្រុង)
- **70 វត្ថុលម្អផ្លូវ និងទូក** · **1,050 ចង្កៀងផ្លូវ** · **540 ភ្លើងសញ្ញាចរាចរណ៍**
- **44 មនុស្ស** ដើរតាមដងផ្លូវ និងឆ្នេរ
- **16 ឡាន ម៉ូតូ តុកតុក និងរថយន្តបីកង់ GLB** ជំនួសឡានប្រអប់ចាស់
- engine loop ថ្មី៖ fixed 60 Hz · បន្ថយ resolution ស្វ័យប្រវត្តិពេលយឺត
- ផ្ទាំង loading ថ្មី ជាមួយរូបភាព និងប៊ូតុងចាប់ផ្តើម
- ផ្លូវ 4 គន្លង · ឆ្នេរ · សមុទ្រ · មេឃ · ស្រមោល · ចរាចរណ៍

## លេង

**Android APK** — ទាញយកពី [Releases](../../releases)។
ត្រូវការ Android 7.0 ឡើងទៅ និងអនុញ្ញាត “Install unknown apps”។
APK មាន asset ទាំងអស់ក្នុងខ្លួន (~92 MB) ដូច្នេះលេងបានដោយគ្មាន internet។

**Browser**
```sh
python3 -m http.server 8000
# បើក http://localhost:8000/
```

## ការគ្រប់គ្រង

- `W A S D` បើកឡាន ឬដើរ
- `Shift` លឿន · `Space` លោត
- `E` ចូល ឬចេញពីឡាន
- លើទូរស័ព្ទប្រើប៊ូតុងនៅខាងក្រោម

## សាង APK

ត្រូវការ JDK 17, Android SDK platform 34 និង build-tools 34.0.0។

```sh
cd android
ANDROID_SDK_ROOT=/path/to/sdk JAVA_HOME=/path/to/jdk-17 bash build.sh
```

APK ចេញនៅ `android/build/CityDrive-KH.apk`។
APK នេះ sign ដោយ debug key។ បើចង់ដាក់ Play Store ត្រូវបង្កើត release key ថ្មី។

## ម៉ូដែល និងអាជ្ញាបណ្ណ

អគារ ដើមឈើ វត្ថុលម្អ ទូក ឡាន ម៉ូតូ និងតុកតុក មកពី
[Mint — Free CC0 3D models](https://mint.gg/free-cc0-3d-models) ក្រោម **CC0 1.0**។
ឈ្មោះ និងបញ្ជីឯកសារនៅ `assets/manifest.json` និង `assets/vehicles/vehicles.json`។

រូបភាពផ្ទាំង loading បង្កើតសម្រាប់គម្រោងនេះ។
