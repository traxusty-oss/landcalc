# Regression
Passed: unit 101/101; e2e, backup_large, backup_limit, bound, calibration, datasafety, export9, import, labels, large, layers, measure, migration, pdf, phase5, phase7, phase8, recovery, review, storage, touch; verify PNG/JPG/PDF 50/50।
দাগ ৫৮: rotate/flip/crop/reload-এ মাপ অপরিবর্তিত; 227 DPI project backup→restore একই মাপ; PDF export download হয়েছে (ভেতরের বিষয় যাচাই হয়নি)।
Failed (পরে ঠিক): DPI পরিবর্তনের সময় একটি inline comment syntax error তৈরি করেছিল।
Not Tested: বাস্তব device, Firefox, Safari, verify HTTP mode, bench.py।
পুরোনো test পরিবর্তন করা হয়নি। নতুন unit test যোগ করা হয়নি।
