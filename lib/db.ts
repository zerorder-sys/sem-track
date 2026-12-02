import mongoose from "mongoose";
import { environment } from "./env";

const shared = globalThis as typeof globalThis & { semtrackConnection?: Promise<typeof mongoose> };
export async function connect() {
  if (mongoose.connection.readyState === 1) return mongoose;
  shared.semtrackConnection ??= mongoose
    .connect(environment().MONGODB_URI, {
      maxPoolSize: 12,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 6500,
      autoIndex: false,
      bufferCommands: false,
    })
    .catch((error) => {
      shared.semtrackConnection = undefined;
      throw error;
    });
  const result = await shared.semtrackConnection;
  shared.semtrackConnection = undefined;
  return result;
}
export async function transaction<T>(fn: (session: mongoose.ClientSession) => Promise<T>) {
  await connect();
  return mongoose.connection.transaction(fn, { readPreference: "primary", writeConcern: { w: "majority" } });
}
