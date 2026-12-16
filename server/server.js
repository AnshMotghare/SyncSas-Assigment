import { once } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { readConfig } from './config/env.js';
import { User } from './models/User.js';
import { Task } from './models/Task.js';
import { Project } from './models/Project.js';
import { TaskRequest } from './models/TaskRequest.js';

const { port, mongoUri, clientOrigin, jwtSecret, production } = readConfig(process.env);
if (!jwtSecret) throw new Error('JWT_SECRET is required');
const app = createApp({ clientOrigin, jwtSecret, production, isReady: () => mongoose.connection.readyState === 1 });

try {
  await mongoose.connect(mongoUri);
  await User.createIndexes();
  await Task.createIndexes();
  await Project.createIndexes();
  await TaskRequest.createIndexes();
  await once(app.listen(port), 'listening');
  console.log(`Sprout listening on port ${port}`);
} catch {
  console.error('Sprout startup failed. Check MongoDB connectivity and PORT availability.');
  process.exitCode = 1;
  await mongoose.disconnect();
}
