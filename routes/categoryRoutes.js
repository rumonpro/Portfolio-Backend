const express = require('express');
const router = express.Router();
const {
    getCategories,
    createCategory,
    updateCategory,
    deleteCategory,
    addSubCategory,
    renameSubCategory,
    deleteSubCategory
} = require('../controllers/categoryController');
const { protect } = require('../middleware/authMiddleware');

router.get('/', getCategories);
router.post('/', protect, createCategory);
router.put('/:id', protect, updateCategory);
router.delete('/:id', protect, deleteCategory);

router.post('/:id/subcategories', protect, addSubCategory);
router.put('/:id/subcategories', protect, renameSubCategory);
router.delete('/:id/subcategories', protect, deleteSubCategory);

module.exports = router;
