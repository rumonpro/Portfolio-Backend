const express = require('express');
const router = express.Router();
const { loginUser, getCurrentAdmin, setupSuperAdmin } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

router.post('/login', loginUser);
router.get('/me', protect, getCurrentAdmin);
router.post('/setup', setupSuperAdmin);

module.exports = router;
