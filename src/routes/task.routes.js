const express = require('express');
const taskController = require('../controllers/task.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { INTERNAL_ROLES, STAFF_ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  createTaskSchema,
  updateTaskSchema,
  addTaskCommentSchema,
} = require('../validators/delivery.validator');

const router = express.Router();

router.use(authenticate);
router.get('/', authorize(...STAFF_ROLES), validate({ query: paginationQuerySchema }), taskController.listTasks);
router.get('/:id', authorize(...STAFF_ROLES), validate({ params: idParamSchema }), taskController.getTask);
router.post('/', authorize(...INTERNAL_ROLES), validate(createTaskSchema), taskController.createTask);
router.patch('/:id', authorize(...STAFF_ROLES), validate(updateTaskSchema), taskController.updateTask);
router.delete('/:id', authorize(...INTERNAL_ROLES), validate({ params: idParamSchema }), taskController.deleteTask);
router.post('/:id/comments', authorize(...STAFF_ROLES), validate(addTaskCommentSchema), taskController.addTaskComment);

module.exports = router;
