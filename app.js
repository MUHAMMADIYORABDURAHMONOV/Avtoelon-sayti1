require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHANNEL_ID = process.env.TELEGRAM_CHANNEL_ID;

app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
}));
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: { success: false, message: "Juda ko'p so'rov yuborildi. Biroz kutib qayta urinib ko'ring." }
});
app.use('/api/', apiLimiter);

app.use(express.static(path.join(__dirname)));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'car-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 6 },
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|webp/;
        const ext = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mime = allowedTypes.test(file.mimetype);
        if (ext && mime) return cb(null, true);
        cb(new Error("Faqat JPG, PNG yoki WEBP formatidagi rasmlarga ruxsat beriladi!"));
    }
});

function validateUzPhone(phone) {
    const cleaned = String(phone).replace(/[\s\-\(\)]/g, '');
    return /^(\+998|998)?(90|91|93|94|95|97|98|99|33|50|55|71|77|88)\d{7}$/.test(cleaned);
}

function sanitizeText(str) {
    if (!str) return '';
    return String(str).replace(/[<>&"']/g, (c) => ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        '"': '&quot;',
        "'": '&#39;'
    }[c])).trim();
}

app.post('/api/order', async (req, res) => {
    try {
        const { firstName, lastName, phone, carName, carPrice } = req.body;

        if (!firstName || !lastName || !phone || !carName || !carPrice) {
            return res.status(400).json({ success: false, message: "Iltimos, barcha maydonlarni to'ldiring!" });
        }

        if (!validateUzPhone(phone)) {
            return res.status(400).json({ success: false, message: "Telefon raqami noto'g'ri! Masalan: +998 90 123 45 67" });
        }

        const formattedDate = new Date().toLocaleString('uz-UZ', {
            timeZone: 'Asia/Tashkent',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });

        const messageText = [
            `🚗 <b>YANGI AVTOMOBIL BUYURTMASI</b>`,
            ``,
            `👤 <b>Ismi:</b> ${sanitizeText(firstName)}`,
            `👤 <b>Familiyasi:</b> ${sanitizeText(lastName)}`,
            `📞 <b>Telefon raqami:</b> ${sanitizeText(phone)}`,
            `🚘 <b>Mashina:</b> ${sanitizeText(carName)}`,
            `💰 <b>Narxi:</b> $${sanitizeText(carPrice)}`,
            `📅 <b>Buyurtma sanasi:</b> ${formattedDate}`
        ].join('\n');

        await axios.post(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
            chat_id: CHANNEL_ID,
            text: messageText,
            parse_mode: 'HTML'
        });

        res.json({ success: true, message: "Buyurtmangiz muvaffaqiyatli qabul qilindi!" });
    } catch (error) {
        console.error('Telegram buyurtma xatosi:', error.response?.data || error.message);
        res.status(500).json({ success: false, message: "Telegramga yuborishda xatolik yuz berdi." });
    }
});

app.post('/api/sell-car', upload.array('images', 6), async (req, res) => {
    try {
        const { brand, model, year, price, mileage, color, paintStatus, phone, transmission, fuel, location } = req.body;

        if (!brand || !model || !year || !price || !mileage || !color || !paintStatus || !phone) {
            return res.status(400).json({ success: false, message: "Barcha majburiy maydonlarni to'ldiring!" });
        }

        if (!validateUzPhone(phone)) {
            return res.status(400).json({ success: false, message: "Telefon raqami noto'g'ri!" });
        }

        const files = req.files || [];
        const imageUrls = files.map(f => `/uploads/${f.filename}`);

        const formattedDate = new Date().toLocaleString('uz-UZ', {
            timeZone: 'Asia/Tashkent',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });

        const captionText = [
            `📢 <b>YANGI MASHINA SOTUV E'LONI</b>`,
            ``,
            `🏷 <b>Marka va Model:</b> ${sanitizeText(brand)} ${sanitizeText(model)}`,
            `📅 <b>Yili:</b> ${sanitizeText(year)}`,
            `💰 <b>Narxi:</b> $${sanitizeText(price)}`,
            `🛣 <b>Yurgan masofasi:</b> ${Number(mileage).toLocaleString()} km`,
            `🎨 <b>Rangi:</b> ${sanitizeText(color)}`,
            `🖌 <b>Kraskasi:</b> ${sanitizeText(paintStatus)}`,
            `⚙️ <b>Uzatmalar qutisi:</b> ${sanitizeText(transmission || 'Avtomat')}`,
            `⛽ <b>Yoqilg'i turi:</b> ${sanitizeText(fuel || 'Benzin')}`,
            `📍 <b>Joylashuvi:</b> ${sanitizeText(location || 'Toshkent')}`,
            `📞 <b>Sotuvchi telefoni:</b> ${sanitizeText(phone)}`,
            `🕒 <b>Joylangan vaqt:</b> ${formattedDate}`
        ].join('\n');

        if (BOT_TOKEN && CHANNEL_ID) {
            if (files.length > 0) {
                const form = new FormData();
                form.append('chat_id', CHANNEL_ID);

                const media = files.map((file, idx) => {
                    const attachName = `photo_${idx}`;
                    form.append(attachName, fs.createReadStream(file.path));
                    const item = { type: 'photo', media: `attach://${attachName}` };
                    if (idx === 0) {
                        item.caption = captionText;
                        item.parse_mode = 'HTML';
                    }
                    return item;
                });

                form.append('media', JSON.stringify(media));
                await axios.post(`https://api.telegram.org/bot${BOT_TOKEN}/sendMediaGroup`, form, {
                    headers: form.getHeaders()
                });
            } else {
                await axios.post(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
                    chat_id: CHANNEL_ID,
                    text: captionText,
                    parse_mode: 'HTML'
                });
            }
        }

        res.json({ success: true, message: "Avtomobilingiz muvaffaqiyatli joylashtirildi!", images: imageUrls });
    } catch (error) {
        console.error('E\'lon yuborish xatosi:', error.response?.data || error.message);
        res.status(500).json({ success: false, message: "Server xatoligi yuz berdi." });
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`🚀 AVTOELON serveri http://localhost:${PORT} manzilida ishga tushdi!`);
});



document.getElementById("buyurtmaForm")
.addEventListener("submit", async function(e) {
    e.preventDefault();

    const malumot = {
        ism: document.getElementById("ism").value,
        familiya: document.getElementById("familiya").value,
        telefon: document.getElementById("telefon").value,
        mashina: document.getElementById("mashina").value
    };

    try {
        const javob = await fetch("/buyurtma", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(malumot)
        });

        const data = await javob.json();

        document.getElementById("natija").textContent =
            data.message;

        if (javob.ok) {
            this.reset();
        }

    } catch (error) {
        document.getElementById("natija").textContent =
            "Xatolik yuz berdi!";
    }
});




require("dotenv").config();

const express = require("express");
const app = express();

app.use(express.json());
app.use(express.static("public"));

app.post("/buyurtma", async (req, res) => {
    try {
        const { ism, familiya, telefon, mashina } = req.body;

        if (!ism || !familiya || !telefon || !mashina) {
            return res.status(400).json({
                message: "Barcha maydonlarni to‘ldiring!"
            });
        }

        const xabar = `
🚗 YANGI BUYURTMA!

👤 Ism: ${ism}
👤 Familiya: ${familiya}
📞 Telefon: ${telefon}
🚘 Mashina: ${mashina}
        `;

        const telegram = await fetch(
            `https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    chat_id: process.env.CHAT_ID,
                    text: xabar
                })
            }
        );

        const natija = await telegram.json();

        if (!natija.ok) {
            throw new Error("Telegram xabarni yubormadi");
        }

        res.json({
            message: "Buyurtmangiz Telegramga yuborildi!"
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Yuborishda xatolik yuz berdi!"
        });
    }
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Sayt ishga tushdi: http://localhost:3000");
});


BOT_TOKEN=BU_YERGA_YANGI_TOKEN
CHAT_ID=8554449942
CHAT_TOKEN=AAHAF_2bqYO7gwWRW0_jyebkYcova4akxH4