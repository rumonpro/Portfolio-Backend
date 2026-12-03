const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    techStack: { type: [String], default: [] },
    liveLink: { type: String, default: '', trim: true },
    githubLink: { type: String, default: '', trim: true },
    image: { type: String, default: '' },
    category: { type: String, default: 'General', trim: true },
    subCategory: { type: String, default: '', trim: true },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Project', projectSchema);
