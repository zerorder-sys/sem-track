import { Announcement, Notification } from "@/models";
import type { Actor } from "@/types/session";
import type { Filters } from "@/lib/validation";
import { id } from "@/lib/validation";
import { requireValue } from "@/lib/errors";
import { Types, type PipelineStage } from "mongoose";

function audience(actor: Actor) {
  const now = new Date();
  return {
    isActive: true,
    publishedAt: { $lte: now },
    $and: [
      { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
      ...(["departmentId", "batchId", "classId"] as const).map((k) => ({
        [`audience.${k}`]: { $in: actor[k] ? [null, new Types.ObjectId(actor[k]!)] : [null] },
      })),
    ],
  };
}
export async function notices(actor: Actor, f: Filters, center = false) {
  const userId = new Types.ObjectId(actor.id);
  const pipeline: PipelineStage[] = [
    { $match: audience(actor) },
    {
      $lookup: {
        from: Notification.collection.name,
        localField: "_id",
        foreignField: "announcementId",
        pipeline: [{ $match: { userId, isRead: true } }, { $project: { _id: 1 } }],
        as: "receipt",
      },
    },
    {
      $project: {
        id: { $toString: "$_id" },
        title: 1,
        message: "$content",
        priority: 1,
        date: "$publishedAt",
        type: { $literal: "ANNOUNCEMENT" },
        isRead: { $gt: [{ $size: "$receipt" }, 0] },
      },
    },
  ];
  if (center)
    pipeline.push({
      $unionWith: {
        coll: Notification.collection.name,
        pipeline: [
          { $match: { userId, announcementId: null } },
          {
            $project: {
              id: { $toString: "$_id" },
              title: 1,
              message: 1,
              type: 1,
              isRead: 1,
              priority: { $literal: "NORMAL" },
              date: "$createdAt",
            },
          },
        ],
      },
    });
  pipeline.push({
    $facet: {
      items: [{ $sort: { date: -1, _id: -1 } }, { $skip: (f.page - 1) * f.limit }, { $limit: f.limit }],
      counts: [{ $group: { _id: null, total: { $sum: 1 }, unread: { $sum: { $cond: ["$isRead", 0, 1] } } } }],
    },
  });
  type Notice = {
    id: string;
    title: string;
    message: string;
    priority: string;
    date: Date;
    type: string;
    isRead: boolean;
  };
  const [result] = await Announcement.aggregate<{
    items: Notice[];
    counts: { total: number; unread: number }[];
  }>(pipeline);
  return {
    items: result.items,
    total: result.counts[0]?.total ?? 0,
    page: f.page,
    limit: f.limit,
    unread: result.counts[0]?.unread ?? 0,
  };
}
export async function markRead(actor: Actor, key: string, announcement: boolean) {
  if (announcement) {
    const a = requireValue(await Announcement.findOne({ _id: id.parse(key), ...audience(actor) }).lean());
    await Notification.updateOne(
      { userId: actor.id, announcementId: a._id },
      {
        $set: { isRead: true },
        $setOnInsert: { title: a.title, message: "Announcement read", type: "ANNOUNCEMENT" },
      },
      { upsert: true },
    );
  } else
    requireValue(
      await Notification.findOneAndUpdate(
        { _id: id.parse(key), userId: actor.id, announcementId: null },
        { isRead: true },
      ),
    );
  return { read: true };
}
