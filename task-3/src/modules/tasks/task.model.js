import mongoose from 'mongoose';

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

const taskSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: null,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'TODO',
      required: true,
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'MEDIUM',
      required: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        delete ret._id;
        return ret;
      },
    },
  },
);

taskSchema.index({ ownerId: 1, createdAt: -1 }, { name: 'idx_tasks_owner_created_at' });
taskSchema.index({ status: 1, priority: 1 }, { name: 'idx_tasks_status_priority' });
taskSchema.index({ dueDate: 1 }, { name: 'idx_tasks_due_date' });

export const TaskModel =
  mongoose.models.Task ?? mongoose.model('Task', taskSchema);
