const mongoose = require('mongoose');
const Project = require('../models/Project');
const { isDbConnected, readData, writeData } = require('../utils/storage');
const { getLastDbError } = require('../db');

const normalizeTechStack = (value) => {
    if (Array.isArray(value)) {
        return value.map((item) => String(item).trim()).filter(Boolean);
    }
    if (typeof value === 'string') {
        return value.split(',').map((item) => item.trim()).filter(Boolean);
    }
    return [];
};

const buildProjectPayload = (body = {}, isUpdate = false) => {
    const payload = {};

    if (!isUpdate || body.name !== undefined) {
        payload.name = typeof body.name === 'string' ? body.name.trim() : '';
    }
    if (!isUpdate || body.description !== undefined) {
        payload.description = typeof body.description === 'string' ? body.description.trim() : '';
    }
    if (!isUpdate || body.techStack !== undefined) {
        payload.techStack = normalizeTechStack(body.techStack);
    }
    if (!isUpdate || body.liveLink !== undefined) {
        payload.liveLink = typeof body.liveLink === 'string' ? body.liveLink.trim() : '';
    }
    if (!isUpdate || body.githubLink !== undefined) {
        payload.githubLink = typeof body.githubLink === 'string' ? body.githubLink.trim() : '';
    }
    if (!isUpdate || body.image !== undefined) {
        payload.image = typeof body.image === 'string' ? body.image.trim() : '';
    }
    if (!isUpdate || body.category !== undefined) {
        const cleanCategory = typeof body.category === 'string' ? body.category.trim() : '';
        payload.category = cleanCategory || 'General';
    }
    if (!isUpdate || body.subCategory !== undefined) {
        payload.subCategory = typeof body.subCategory === 'string' ? body.subCategory.trim() : '';
    }

    return payload;
};

exports.getProjects = async (req, res) => {
    try {
        if (isDbConnected()) {
            const projects = await Project.find().sort({ createdAt: -1 }).lean();
            return res.json(projects);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Please verify MongoDB Atlas connection and network access.',
                dbError: getLastDbError()
            });
        }

        const projects = readData('projects').sort(
            (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
        );
        return res.json(projects);
    } catch (err) {
        return res.status(500).json({ message: err.message || 'Failed to load projects' });
    }
};

exports.getProjectById = async (req, res) => {
    try {
        const id = req.params.id;
        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(404).json({ message: 'Project not found' });
            }
            const project = await Project.findById(id);
            if (!project) {
                return res.status(404).json({ message: 'Project not found' });
            }
            return res.json(project);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable.',
                dbError: getLastDbError()
            });
        }

        const projects = readData('projects');
        const project = projects.find((p) => String(p._id) === String(id));
        if (!project) {
            return res.status(404).json({ message: 'Project not found' });
        }
        return res.json(project);
    } catch (err) {
        return res.status(500).json({ message: err.message || 'Failed to load project' });
    }
};

exports.createProject = async (req, res) => {
    try {
        const payload = buildProjectPayload(req.body, false);
        if (!payload.name || !payload.description) {
            return res.status(400).json({ message: 'Project name and description are required' });
        }

        if (isDbConnected()) {
            const project = new Project(payload);
            const newProject = await project.save();
            return res.status(201).json(newProject);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Cannot save project right now.',
                dbError: getLastDbError()
            });
        }

        const projects = readData('projects');
        const newProject = {
            _id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            ...payload,
            createdAt: new Date().toISOString()
        };

        projects.unshift(newProject);
        writeData('projects', projects);
        return res.status(201).json(newProject);
    } catch (err) {
        return res.status(400).json({ message: err.message || 'Failed to create project' });
    }
};

exports.updateProject = async (req, res) => {
    try {
        const id = req.params.id;
        const payload = buildProjectPayload(req.body, true);

        if (payload.name !== undefined && !payload.name) {
            return res.status(400).json({ message: 'Project name cannot be empty' });
        }
        if (payload.description !== undefined && !payload.description) {
            return res.status(400).json({ message: 'Project description cannot be empty' });
        }

        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(404).json({ message: 'Project not found' });
            }
            const updatedProject = await Project.findByIdAndUpdate(
                id,
                { $set: payload },
                { returnDocument: 'after', runValidators: true }
            );
            if (!updatedProject) {
                return res.status(404).json({ message: 'Project not found' });
            }
            return res.json(updatedProject);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Cannot update project right now.',
                dbError: getLastDbError()
            });
        }

        const projects = readData('projects');
        const index = projects.findIndex((p) => String(p._id) === String(id));
        if (index === -1) {
            return res.status(404).json({ message: 'Project not found' });
        }

        const updated = {
            ...projects[index],
            ...payload,
            updatedAt: new Date().toISOString()
        };
        projects[index] = updated;
        writeData('projects', projects);
        return res.json(updated);
    } catch (err) {
        return res.status(400).json({ message: err.message || 'Failed to update project' });
    }
};

exports.deleteProject = async (req, res) => {
    try {
        const id = req.params.id;
        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(404).json({ message: 'Project not found' });
            }
            const deleted = await Project.findByIdAndDelete(id);
            if (!deleted) {
                return res.status(404).json({ message: 'Project not found' });
            }
            return res.json({ message: 'Project deleted' });
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Cannot delete project right now.',
                dbError: getLastDbError()
            });
        }

        let projects = readData('projects');
        const initialLength = projects.length;
        projects = projects.filter((p) => String(p._id) !== String(id));
        if (projects.length === initialLength) {
            return res.status(404).json({ message: 'Project not found' });
        }
        writeData('projects', projects);
        return res.json({ message: 'Project deleted' });
    } catch (err) {
        return res.status(500).json({ message: err.message || 'Failed to delete project' });
    }
};
