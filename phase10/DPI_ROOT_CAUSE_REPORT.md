# DPI Root Cause
- ৪০০ DPI: PDF-এর ভেতরের scan ছবির মান (pdfimages দিয়ে দেখা)। আগে app এটি পড়ত না।
- ১৪৩.৬ DPI: render DPI। `MAX_PDF_PIXELS = 16e6` সীমার কারণে A1 পাতায় নেমে আসে।
- মাপে render DPI ব্যবহৃত হয়, যা render করা pixel-এর সাথে মেলে। হিসাবের ভুল পাওয়া যায়নি।
- পাতার ভৌত মাপ আলাদা রাখা হত না (pixel ÷ DPI থেকে পাওয়া যেত)।
- IndexedDB-তে মূল PDF ও render DPI থাকে; render করা ছবি আলাদা করে রাখা হয় না।
- Rotate/Flip/Crop DPI বদলায় না; reload একই DPI-তে আবার render করে।
