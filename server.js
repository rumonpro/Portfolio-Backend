const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const multer = require('multer');
const { connectDB, getLastDbError, getLastDbDetails, getMongoHost } = require('./db');
require('dotenv').config();

const app = express();

// Kick off non-blocking DB connection on startup locally (Vercel awaits per request cleanly)
if (!process.env.VERCEL) {
    connectDB();
}

// Core Middleware
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));

// Helper for health payload (never leaks credentials)
const getHealthPayload = () => {
    const dbState = mongoose.connection.readyState;
    const states = {
        0: 'Disconnected',
        1: 'Connected',
        2: 'Connecting',
        3: 'Disconnecting'
    };
    const lastError = getLastDbError();
    const lastDetails = getLastDbDetails();
    return {
        api: 'running',
        mongoUriDefined: !!process.env.MONGO_URI,
        mongoHost: getMongoHost(),
        databaseState: states[dbState] || 'Unknown',
        storageMode: dbState === 1 ? 'mongodb' : (process.env.VERCEL ? 'unavailable' : 'local-json'),
        ...(dbState !== 1 && lastError ? { dbError: lastError } : {}),
        ...(dbState !== 1 && lastDetails ? { dbDetails: lastDetails } : {})
    };
};

// Health Endpoint (always probes live on Vercel so status is never stale)
app.get('/api/health', async (req, res) => {
    if (process.env.VERCEL) {
        await connectDB({ force: true });
    }
    res.json(getHealthPayload());
});

// Ensure DB connection is awaited before API requests on Vercel serverless cold starts
app.use('/api', async (req, res, next) => {
    if (process.env.VERCEL) {
        await connectDB();
    }
    next();
});

// API Routes
app.use('/api/projects', require('./routes/projectRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/upload', require('./routes/uploadRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/contact', require('./routes/contactRoutes'));

// Return JSON 404 for unknown API endpoints
app.use('/api', (req, res) => {
    res.status(404).json({ message: 'API endpoint not found' });
});

// Static uploads & local Frontend serving (non-Vercel local dev)
const uploadsDir = path.join(__dirname, 'uploads');
if (fs.existsSync(uploadsDir)) {
    app.use('/uploads', express.static(uploadsDir));
}

const frontendDir = path.join(__dirname, '../Frontend');
if (!process.env.VERCEL && fs.existsSync(frontendDir)) {
    app.use(express.static(frontendDir));
}

// Root API status route (used on Vercel and when Frontend is not colocated)
app.get('/', async (req, res) => {
    if (process.env.VERCEL) {
        await connectDB({ force: true });
    }
    res.json(getHealthPayload());
});

// Global JSON Error Handler (Multer, JSON parse errors, payload size, etc.)
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? 'Image is too large. Maximum allowed size is 10MB.'
            : err.message;
        return res.status(400).json({ message });
    }

    if (err.type === 'entity.too.large') {
        return res.status(413).json({ message: 'Request payload is too large (max 15MB).' });
    }

    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ message: 'Invalid JSON payload.' });
    }

    const status = err.status || err.statusCode || 500;
    return res.status(status).json({ message: err.message || 'Internal server error' });
});

const PORT = process.env.PORT || 5000;

if (!process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = app;
