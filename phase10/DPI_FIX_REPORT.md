# DPI Fix
- ঐচ্ছিক "উচ্চ রেজল্যুশন": সীমা 40e6 pixel (এই নকশায় ২২৭ DPI)। Default অপরিবর্তিত।
- নতুন import-এ `paper.widthIn`, `paper.heightIn`, `paper.scanDpi` (পাতায় ঠিক একটি ছবি থাকলে) রাখা হয়। scanDpi মাপে ব্যবহৃত হয় না।
- Reload/restore সংরক্ষিত render DPI হুবহু ব্যবহার করে।
- PDF-এ ভুল DPI লিখলে স্পষ্ট সতর্কতা।
- Schema বদলায়নি; পুরোনো project-এর DPI ও calibration পরিবর্তন করা হয় না।
