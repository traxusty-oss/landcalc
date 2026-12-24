# Phase 5 Completion Report
## সম্পন্ন
- IndexedDB (`projects`, `files`), SHA-256 (HTTP fallback), auto-save, reload পুনরুদ্ধার।
- Complete ও Lightweight `.bhumipro` export/import; SHA-256, পিক্সেল মাপ, schema, geometry ও history যাচাই। পরিমাপ geometry থেকে পুনরায় গণনা হয় (ফাইলে রাখা হয় না)।
- এক transaction-এ atomic import; ID মিললে নতুন প্রকল্প।
- Schema 1→2 (PDF render settings); original একই transaction-এ backup; ভবিষ্যৎ schema প্রত্যাখ্যান।
- Rename, confirmation-সহ delete, quota/save-failure সতর্কতা, export reminder, revision দিয়ে multi-tab conflict রোধ।
## ব্যবহার
"ফাইল" menu থেকে export/import/delete। Lightweight import-এ `.bhumipro` ও নকশা একসাথে বাছাই করুন।
## Known Issues
- প্রায় ৯৮ MiB ফাইলে Complete import-এ browser memory প্রায় ২.৮ GB (PSS) পর্যন্ত ওঠে, export-এ প্রায় ১.৭ GB। কম RAM-এর ফোনে ব্যর্থ বা tab বন্ধ হতে পারে। বড় ফাইলে Lightweight ব্যবহার করুন (import peak প্রায় ১.৭ GB)।
- রেখা ক্রস করা বন্ধ জমি সংরক্ষণ ও import হয়; "ত্রুটি" দেখায় এবং ক্ষেত্রফল দেয় না।
- Tab conflict-এ merge হয় না। নকশা বদলালে পুরোনো blob কোনো প্রকল্প delete না করা পর্যন্ত থাকে।
- Lightweight export দুটি download; browser অনুমতি চাইতে পারে। Delete শুধু খোলা প্রকল্পের।
- Browser বন্ধের মুহূর্তের save ও persistent storage নিশ্চিত নয়।
## যাচাই করা সম্ভব হয়নি
- বাস্তব Android/iPhone Safari ও কম RAM-এর ডিভাইস (Phase 10)।
- প্রায় ১০০ MB JPG ও PDF (শুধু PNG পরীক্ষা হয়েছে)।
- বাস্তবে disk পূর্ণ করে quota ব্যর্থতা (browser API দিয়ে কৃত্রিমভাবে পরীক্ষা হয়েছে)।
# Phase 6 Readiness Report
- অনুরোধ করা verification সম্পন্ন; পাওয়া bug ঠিক করে আবার পরীক্ষা হয়েছে। Phase 6-এর অনুমোদনে কোনো জানা blocker নেই, তবে উপরের memory সীমা বিবেচনা করুন।
- শুরুর আগে দরকার: আপনার অনুমোদন ও Phase 6-এর পরিধি। কাজ শুরু হয়নি।
