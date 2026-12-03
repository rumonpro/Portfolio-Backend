const mongoose = require('mongoose');
require('dotenv').config();

// Disable command buffering so offline fallback returns immediately instead of hanging
mongoose.set('bufferCommands', false);

let connectionPromise = null;
let lastAttemptFailedAt = 0;
let lastErrorMessage = null;
let lastServerDetails = null;
const RETRY_COOLDOWN_MS = process.env.VERCEL ? 3000 : 120000;

const getCleanMongoUri = () => {
    const raw = process.env.MONGO_URI;
    if (!raw || typeof raw !== 'string') return '';
    return raw.trim().replace(/^["']|["']$/g, '');
};

const getMongoHost = () => {
    const uri = getCleanMongoUri();
    if (!uri) return null;
    try {
        const normalized = uri
            .replace(/^mongodb\+srv:\/\//i, 'https://')
            .replace(/^mongodb:\/\//i, 'http://');
        return new URL(normalized).hostname || null;
    } catch (_) {
        return null;
    }
};

const extractServerDetails = (error) => {
    try {
        const servers = error?.reason?.servers;
        if (!servers || typeof servers.values !== 'function') return null;
        const details = [];
        for (const desc of servers.values()) {
            const errMsg = desc?.error?.message || desc?.error?.code;
            if (errMsg && !details.includes(errMsg)) {
                details.push(errMsg);
            }
        }
        return details.length ? details.slice(0, 2).join('; ') : (error?.reason?.type || null);
    } catch (_) {
        return null;
    }
};

const connectDB = async ({ force = false } = {}) => {
    const uri = getCleanMongoUri();
    if (!uri) {
        lastErrorMessage = 'MONGO_URI is not defined';
        lastServerDetails = null;
        return false;
    }

    if (mongoose.connection.readyState === 1) {
        return true;
    }

    if (!force && lastAttemptFailedAt && Date.now() - lastAttemptFailedAt < RETRY_COOLDOWN_MS) {
        return false;
    }

    if (!connectionPromise) {
        const timeoutMs = process.env.VERCEL ? 8000 : 1000;
        connectionPromise = mongoose.connect(uri, {
            serverSelectionTimeoutMS: timeoutMs,
            connectTimeoutMS: timeoutMs,
            socketTimeoutMS: 20000,
            maxPoolSize: 10,
            family: 4
        })
            .then((conn) => {
                lastAttemptFailedAt = 0;
                lastErrorMessage = null;
                lastServerDetails = null;
                console.log(`MongoDB Connected: ${conn.connection.host}`);
                return true;
            })
            .catch((error) => {
                lastAttemptFailedAt = Date.now();
                lastErrorMessage = error.message;
                lastServerDetails = extractServerDetails(error);
                console.error(`MongoDB Connection Error: ${error.message}`);
                return false;
            })
            .finally(() => {
                connectionPromise = null;
            });
    }

    return connectionPromise;
};

const getLastDbError = () => lastErrorMessage;
const getLastDbDetails = () => lastServerDetails;

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.getLastDbError = getLastDbError;
module.exports.getLastDbDetails = getLastDbDetails;
module.exports.getMongoHost = getMongoHost;
