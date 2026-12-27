# خدمة الصوت (يوتيوب → mp3)

`GET /audio?q=<اسم أو لينك>` مع هيدر `X-Audio-Key` = مفتاح الخدمة.
بترجع `audio/mpeg` بحد ٢٠ ميجا (حد تليجرام)، و٤١٣ لو أكبر، و٥٠٤ لو التحميل طال.

## التشغيل محليًا
```bash
AUDIO_KEY=test PORT=8000 python app.py
curl -H 'X-Audio-Key: test' 'http://localhost:8000/audio?q=amr+diab' -o a.mp3
```

## النشر
- Render: ارفع المجلد كـDocker service (الملف `render.yaml` جاهز) — الخطة المجانية بتنام بعد سكون، فأول طلب بيصحّى.
- Koyeb: نفس الـDockerfile.
- المتغيرات المطلوبة: `AUDIO_KEY` بس.
