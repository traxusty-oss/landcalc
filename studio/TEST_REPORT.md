# টেস্ট রিপোর্ট: Phase 8 (২৩ ডিসেম্বর ২০২৬)
পরিবেশ: Node 22.24.0, Python 3.12.3, Playwright 1.63.0 headless Chromium, Linux।

| পরীক্ষা | পাস | ব্যর্থ |
|---|---|---|
| ইউনিট (npm test; ৫টি নতুন) | 76 | 0 |
| e2e_migration (নতুন) | 15 | 0 |
| e2e_recovery (নতুন; localhost ও সাধারণ HTTP) | 34 | 0 |
| e2e_backup_large (নতুন) | 5 | 0 |
| e2e_labels (নতুন) | 5 | 0 |
| e2e / bound / calibration | 30 / 13 / 18 | 0 |
| e2e_import / large / layers / measure | 52 / 8 / 15 / 13 | 0 |
| e2e_pdf / phase5 / phase7 / phase8 | 10 / 22 / 18 / 13 | 0 |
| e2e_review / storage / touch | 8 / 1 / 26 | 0 |
| e2e_verify png / jpg / pdf / png http | 50 / 50 / 50 / 51 | 0 |
| ব্রাউজার মোট | 507 | 0 |

অতিরিক্ত একবারের পরীক্ষা: অপরিবর্তিত পুরোনো অ্যাপ দিয়ে তৈরি আসল v2 ডাটাবেস নতুন code-এ হালনাগাদ; রেকর্ড হুবহু একই।

## পথে যা ব্যর্থ হয়েছিল
- e2e_phase5 "quota warning": দ্বন্দ্বে পড়া ট্যাব বন্ধ হলে এখন recovery dialog আসে, যা পরের ধাপ আটকাচ্ছিল। এটি উদ্দিষ্ট নতুন আচরণ; test হালনাগাদ করে dialog-টিও যাচাই করা হয়েছে। script ব্যর্থ হলেও exit code 0 দেয়, তাই ফল PASS/FAIL লাইন গুনে দেখুন।
- ব্যর্থ migration-এ একটি uncaught error উঠত; upgrade এখন নিজে abort করে।
- e2e_labels প্রথমে স্তরের স্টাইল-নিয়ন্ত্রণের ইংরেজি নাম ও AM/PM ধরেছিল; ঠিক করা হয়েছে।

## পুরনো test-এ বদল
e2e_large, e2e_phase5, e2e_verify-এ 'Import হয়নি' → 'ইমপোর্ট হয়নি'; e2e_phase5-এ ওপরের recovery যাচাই।

## বাদ গেছে / হয়নি
আসল Android ও iPhone, Safari, Firefox, বাস্তব মৌজা নকশা, সত্যিকারের ডিস্ক পূর্ণ (নকল error দিয়ে পরীক্ষা), বিদ্যুৎ চলে যাওয়া, বড় v2 ডাটাবেসের migration, পুরোনো ট্যাব খোলা রেখে migration, পুরনো Phase-এর unit test পুনরায় চালানো।

---
# টেস্ট রিপোর্ট: Phase 4 Final Candidate (২৩ ডিসেম্বর ২০২৬)
| পরীক্ষা | ফল |
|---|---|
| ইউনিট (npm test) | ৬১/৬১ পাস |
| e2e.py | ৩০ পাস |
| e2e_calibration.py | ১৮ পাস |
| e2e_import.py (PNG, JPG, PDF) | ৫২ পাস |
| e2e_pdf.py | ১০ পাস |
| e2e_review.py (নতুন) | ৮ পাস |
| e2e_touch.py | ২৬ পাস |

ব্রাউজার মোট ১৪৪ পাস, ০ ব্যর্থ (শুধু Chromium)।

## পুরোনো সংস্করণের টেস্ট বর্তমান কোডে
| উৎস | ফল |
|---|---|
| pre-phase4-fixed | ৪৮/৪৮ |
| Phase 1 | ২৪/২৬ |
| Phase 2 | ২৯/৩১ |

দুটি করে ব্যর্থতা বাতিল করা পুরোনো ক্যালিব্রেশন API-র কারণে: {inchPerPx, verified:true} এখন প্রত্যাখ্যাত, আর জানা দূরত্বের মাপ স্কেলের সঙ্গে আর বদলায় না। এই তুলনা চূড়ান্ত কোডে চালানো। পুরোনো ব্রাউজার টেস্ট আলাদা করে চালানো হয়নি।
ফাইল তুলনা: তিন পুরোনো ZIP-এর কোনো ফাইল বাদ পড়েনি।

## রিভিউতে পাওয়া ও ঠিক করা
Import-এ ভুল paper DPI, খালি স্তর, অসম্পূর্ণ জমি ও ভাঙা ইতিহাস গৃহীত হতো।

## চালানো হয়নি
আসল Android, iPhone Safari, বাস্তব মৌজা নকশা, মাঠের নির্ভুলতা (Phase 10)।

---
# টেস্ট রিপোর্ট: Phase 4 চূড়ান্ত সংশোধন (২৩ ডিসেম্বর ২০২৬)
| পরীক্ষা | ফল |
|---|---|
| ইউনিট (npm test) | ৫৯/৫৯ পাস |
| e2e.py | ৩০ পাস |
| e2e_calibration.py | ১৮ পাস |
| e2e_import.py | ৫২ পাস |
| e2e_pdf.py | ১০ পাস |
| e2e_touch.py (নতুন; Chromium টাচ অনুকরণ) | ২৬ পাস |

## Fixed Bugs
B1 টাচের পর অনিচ্ছাকৃত click (touchend-এ preventDefault; সংশোধন সরালে ১৫টি অবস্থানই ব্যর্থ হয়)। B2-B3 যাচাইয়ের নিয়ম। B4 বাংলা অঙ্ক। B5-B6 ডিপিআই। B7 Import যাচাই। B8 প্রোফাইল Undo। B9 অসমাপ্ত রেখা বাতিল। B10 বাংলা লেখা। নতুন পাওয়া: নিচের বারের লম্বা বার্তা নকশার জায়গা ছোট করছিল।
নতুন সুবিধা: প্রান্ত টেনে সরানো, জোড়া-পার্থক্য, অনুভূমিক/উল্লম্ব টান, সন্দেহজনক রেফারেন্সের ইঙ্গিত।

## আগের টেস্টে পরিবর্তন
- লেখা "DPI" থেকে "ডিপিআই" হওয়ায় প্রত্যাশিত লেখা বদলেছে।
- e2e_calibration.py: দ্বিতীয় রেখা এখন লম্ব (নতুন নিয়ম); স্কেল/ডিপিআই পরীক্ষার আগে ক্যালিব্রেশন মোছা ও টিক।

## চলার পথে ব্যর্থতা (ঠিক করা হয়েছে)
ল্যান্ডস্কেপ টাচ টেস্টের চাপ নকশার বাইরে পড়েছিল; মোবাইল মাপ টেস্ট নকশার উচ্চতা ভুল সময়ে মাপছিল।

## চালানো হয়নি
আসল Android, iPhone Safari, বাস্তব মৌজা নকশা। টান ও সন্দেহজনক-রেফারেন্স বার্তার লেখার জন্য আলাদা স্বয়ংক্রিয় টেস্ট নেই।

---
# টেস্ট রিপোর্ট: Phase 4 (২৩ ডিসেম্বর ২০২৬)
| পরীক্ষা | ফল |
|---|---|
| ইউনিট (npm test) | ৫২/৫২ পাস |
| e2e_calibration.py (ডেস্কটপ ও মোবাইল মাপ) | ১৮ পাস |
| e2e.py | ৩০ পাস |
| e2e_import.py | ৫২ পাস |
| e2e_pdf.py | ১০ পাস |

নতুন: concave, self-intersection, একক ও দুই বিঘা, ৫০০০ বিন্দু। ছয় স্কেল, tampering ও Rotate/Flip/Crop টেস্ট আগের ফাইলগুলোতে আছে।
চলার পথে ব্যর্থতা: একটি নতুন টেস্টে বর্গমিটার রূপান্তর উল্টো লেখা ছিল (ঠিক করা হয়েছে)।
ব্রাউজার টেস্টে স্বয়ংক্রিয়ভাবে যাচাই হয়নি: "রেখা বদলান", "নতুন করে করুন", বিঘা Profile বদল, হাতে DPI লেখা।

---
# টেস্ট রিপোর্ট: ক্যালিব্রেশন যাচাই সংশোধন (২৩ ডিসেম্বর ২০২৬)
| পরীক্ষা | ফল |
|---|---|
| ইউনিট (npm test): আগের ৪১ + নতুন ৭ | ৪৮/৪৮ পাস |
| e2e.py | ৩০ পাস, ০ ব্যর্থ |
| e2e_import.py | ৫২ পাস, ০ ব্যর্থ |
| e2e_pdf.py | ১০ পাস, ০ ব্যর্থ |

## সংশোধন
- validateCalibration() সব Reference থেকে feetPerPx, errors, maxError, consistent, verified পুনর্গণনা করে; অমিল হলে প্রত্যাখ্যান করে (নীরবে ঠিক করে না)।
- Scale/DPI-তে verified অবশ্যই false।
- একই রেখা দুবার (উল্টো দিকেও) দিলে verified হয় না।
- fromReferences() থেকে tolerance প্যারামিটার সরানো হয়েছে; সীমা স্থির ১%।
- বিন্দুর স্থানাঙ্ক সংখ্যা হতে হবে।
- Import-এর সময় undo/redo ইতিহাসের ক্যালিব্রেশনও যাচাই হয়।
- নতুন টেস্ট: tests/calibration-tamper.test.js। PDF loader অপরিবর্তিত।

## সীমাবদ্ধতা
- যাচাই ভেতরের সামঞ্জস্য দেখে। কেউ Reference-সহ সব মান সুসংগতভাবে বদলালে ধরা যায় না।
- সামান্য ভিন্ন বিন্দুতে একই দূরত্ব দুবার মাপলে দুটি Reference ধরা হয়।
- ক্যালিব্রেশনের স্ক্রিন নেই (Phase 4); আসল ফোন, Safari ও আসল মৌজা নকশায় পরীক্ষা হয়নি।

---
## আগের রিপোর্ট
# টেস্ট রিপোর্ট: Phase 4-এর আগের সংশোধন
| পরীক্ষা | ফল |
|---|---|
| ইউনিট (npm test) | ৪১/৪১ পাস |
| e2e.py (আঁকা, কম্পিউটার ও মোবাইল অনুকরণ) | ৩০ পাস, ০ ব্যর্থ |
| e2e_import.py (আমদানি ও পটভূমি) | ৫২ পাস, ০ ব্যর্থ |
| e2e_pdf.py (PDF রিসোর্স ও JS ত্রুটি) | ১০ পাস, ০ ব্যর্থ |

সংশোধন: দুই ক্যালিব্রেশন পদ্ধতি আলাদা; ভুল স্কেল-পরিবর্তন টেস্ট বাদ দিয়ে tests/calibration.test.js; PDF session ও cleanup; লোডের সময় বিন্দু বসলে নকশা না বদলানো।

চলার পথে ব্যর্থতা (ঠিক করা হয়েছে): টেস্টের নমুনায় বিন্দুর আইডি ছিল না; একটি ব্রাউজার টেস্ট সময়নির্ভর ছিল; ফন্ট লোড না হওয়াকে JS ত্রুটি ধরা হচ্ছিল (নেটওয়ার্কহীন পরিবেশ, এখন ওই একটি ঠিকানা বাদ)।

সীমাবদ্ধতা: ক্যালিব্রেশনের স্ক্রিন নেই (Phase 4); সেভ ও অটো-সেভ নেই; আসল ফোন, Safari ও আসল মৌজা নকশায় পরীক্ষা হয়নি; পুরনো ধাঁচের ক্যালিব্রেশন তথ্য প্রত্যাখ্যান হয় (সেভ ব্যবস্থা না থাকায় এমন সংরক্ষিত প্রকল্প থাকার কথা নয়); বাংলা ফন্ট Google Fonts থেকে আসে।

## Phase 5 (আংশিক), ২৩ ডিসেম্বর ২০২৬
- Unit: 63/63 পাস।
- Browser (Chromium): e2e, calibration, pdf, review, touch পাস; e2e_storage (PNG reload) পাস।
- e2e_import: প্রথমে ২টি ব্যর্থ (reload এখন প্রকল্প ফিরিয়ে আনে); test হালনাগাদের পর: ব্যর্থ: 0
- পরীক্ষা হয়নি: PDF/JPG reload, multiple-project বিচ্ছিন্নতা, বড় PDF, browser-এ quota ব্যর্থতা, corrupted data, export/import, migration।

## Phase 5 চূড়ান্ত
- Unit: 65/65 পাস।
- Browser (Chromium): e2e, calibration, import, pdf, review, touch, storage পাস।
- e2e_phase5: 21/21 পাস — PNG, JPG, PDF, বড় পৃষ্ঠার PDF: reload ও দুই export/import; ভুল/অনুপস্থিত asset (PNG); ID collision; rename, দুই tab; migration; quota; delete।
### পথে পাওয়া ব্যর্থতা ও সংশোধন
- e2e_phase5 প্রথম চালনা: নতুন script-এর দুটি ভুল (listener সরানো, evaluate-এ function)। script ঠিক করা হয়েছে; প্রত্যাশা বদলায়নি।
- e2e, e2e_import, e2e_review ব্যর্থ: নতুন menu-তে ছোট পর্দায় header উপচে পড়ছিল। CSS ঠিক করা হয়েছে; test বদলানো হয়নি।
- আগের ধাপে e2e_import বদলানো হয়েছিল: reload এখন প্রকল্প ফিরিয়ে আনে, তাই "নতুন প্রকল্প" বেছে নেওয়া হয়।

## Phase 5 Final Verification (Chromium headless, Linux, 4 GB RAM)
### সংশোধনের আগে (app code অপরিবর্তিত)
- PNG, JPG: 48-এর 46 পাস। PDF: 44 পাস (প্রথম চালনা)। HTTP (PNG): 49-এর 47 পাস।
- Bug ১: রেখা ক্রস করা বন্ধ জমিসহ প্রকল্প reload-এ খুলত না (export-ও হতো না)।
- Bug ২: import-এর ভেতরে file write throw করলে uncaught exception (data অক্ষত ছিল)।
- Bug ৩ (code পড়ে পাওয়া): প্যানেলে ভুল লেখা "কাজ সংরক্ষিত হয় না"।
- Test-এর ভুল: PIL প্রতিবার ভিন্ন PDF বানাচ্ছিল; একটি fixture cache করে ঠিক করা হয়েছে।
### প্রত্যাশা পরিবর্তন
- tests/transfer.test.js আগে ক্রস করা সীমানা প্রত্যাখ্যান আশা করত। কারণ: editor এই অবস্থা তৈরি করতে দেয়, তাই প্রত্যাখ্যান করলে ব্যবহারকারীর প্রকল্প হারায়। এখন প্রত্যাশা: লোড হবে, SELF_INTERSECTION দেখাবে, ক্ষেত্রফল null; ভুল স্থানাঙ্ক এখনও প্রত্যাখ্যাত।
### সংশোধনের পরে
- Unit 65/65। e2e_verify: PNG 50/50, JPG 50/50, PDF 50/50, plain HTTP (PNG) 51/51।
- যা যাচাই হয়: calibration (known distance ও DPI), reference lines, DPI, area/perimeter (স্বাধীন হিসাবসহ), প্রতিটি undo/redo ধাপ, reload, দুই export/import; এক-bit বদল, ভুল/অনুপস্থিত asset, ভুল hash, কাটা JSON, import-এর মাঝে storage ব্যর্থতা — আগের প্রকল্প অক্ষত।
- Regression: e2e, calibration, import, pdf, review, touch, storage, phase5 — কোনো ব্যর্থতা নেই।
### ~100 MB (PNG 97.9 MiB; সংশোধনের আগে চালানো)
| ধাপ | সময় | peak PSS |
|---|---|---|
| import + save | 1.5s | 549 MiB |
| reload | 1.1s | 861 MiB |
| complete export / import | 7.4s / 9.6s | 1721 / 2775 MiB |
| light export / import | 2.9s / 1.7s | 1361 / 1730 MiB |
- এক-bit বদল ও 101 MiB ফাইল প্রত্যাখ্যাত। memory সব browser process মিলিয়ে, 0.2s অন্তর মাপা।

## Phase 6
- Unit 69/69। e2e_measure 13/13 (একক, profile, calibration, undo/redo, 1000 ও 5000 বিন্দু)।
- Regression: e2e, calibration, import, pdf, review, touch, storage, phase5 পাস; e2e_verify PNG/JPG/PDF 50/50। plain HTTP চালনা এবার পুনরায় করা হয়নি।
- ~98 MiB: সব ধাপ পাস। complete import peak 2902 MiB (আগে 2775), light import 1849 (আগে 1730)। import code বদলায়নি; পার্থক্যটি মাপের ওঠানামা বলে মনে হয়, তবে পুনরাবৃত্তি করে নিশ্চিত করা হয়নি।
### ব্যর্থতা ও প্রত্যাশা পরিবর্তন
- geometry.test: শেষ বাহুর শূন্য দৈর্ঘ্য DUPLICATE → ZERO_LENGTH; সরলরেখার ৩ বিন্দু OVERLAP → DEGENERATE (Phase 6 শর্ত ৩)।
- e2e_calibration: calibration মোছার পর pixel মাপের প্রত্যাশা → কোনো মাপ নয় (শর্ত ৫)।

## Phase 7
- Unit 69/69। e2e_phase7: desktop ও Pixel 7 simulation-এ সব পাস (rename, undo/redo, parcel isolation, lock, hide, reload)।
- Regression: e2e, calibration, import, pdf, review, touch, storage, measure (1000/5000 বিন্দু), phase5 পাস; e2e_verify PNG 50/50 (প্রথম চালনা সমান্তরাল চাপে timeout, একা চালিয়ে পাস)।
- এবার চালানো হয়নি: e2e_verify JPG/PDF/HTTP, ~98 MiB test।
- যাচাই হয়নি: point rename ও parcel কপি/delete সহ export/import আলাদা করে।

## Phase 7 সমাপ্তি
- Unit 70/70; e2e_layers সব পাস (Chromium desktop)।
- Regression: e2e, calibration, import, pdf, review, touch, storage, measure (1000/5000), phase5, phase7 (desktop+Pixel 7 simulation), verify PNG/JPG/PDF (50/50) পাস।
- e2e_phase5 সমান্তরাল চালনায় 90s সময়সীমায় থেমেছিল; একা চালিয়ে পাস।
- প্রত্যাশা/setup পরিবর্তন: calibration.test ও import.test-এ map স্তর unlock যোগ (app নকশা বসালে তাই করে; নতুন নিয়মে locked স্তরে undo হয় না)। assertion বদলায়নি।
- চালানো হয়নি: verify HTTP, ~98 MiB test, বাস্তব device; mobile-এ রেখা/টীকা টানা; রেখা ও টীকাসহ export/import আলাদা করে।

## Phase 7 Final Correction
- Unit 71/71। e2e_bound সব পাস (preview, follow, rename, cancel/convert/delete, undo/redo, জমি মোছার সতর্কতা, reload)।
- Regression: e2e, calibration, import, pdf, review, touch, storage, measure, phase5, phase7, layers, verify PNG/JPG/PDF পাস।
- চালানো হয়নি: verify HTTP, ~98 MiB test, mobile/touch-এ সংযুক্ত রেখা, সংযুক্ত রেখাসহ export/import, বাস্তব device।

## Phase 8
| Test | অবস্থা |
|---|---|
| Unit 71/71 | Passed |
| Regression e2e, calibration, import, pdf, review, touch, storage, measure (1000/5000), phase5 (two-tab, migration), phase7, layers, bound, verify PNG/JPG/PDF | Passed |
| e2e_phase8: duplicate, delete+line undo, lock, manual/auto backup, quota, restore, corrupted, delete, missing asset | Passed |
| Crash recovery | Skipped (feature নেই) |
| Large project backup/restore, 1000/5000 বিন্দুর backup, performance | Skipped |
| ~98 MiB, plain HTTP, বাস্তব device | Skipped |

Failed (পরে ঠিক): (১) e2e_phase8 corrupted-backup check — test প্রতিটি ব্যাকআপ নষ্ট করছিল না। (২) সমান্তরাল চালনায় e2e timeout — একা পাস।
প্রত্যাশা পরিবর্তন: e2e_bound-এ point+রেখা ফেরাতে দুই undo → এক undo (Module 2, Issue A)।
