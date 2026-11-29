import { taskService as defaultService } from './task.service.js';

export class TaskController {
  constructor(service = defaultService) {
    this.service = service;
  }

  list = async (req, res) => {
    const result = await this.service.listTasks(req.query, req.user);
    res.status(200).json(result);
  };

  getById = async (req, res) => {
    const task = await this.service.getTaskById(req.params.id, req.user);
    res.status(200).json({ data: task });
  };

  create = async (req, res) => {
    const task = await this.service.createTask(req.body, req.user);
    res
      .status(201)
      .location(`/api/v1/tasks/${task.id}`)
      .json({ data: task });
  };

  update = async (req, res) => {
    const task = await this.service.updateTask(req.params.id, req.body, req.user);
    res.status(200).json({ data: task });
  };

  remove = async (req, res) => {
    await this.service.deleteTask(req.params.id, req.user);
    res.status(204).send();
  };
}

export const taskController = new TaskController();
