const User = require('../models/User');
const jwt = require('jsonwebtoken');
const { isDbConnected } = require('../utils/storage');

// Generate JWT
const generateToken = (payload) => {
    return jwt.sign(payload, process.env.JWT_SECRET || 'secret123', {
        expiresIn: '30d'
    });
};

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
    try {
        const { username, password } = req.body || {};

        if (!username || typeof username !== 'string' || !username.trim() || !password || typeof password !== 'string') {
            return res.status(400).json({ message: 'Username and password are required' });
        }

        const cleanUsername = username.trim();
        const defaultAdmin = (process.env.ADMIN_USERNAME || 'Admin').trim();
        const defaultPass = process.env.ADMIN_PASSWORD || 'mdrumonKhan21';

        // Check if matching configured admin credentials
        if (cleanUsername === defaultAdmin && password === defaultPass) {
            if (isDbConnected()) {
                try {
                    let user = await User.findOne({ username: defaultAdmin });
                    if (!user) {
                        user = await User.create({
                            username: defaultAdmin,
                            password: defaultPass,
                            role: 'superadmin'
                        });
                    }
                    return res.json({
                        _id: user._id,
                        username: user.username,
                        role: user.role,
                        token: generateToken({ id: user._id, username: user.username, role: user.role })
                    });
                } catch (dbErr) {
                    console.warn('DB sync warning in login:', dbErr.message);
                }
            }

            return res.json({
                _id: 'admin_master_id',
                username: defaultAdmin,
                role: 'superadmin',
                token: generateToken({ id: 'admin_master_id', username: defaultAdmin, role: 'superadmin' })
            });
        }

        // Otherwise check in MongoDB if connected
        if (isDbConnected()) {
            const user = await User.findOne({ username: cleanUsername });

            if (user && (await user.matchPassword(password))) {
                return res.json({
                    _id: user._id,
                    username: user.username,
                    role: user.role,
                    token: generateToken({ id: user._id, username: user.username, role: user.role })
                });
            }
        }

        return res.status(401).json({ message: 'Invalid username or password' });
    } catch (error) {
        return res.status(500).json({ message: error.message || 'Authentication error' });
    }
};

// @desc    Verify active JWT token
// @route   GET /api/auth/me
// @access  Private
const getCurrentAdmin = async (req, res) => {
    return res.json({
        authenticated: true,
        user: {
            id: req.user?.id || null,
            username: req.user?.username || 'Admin',
            role: req.user?.role || 'superadmin'
        }
    });
};

// @desc    Setup superadmin (One-time initialization in MongoDB)
// @route   POST /api/auth/setup
// @access  Public (Disabled once superadmin exists)
const setupSuperAdmin = async (req, res) => {
    try {
        const { username, password } = req.body || {};

        if (!username || typeof username !== 'string' || !username.trim()) {
            return res.status(400).json({ message: 'Username is required' });
        }
        if (!password || typeof password !== 'string' || password.length < 6) {
            return res.status(400).json({ message: 'Password must be at least 6 characters long' });
        }

        if (!isDbConnected()) {
            return res.status(503).json({ message: 'Database is not connected. Configure MongoDB before running setup.' });
        }

        const userExists = await User.findOne({ role: 'superadmin' });
        if (userExists) {
            return res.status(400).json({ message: 'Superadmin already exists' });
        }

        const user = await User.create({
            username: username.trim(),
            password,
            role: 'superadmin'
        });

        return res.status(201).json({
            message: 'Superadmin created successfully',
            username: user.username
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: 'Username already exists' });
        }
        return res.status(500).json({ message: error.message || 'Failed to create superadmin' });
    }
};

module.exports = {
    loginUser,
    getCurrentAdmin,
    setupSuperAdmin
};
