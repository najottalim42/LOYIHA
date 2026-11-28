# SavdoOS — Chakana Savdo va Biznes Avtomatlashtirish SaaS Platformasi

SavdoOS — O‘zbekistondagi kiyim-kechak, poyabzal, kosmetika, elektronika va umumiy chakana savdo do‘konlari uchun ko‘p ijarachili (multi-tenant) boshqaruv, ombor, POS kassa va analitika platformasi.

## Asosiy imkoniyatlar

- **Ko‘p ijarachili arxitektura (`organization_id`)**: Har bir biznes mustaqil tashkilot, xodimlar, filiallar, mahsulotlar, ombor qoldig‘i va moliyaviy hisobotlarga ega. Barcha ma‘lumotlar server darajasida qat‘iy izolyatsiya qilingan.
- **6 ta rol va granulatsiyalangan RBAC**: `super_admin`, `business_owner`, `branch_manager`, `cashier`, `warehouse_manager`, `accountant`.
- **POS Kassa & Oflayn rejim**: Shtrix-kod/SKU qidiruvi, variantlar (o‘lcham/rang), naqd/karta/bo‘lib to‘lash, kassa smenasini ochish/yopish, qaytarishlar va IndexedDB orqali oflayn navbat (dublikat `client_tx_id` va qoldiq ziddiyati himoyasi bilan).
- **Ombor va Filiallar**: Kirim, chiqim, tuzatish, inventarizatsiya, filiallararo transferlar, yetkazib beruvchilar va har bir harakat uchun auditable `stock_movements` jurnali.
- **Moliya va Hisobotlar**: Bugungi/davr bo‘yicha sotuvlar, xarajatlar, COGS va taxminiy yalpi/sof foyda tahlili.
- **AI Biznes Yordamchi**: Server tomonidagi `@google/genai` (`gemini-4-hydrogen`) orqali faqat ruxsat etilgan tashkilot ma‘lumotlari asosida tahlil.
- **O‘zbekiston integratsiya modullari**: Telegram Bot, Click, Payme, Soliq.uz OFD (fiskal chek) va Asl Belgisi adapterlari.

## Tashqi integratsiyalar bo‘yicha talablar

1. **Soliq.uz OFD / Fiskal chek**: Tasdiqlangan OFD shartnomasi, E-IMZO va `OFD_API_URL` / `OFD_API_TOKEN` sozlanmaguncha, tizim cheklarni *ichki kassa cheki* (`not_issued_no_provider`) sifatida belgilaydi va fiskal berilgan deb da‘vo qilmaydi.
2. **Click & Payme**: Merchant shartnomasi va webhook imzo kalitlari (`CLICK_*`, `PAYME_*`) talab qilinadi. POS da qo‘lda kiritilgan karta to‘lovlari `manually_recorded` sifatida qayd etiladi.
3. **Telegram Bot**: BotFather orqali token olib `TELEGRAM_BOT_TOKEN` ga joylashtiriladi.

## Ishga tushirish va testlar

```bash
npm install
npm run dev      # Express + Vite server (port 3000)
npm run lint     # TypeScript tekshiruvi
npm test         # Vitest avtomatlashtirilgan testlari
npm run build    # Production build
```

> Eslatma: Loyiha dastlab Cloud SQL rad etilganidan so‘ng serverda ichki SQLite (`node:sqlite`, `PRAGMA foreign_keys = ON`, WAL rejimi) bazasi bilan tezkor va mustaqil ishlashga moslashtirilgan.
