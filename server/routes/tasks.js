import { Router } from 'express';
import { calendar } from '../controllers/calendar.js';
import { validateTask } from '../validators/tasks.js';
import { createTask, listTasks, taskStats, getTask, updateTask, deleteTask, notFound, notificationTasks } from '../controllers/tasks.js';

export const taskRouter = Router();
taskRouter.param('id', (req, res, next, id) => /^[a-f0-9]{24}$/i.test(id) ? next() : notFound(res));
taskRouter.route('/').get(listTasks).post(validateTask, createTask);
taskRouter.get('/stats', taskStats);
taskRouter.get('/calendar', calendar);
taskRouter.get('/notifications', notificationTasks);
taskRouter.route('/:id').get(getTask).patch(validateTask, updateTask).delete(deleteTask);
