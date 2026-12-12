# City Drive — ទីក្រុង 3D ឆ្នេរសមុទ្រ

ហ្គេមបើកបរក្នុង browser។ ទីក្រុងមាន **500 អគារ**, **60 ដើមឈើ**
(15 ដូង/ត្នោត + 45 ដើមឈើទីក្រុង) និង **48 វត្ថុលម្អផ្លូវ/ទូក**។

## ម៉ូដែល

ម៉ូដែលទាំងអស់មកពី **Mint — Free CC0 3D models** (`https://mint.gg/free-cc0-3d-models`),
អាជ្ញាបណ្ណ **CC0 1.0** (ប្រើបានដោយគ្មាន attribution)។

| ប្រភេទ | ចំនួន | ឯកសារ |
|---|---:|---|
| ផ្ទះ | 170 | `assets/houses/` |
| ហាង/អគារពាណិជ្ជកម្ម | 111 | `assets/shops/` |
| ប៉ម/អគារខ្ពស់ | 47 | `assets/towers/` |
| អគារផ្សេងៗ | 172 | `assets/buildings/` |
| **អគារសរុប** | **500** | |
| ដូង/ត្នោត | 15 | `assets/palms/` |
| ដើមឈើទីក្រុង | 45 | `assets/trees/` |
| វត្ថុលម្អផ្លូវ | 40 | `assets/props/` |
| ទូក | 8 | `assets/boats/` |

Mint មានម៉ូដែល **realistic** តែ 111 ហាង និង 47 ប៉ម។ ដូច្នេះ
ចំនួនហាង/ប៉មតិចជាង 140/110 ដើម្បីរក្សា style ពិតៗទាំងអស់
(មិនលាយម៉ូដែល cartoon)។

## ឡាន ម៉ូតូ (GLB)

ម៉ូដែល **12** ក្នុង `assets/vehicles/`: sedan, luxury sedan, sports car,
SUV, taxi, city car, tuk-tuk, cargo tricycle, scooter និង motorbike។
ឡានអ្នកលេង និងចរាចរណ៍ប្រើម៉ូដែលទាំងនេះជំនួសឡានប្រអប់។

ម៉ូដែលត្រូវបានបង្រួមជា **Meshopt + WebP 256px**។ ទំហំសរុប ~100 MB;
ហ្គេមផ្ទុកតែម៉ូដែលជិតអ្នកលេង (អតិបរមា 165 ក្នុង memory)។

## ដំណើរការ

```sh
# ពី folder នេះ (ត្រូវការ http, មិនមែន file://)
python3 -m http.server 8000
# បើក http://localhost:8000/
```

ក្នុងហ្គេម៖ `W A S D` បើក/ដើរ · `Shift` លឿន · `Space` លោត · `E` ចូល/ចេញឡាន។

## បង្កើត asset pack ឡើងវិញ

```sh
npm i -g @gltf-transform/cli
node tools/build-assets.mjs
```

ស្គ្រីបទាញ CSV ពី Mint, ជ្រើសម៉ូដែល, ទាញ GLB, optimize និងសរសេរ
`assets/manifest.json`។
