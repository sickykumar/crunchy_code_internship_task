import { TaskModel } from './task.model.js';
import { UserModel } from '../users/user.model.js';

function formatTask(doc) {
  return doc.toJSON();
}

export class TaskRepository {
  async findMany(query, ownerId) {
    const filter = {};
    if (ownerId) filter.ownerId = ownerId;
    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;

    const skip = (query.page - 1) * query.limit;
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [docs, total] = await Promise.all([
      TaskModel.find(filter)
        .sort({ [query.sortBy]: sortDir })
        .skip(skip)
        .limit(query.limit)
        .exec(),
      TaskModel.countDocuments(filter).exec(),
    ]);

    return { items: docs.map(formatTask), total };
  }

  async countByOwner(ownerId) {
    return TaskModel.countDocuments({ ownerId }).exec();
  }

  async getUserPlan(ownerId) {
    const user = await UserModel.findById(ownerId).select('plan').exec();
    return user?.plan ?? 'FREE';
  }

  async findById(id) {
    const doc = await TaskModel.findById(id).exec();
    return doc ? formatTask(doc) : null;
  }

  async create(data, ownerId) {
    const doc = await TaskModel.create({
      ownerId,
      title: data.title,
      description: data.description ?? null,
      status: data.status,
      priority: data.priority,
      dueDate: data.dueDate ?? null,
    });
    return formatTask(doc);
  }

  async updateById(id, data) {
    const doc = await TaskModel.findByIdAndUpdate(
      id,
      { $set: data },
      { new: true, runValidators: true },
    ).exec();
    return doc ? formatTask(doc) : null;
  }

  async deleteById(id) {
    const result = await TaskModel.deleteOne({ _id: id }).exec();
    return result.deletedCount > 0;
  }
}

export const taskRepository = new TaskRepository();
