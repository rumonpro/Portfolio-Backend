const mongoose = require('mongoose');
const Category = require('../models/Category');
const Project = require('../models/Project');
const { isDbConnected, readData, writeData } = require('../utils/storage');
const { getLastDbError } = require('../db');

const normalizeSubCategories = (value) => {
    let raw = [];
    if (Array.isArray(value)) {
        raw = value;
    } else if (typeof value === 'string') {
        raw = value.split(',');
    }

    const seen = new Set();
    const cleaned = [];
    for (const item of raw) {
        const trimmed = String(item ?? '').trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            cleaned.push(trimmed);
        }
    }
    return cleaned;
};

const cascadeCategoryRename = async (oldName, newName) => {
    if (!oldName || !newName || oldName === newName) return;
    if (isDbConnected()) {
        await Project.updateMany({ category: oldName }, { $set: { category: newName } });
        return;
    }
    const projects = readData('projects');
    let changed = false;
    const updated = projects.map((p) => {
        if (p.category === oldName) {
            changed = true;
            return { ...p, category: newName };
        }
        return p;
    });
    if (changed) {
        writeData('projects', updated);
    }
};

const cascadeSubCategoryRename = async (categoryName, oldSub, newSub) => {
    if (!categoryName || !oldSub || !newSub || oldSub === newSub) return;
    if (isDbConnected()) {
        await Project.updateMany(
            { category: categoryName, subCategory: oldSub },
            { $set: { subCategory: newSub } }
        );
        return;
    }
    const projects = readData('projects');
    let changed = false;
    const updated = projects.map((p) => {
        if (p.category === categoryName && p.subCategory === oldSub) {
            changed = true;
            return { ...p, subCategory: newSub };
        }
        return p;
    });
    if (changed) {
        writeData('projects', updated);
    }
};

// GET /api/categories
exports.getCategories = async (req, res) => {
    try {
        if (isDbConnected()) {
            const categories = await Category.find().sort({ createdAt: 1 }).lean();
            return res.json(categories);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable.',
                dbError: getLastDbError()
            });
        }

        const categories = readData('categories').sort(
            (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
        );
        return res.json(categories);
    } catch (err) {
        return res.status(500).json({ message: err.message || 'Failed to load categories' });
    }
};

// POST /api/categories
exports.createCategory = async (req, res) => {
    try {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (!name) {
            return res.status(400).json({ message: 'Category name is required' });
        }

        const subCategories = normalizeSubCategories(req.body?.subCategories);

        if (isDbConnected()) {
            const existing = await Category.findOne({
                name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
            });
            if (existing) {
                return res.status(409).json({ message: 'Category already exists' });
            }

            const created = await Category.create({ name, subCategories });
            return res.status(201).json(created);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Cannot create category right now.',
                dbError: getLastDbError()
            });
        }

        const categories = readData('categories');
        const dup = categories.some((c) => String(c.name || '').toLowerCase() === name.toLowerCase());
        if (dup) {
            return res.status(409).json({ message: 'Category already exists' });
        }

        const newCategory = {
            _id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name,
            subCategories,
            createdAt: new Date().toISOString()
        };

        categories.push(newCategory);
        writeData('categories', categories);
        return res.status(201).json(newCategory);
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ message: 'Category already exists' });
        }
        return res.status(400).json({ message: err.message || 'Failed to create category' });
    }
};

// PUT /api/categories/:id
exports.updateCategory = async (req, res) => {
    try {
        const id = req.params.id;
        const hasName = req.body?.name !== undefined;
        const name = hasName && typeof req.body.name === 'string' ? req.body.name.trim() : undefined;
        const hasSubs = req.body?.subCategories !== undefined;
        const subCategories = hasSubs ? normalizeSubCategories(req.body.subCategories) : undefined;

        if (hasName && !name) {
            return res.status(400).json({ message: 'Category name cannot be empty' });
        }

        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(404).json({ message: 'Category not found' });
            }

            const existing = await Category.findById(id);
            if (!existing) {
                return res.status(404).json({ message: 'Category not found' });
            }

            if (name && name.toLowerCase() !== existing.name.toLowerCase()) {
                const dup = await Category.findOne({
                    _id: { $ne: id },
                    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
                });
                if (dup) {
                    return res.status(409).json({ message: 'Another category with this name already exists' });
                }
            }

            const oldName = existing.name;
            if (name !== undefined) existing.name = name;
            if (subCategories !== undefined) existing.subCategories = subCategories;
            const updated = await existing.save();

            if (name && oldName !== name) {
                await cascadeCategoryRename(oldName, name);
            }

            return res.json(updated);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Cannot update category right now.',
                dbError: getLastDbError()
            });
        }

        const categories = readData('categories');
        const index = categories.findIndex((c) => String(c._id) === String(id));
        if (index === -1) {
            return res.status(404).json({ message: 'Category not found' });
        }

        const oldName = categories[index].name;
        if (name && name.toLowerCase() !== String(oldName || '').toLowerCase()) {
            const dup = categories.some(
                (c, i) => i !== index && String(c.name || '').toLowerCase() === name.toLowerCase()
            );
            if (dup) {
                return res.status(409).json({ message: 'Another category with this name already exists' });
            }
        }

        const updated = {
            ...categories[index],
            ...(name !== undefined ? { name } : {}),
            ...(subCategories !== undefined ? { subCategories } : {}),
            updatedAt: new Date().toISOString()
        };

        categories[index] = updated;
        writeData('categories', categories);

        if (name && oldName !== name) {
            await cascadeCategoryRename(oldName, name);
        }

        return res.json(updated);
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ message: 'Category already exists' });
        }
        return res.status(400).json({ message: err.message || 'Failed to update category' });
    }
};

// DELETE /api/categories/:id
exports.deleteCategory = async (req, res) => {
    try {
        const id = req.params.id;

        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(404).json({ message: 'Category not found' });
            }
            const deleted = await Category.findByIdAndDelete(id);
            if (!deleted) {
                return res.status(404).json({ message: 'Category not found' });
            }
            return res.json({ message: 'Category deleted' });
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable. Cannot delete category right now.',
                dbError: getLastDbError()
            });
        }

        let categories = readData('categories');
        const initialLength = categories.length;
        categories = categories.filter((c) => String(c._id) !== String(id));
        if (categories.length === initialLength) {
            return res.status(404).json({ message: 'Category not found' });
        }

        writeData('categories', categories);
        return res.json({ message: 'Category deleted' });
    } catch (err) {
        return res.status(500).json({ message: err.message || 'Failed to delete category' });
    }
};

// POST /api/categories/:id/subcategories  { name }
exports.addSubCategory = async (req, res) => {
    try {
        const id = req.params.id;
        const subName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (!subName) {
            return res.status(400).json({ message: 'Subcategory name is required' });
        }

        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(404).json({ message: 'Category not found' });
            }
            const cat = await Category.findById(id);
            if (!cat) return res.status(404).json({ message: 'Category not found' });

            const exists = (cat.subCategories || []).some((s) => s.toLowerCase() === subName.toLowerCase());
            if (exists) {
                return res.status(409).json({ message: 'Subcategory already exists in this category' });
            }

            cat.subCategories.push(subName);
            const updated = await cat.save();
            return res.status(201).json(updated);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable.',
                dbError: getLastDbError()
            });
        }

        const categories = readData('categories');
        const index = categories.findIndex((c) => String(c._id) === String(id));
        if (index === -1) return res.status(404).json({ message: 'Category not found' });

        const subs = Array.isArray(categories[index].subCategories) ? [...categories[index].subCategories] : [];
        if (subs.some((s) => s.toLowerCase() === subName.toLowerCase())) {
            return res.status(409).json({ message: 'Subcategory already exists in this category' });
        }

        subs.push(subName);
        categories[index] = { ...categories[index], subCategories: subs, updatedAt: new Date().toISOString() };
        writeData('categories', categories);
        return res.status(201).json(categories[index]);
    } catch (err) {
        return res.status(400).json({ message: err.message || 'Failed to add subcategory' });
    }
};

// PUT /api/categories/:id/subcategories  { oldName, newName }
exports.renameSubCategory = async (req, res) => {
    try {
        const id = req.params.id;
        const oldName = typeof req.body?.oldName === 'string' ? req.body.oldName.trim() : '';
        const newName = typeof req.body?.newName === 'string' ? req.body.newName.trim() : '';
        if (!oldName || !newName) {
            return res.status(400).json({ message: 'Both oldName and newName are required' });
        }

        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Category not found' });
            const cat = await Category.findById(id);
            if (!cat) return res.status(404).json({ message: 'Category not found' });

            const subIdx = cat.subCategories.findIndex((s) => s.toLowerCase() === oldName.toLowerCase());
            if (subIdx === -1) return res.status(404).json({ message: 'Subcategory not found' });

            const dup = cat.subCategories.some((s, i) => i !== subIdx && s.toLowerCase() === newName.toLowerCase());
            if (dup) return res.status(409).json({ message: 'Subcategory with that name already exists' });

            const exactOld = cat.subCategories[subIdx];
            cat.subCategories[subIdx] = newName;
            const updated = await cat.save();
            await cascadeSubCategoryRename(cat.name, exactOld, newName);
            return res.json(updated);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable.',
                dbError: getLastDbError()
            });
        }

        const categories = readData('categories');
        const index = categories.findIndex((c) => String(c._id) === String(id));
        if (index === -1) return res.status(404).json({ message: 'Category not found' });

        const subs = Array.isArray(categories[index].subCategories) ? [...categories[index].subCategories] : [];
        const subIdx = subs.findIndex((s) => s.toLowerCase() === oldName.toLowerCase());
        if (subIdx === -1) return res.status(404).json({ message: 'Subcategory not found' });

        const dup = subs.some((s, i) => i !== subIdx && s.toLowerCase() === newName.toLowerCase());
        if (dup) return res.status(409).json({ message: 'Subcategory with that name already exists' });

        const exactOld = subs[subIdx];
        subs[subIdx] = newName;
        categories[index] = { ...categories[index], subCategories: subs, updatedAt: new Date().toISOString() };
        writeData('categories', categories);
        await cascadeSubCategoryRename(categories[index].name, exactOld, newName);
        return res.json(categories[index]);
    } catch (err) {
        return res.status(400).json({ message: err.message || 'Failed to rename subcategory' });
    }
};

// DELETE /api/categories/:id/subcategories  { name }
exports.deleteSubCategory = async (req, res) => {
    try {
        const id = req.params.id;
        const subName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (!subName) {
            return res.status(400).json({ message: 'Subcategory name is required' });
        }

        if (isDbConnected()) {
            if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Category not found' });
            const cat = await Category.findById(id);
            if (!cat) return res.status(404).json({ message: 'Category not found' });

            const before = cat.subCategories.length;
            cat.subCategories = cat.subCategories.filter((s) => s.toLowerCase() !== subName.toLowerCase());
            if (cat.subCategories.length === before) {
                return res.status(404).json({ message: 'Subcategory not found' });
            }
            const updated = await cat.save();
            return res.json(updated);
        }

        if (process.env.VERCEL) {
            return res.status(503).json({
                message: 'Database connection unavailable.',
                dbError: getLastDbError()
            });
        }

        const categories = readData('categories');
        const index = categories.findIndex((c) => String(c._id) === String(id));
        if (index === -1) return res.status(404).json({ message: 'Category not found' });

        const subs = Array.isArray(categories[index].subCategories) ? categories[index].subCategories : [];
        const filtered = subs.filter((s) => s.toLowerCase() !== subName.toLowerCase());
        if (filtered.length === subs.length) {
            return res.status(404).json({ message: 'Subcategory not found' });
        }

        categories[index] = { ...categories[index], subCategories: filtered, updatedAt: new Date().toISOString() };
        writeData('categories', categories);
        return res.json(categories[index]);
    } catch (err) {
        return res.status(400).json({ message: err.message || 'Failed to delete subcategory' });
    }
};
