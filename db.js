const mongoose = require('mongoose');
require('dotenv').config();

// Disable command buffering so offline fallback returns immediately instead of hanging
mongoose.set('bufferCommands', false);

let connectionPromise = null;
let lastAttemptFailedAt = 0;
let lastErrorMessage = null;
const RETRY_COOLDOWN_MS = process.env.VERCEL ? 10000 : 120000;

const connectDB = async () => {
    if (!process.env.MONGO_URI) {
        lastErrorMessage = 'MONGO_URI is not defined';
        return false;
    }

    if (mongoose.connection.readyState === 1) {
        return true;
    }

    if (lastAttemptFailedAt && Date.now() - lastAttemptFailedAt < RETRY_COOLDOWN_MS) {
        return false;
    }

    if (!connectionPromise) {
        const timeoutMs = process.env.VERCEL ? 8000 : 1000;
        connectionPromise = mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: timeoutMs,
            connectTimeoutMS: timeoutMs
        })
            .then((conn) => {
                lastAttemptFailedAt = 0;
                lastErrorMessage = null;
                console.log(`MongoDB Connected: ${conn.connection.host}`);
                return true;
            })
            .catch((error) => {
                lastAttemptFailedAt = Date.now();
                lastErrorMessage = error.message;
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

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.getLastDbError = getLastDbError;
