# خدمة الصوت «يوت» — يوتيوب → تليجرام في ثواني

خدمة دائمة (Docker) بتشتغل على Railway، بدل ما كل طلب يستنى GitHub Actions يبدأ (٤٠-٦٠ ثانية).
بتنزّل بـyt-dlp بنفس الوصفة اللي أثبتت نفسها (كوكيز حساب مسجّل + `web_safari`، و`missing_pot` لو ظهر SABR)
وبتبعت الملف لتليجرام بـ`sendAudio` بنفسها.

## الـendpoints

| المسار | إيه بياخد | بيرجّع |
| --- | --- | --- |
| `POST /download` | JSON: `{query, chatId, replyToMessageId}` + هيدر `X-Auth` | `{ok, seconds, bytes, message_id}` |
| `GET /health` | — | حالة الخدمة والكوكيز (من غير أي سر) |
| `POST /admin/cookies` | JSON: `{cookies, google}` + `X-Auth` | عدد الكوكيز + هل الدخول شغال |

كل المسارات اللي فيها شغل محتاجة هيدر `X-Auth` = `SHARED_SECRET`.

## المتغيرات

- `TELEGRAM_TOKEN` — توكن بوت HamyGroupBot (سر، من D1).
- `SHARED_SECRET` — السر المشترك بين الوركر والخدمة (سر).
- `PORT` — Railway بيحدده.
- `YT_COOKIES` (اختياري) — كوكيز يوتيوب، لو حبيت تحطها كمتغير بدل ملف.

الكوكيز بتتحدّث من GitHub Actions: الـworkflow `audio-secret-sync` بيقرا `YT_COOKIES` من أسرار الريبو
ويبعتها للخدمة على `/admin/cookies`، والخدمة بتكتبها في `/data/cookies.txt` (Railway volume).

## لوكال

```bash
SHARED_SECRET=test TELEGRAM_TOKEN=xxx PORT=8080 python app.py
curl -s localhost:8080/health
```
