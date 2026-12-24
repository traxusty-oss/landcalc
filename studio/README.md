# ভূমিপ্রো ভূমি পরিমাপ স্টুডিও (Phase 4 Final Candidate)
## চালানো
`studio/`-এর ওপরের ফোল্ডারে `python3 -m http.server 8000`, তারপর http://localhost:8000/studio/ খুলুন। file:// দিয়ে চলবে না।

## টেস্ট
- ইউনিট: `cd studio && npm test` (Node 20+)
- ব্রাউজার (Python: playwright, pillow, reportlab; Chromium): `for f in tests/e2e*.py; do python3 $f; done` (studio/ থেকে)

## গঠন
js/core (গণনা, ডেটা, যাচাই), js/map (আমদানি, ক্যানভাস), js/tools (আঁকা), js/ui (প্যানেল), css, vendor।

## ব্যবহার
নকশা খুলুন → "ক্যালিব্রেশন" দিয়ে দুই ভিন্ন দিকে অন্তত দুটি জানা দূরত্ব দিন → "আঁকুন" দিয়ে সীমানা আঁকে "বন্ধ করুন"।

**কাজ সংরক্ষিত হয় না। বাস্তব মাঠে নির্ভুলতা যাচাই করা হয়নি।** বিস্তারিত: PHASE4.md, TEST_REPORT.md।

## সংরক্ষণ (Phase 5)
কাজ এই ব্রাউজারে auto-save হয়। নিয়মিত "ফাইল → Complete export" করে কপি রাখুন। বিস্তারিত: PHASE5.md

## পরিমাপ (Phase 6)
ছয়টি দৈর্ঘ্য ও ছয়টি ক্ষেত্রফল একক; calibration ছাড়া কোনো মাপ দেখায় না। বিস্তারিত: PHASE6.md
