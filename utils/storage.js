const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const dataDir = path.join(__dirname, '../data');
const memoryCache = new Map();

const ensureDataDir = () => {
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }
};

const getFilePath = (collection) => path.join(dataDir, `${collection}.json`);

const readData = (collection) => {
    const file = getFilePath(collection);
    if (!fs.existsSync(file)) {
        memoryCache.set(collection, { mtimeMs: 0, data: [] });
        return [];
    }
    try {
        const stat = fs.statSync(file);
        const cached = memoryCache.get(collection);
        if (cached && cached.mtimeMs === stat.mtimeMs) {
            return [...cached.data];
        }
        const content = fs.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(content || '[]');
        const result = Array.isArray(parsed) ? parsed : [];
        memoryCache.set(collection, { mtimeMs: stat.mtimeMs, data: result });
        return [...result];
    } catch (err) {
        console.error(`Error reading ${collection}.json:`, err.message);
        return [];
    }
};

const writeData = (collection, data) => {
    ensureDataDir();
    const file = getFilePath(collection);
    const list = Array.isArray(data) ? data : [];
    fs.writeFileSync(file, JSON.stringify(list), 'utf-8');
    try {
        const stat = fs.statSync(file);
        memoryCache.set(collection, { mtimeMs: stat.mtimeMs, data: list });
    } catch (err) {
        memoryCache.set(collection, { mtimeMs: Date.now(), data: list });
    }
};

const isDbConnected = () => {
    return Boolean(mongoose.connection && mongoose.connection.readyState === 1);
};

module.exports = {
    isDbConnected,
    readData,
    writeData
};
