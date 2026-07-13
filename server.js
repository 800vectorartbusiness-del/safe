// ========= IMPORTS =========
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const multer = require('multer');
require('dotenv').config();   // ✅ .env load karega

// ========= INIT =========
const app = express();
const PORT = process.env.PORT || 5000;

// ========= MIDDLEWARE =========
app.use(cors());
app.use(express.json());

// ========= CLOUDINARY CONFIG (.env se) =========
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// ========= MULTER + CLOUDINARY STORAGE =========
const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'sos_evidence',
        allowed_formats: ['jpg', 'jpeg', 'png', 'mp4'],
        public_id: (req, file) => Date.now() + '-' + file.originalname
    }
});

const upload = multer({ storage: storage });

// ========= HTTP + SOCKET =========
const server = http.createServer(app);

const io = new Server(server, {
    cors: { origin: "*" }
});

// ========= SOCKET CONNECTION =========
io.on('connection', (socket) => {
    console.log("🟢 User connected:", socket.id);

    socket.on('disconnect', () => {
        console.log("🔴 User disconnected:", socket.id);
    });
});

// ========= MONGODB CONNECT (.env se) =========
mongoose.connect(process.env.MONGO_URI)
.then(() => console.log('✅ MongoDB Atlas Connected'))
.catch(err => console.error('❌ Error:', err));

// ========= SCHEMA =========
const mediaSchema = new mongoose.Schema({
    filename: String,
    cloudinary_url: String,
    lat: String,
    lng: String,
    uploadedAt: {
        type: Date,
        default: Date.now
    }
});

const Media = mongoose.model('Media', mediaSchema);

// ========= ROUTES =========

app.get("/", (req, res) => {
    res.send("🚀 Safe Kids Fast Server Running Successfully");
});

// 🔥 UPLOAD API (CLOUDINARY)
app.post('/upload', upload.array('files'), async (req, res) => {
    try {
        const files = req.files;
        const { lat, lng } = req.body;

        if (!files || files.length === 0) {
            return res.status(400).json({ error: "No files uploaded" });
        }

        console.log("📍 LOCATION RECEIVED:", lat, lng);

        // 📸 Cloudinary URLs
        const fileUrls = files.map(f => f.path);

        // 💾 SAVE TO MONGODB
        for (let file of files) {
            await Media.create({
                filename: file.filename,
                cloudinary_url: file.path,
                lat,
                lng
            });
        }

        // 🔥 REALTIME SEND
        io.emit('receive-media', {
            files: fileUrls,
            location: { lat, lng }
        });

        console.log("🔥 Sent realtime");

        res.json({
            success: true,
            files: fileUrls,
            location: { lat, lng }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Upload failed" });
    }
});

// 🔥 GET ALL UPLOADS
app.get('/media', async (req, res) => {
    try {
        const media = await Media.find().sort({ uploadedAt: -1 });

        const updated = media.map(item => ({
            ...item._doc,
            url: item.cloudinary_url
        }));

        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: 'Fetch failed' });
    }
});

// ========= SERVER START =========
server.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
});