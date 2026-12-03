const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const dataDir = path.join(__dirname, '../data');

const ensureDataDir = () => {
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }
};

const getFilePath = (collection) => path.join(dataDir, `${collection}.json`);

const readData = (collection) => {
    const file = getFilePath(collection);
    if (!fs.existsSync(file)) return [];
    try {
        const content = fs.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(content || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.error(`Error reading ${collection}.json:`, err.message);
        return [];
    }
};

const writeData = (collection, data) => {
    ensureDataDir();
    const file = getFilePath(collection);
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
};

const isDbConnected = () => {
    return Boolean(mongoose.connection && mongoose.connection.readyState === 1);
};

module.exports = {
    isDbConnected,
    readData,
    writeData
};
