# Phase 5 Readiness Report
**অবস্থা:** কোডের ভিত্তি প্রস্তুত, Phase 5 শুরু হয়নি। Phase 4 একটি Candidate; বাস্তব পরীক্ষা Phase 10-এ।

## বিদ্যমান ভিত্তি
serialize/deserialize/validateProject, SCHEMA_VERSION, সব পরিবর্তনের জন্য history, ফাইলের SHA-256।

## পরিকল্পনা
1. js/storage/db.js: IndexedDB-তে দুটি store, projects (JSON) ও files (মূল Blob, sha256 key)।
2. map.blobKey যোগ; খোলার সময় Blob থেকে ছবি বা PDF পৃষ্ঠা একই DPI-তে পুনরায় তৈরি, পিক্সেল মাপ না মিললে থামা।
3. Auto-save: history পরিবর্তনের পর বিলম্বিত (debounce) সংরক্ষণ; layer, confirmedDpi ও নকশা বসানোসহ; ব্যর্থ হলে স্পষ্ট বার্তা।
4. প্রকল্প তালিকা: খোলা, নাম বদল, মোছার আগে নিশ্চিতকরণ।
5. JSON Import/Export; মূল নকশা আলাদা থাকলে sha256 মিলিয়ে সংযুক্ত করা।

## ঝুঁকি ও সিদ্ধান্ত
- ব্রাউজার জায়গা কম হলে তথ্য মুছতে পারে; Export জরুরি।
- বড় history ফাইল বড় করবে; সীমা লাগবে কি না ঠিক করতে হবে।
- Export-এ মূল নকশা ভেতরে থাকবে, না আলাদা: আপনার সিদ্ধান্ত।
- যাচাই আরও কড়া হলে পুরোনো সংরক্ষিত প্রকল্পের জন্য schema migration লাগবে।

## অনুমোদিত বাধ্যতামূলক শর্ত (২৩ ডিসেম্বর ২০২৬)
1. HTTP-তেও SHA-256; filename বা দুর্বল hash নয়।
2. Schema 1→2 migration-এর আগে original backup; ব্যর্থ হলে অক্ষত।
3. PDF original, page, render DPI ও settings সংরক্ষণ।
4. Race ও অসম্পূর্ণ save প্রতিরোধ।
5. Import-এ geometry থেকে measurement পুনর্গণনা।
6. Complete ও Lightweight export: JPG, PNG, PDF পরীক্ষা।
7. Import atomic।
8. Phase 1–4 অক্ষত।
9. Device test Phase 10-এ।
