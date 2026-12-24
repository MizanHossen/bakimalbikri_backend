import fs from 'fs';
import admin from 'firebase-admin';
import { pool } from '../database/connection.js';

let initialized = false;
let initAttempted = false;

/**
 * Lazily initialize Firebase Admin SDK using either FIREBASE_SERVICE_ACCOUNT_JSON
 * (raw JSON or base64) or FIREBASE_SERVICE_ACCOUNT_PATH / GOOGLE_APPLICATION_CREDENTIALS.
 * Returns true if Firebase Admin is ready, false otherwise.
 */
export function ensureFirebaseAdmin() {
  if (initialized) return true;
  if (initAttempted) return admin.apps.length > 0;
  initAttempted = true;

  try {
    if (admin.apps.length > 0) {
      initialized = true;
      return true;
    }

    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    const filePath =
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();

    let serviceAccount = null;

    if (rawJson) {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      serviceAccount = JSON.parse(jsonText);
    } else if (filePath && fs.existsSync(filePath)) {
      serviceAccount = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }

    if (!serviceAccount) {
      console.warn(
        '[FirebaseAdmin] No FIREBASE_SERVICE_ACCOUNT_JSON or service account file configured; Firestore sync & FCM push skipped.'
      );
      return false;
    }

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || undefined,
    });
    initialized = true;
    return true;
  } catch (err) {
    console.warn('[FirebaseAdmin] Initialization failed:', err.message);
    return false;
  }
}

export function getFirestoreDb() {
  if (!ensureFirebaseAdmin()) return null;
  return admin.firestore();
}

export async function syncChatThreadToFirestore(thread) {
  const db = getFirestoreDb();
  if (!db || !thread?.id) return;

  try {
    await db
      .collection('chat_threads')
      .doc(String(thread.id))
      .set(
        {
          id: String(thread.id),
          listingId: thread.listing_id ? String(thread.listing_id) : null,
          listingTitle: thread.listing_title || 'Material',
          buyerId: String(thread.buyer_id),
          sellerId: String(thread.seller_id),
          buyerName: thread.buyer_name || null,
          sellerName: thread.seller_name || null,
          participantIds: [String(thread.buyer_id), String(thread.seller_id)],
          lastMessage: thread.last_message || '',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  } catch (err) {
    console.warn('[FirebaseAdmin] syncChatThreadToFirestore failed:', err.message);
  }
}

export async function syncChatMessageToFirestore({
  thread,
  messageId,
  senderId,
  text,
}) {
  const db = getFirestoreDb();
  if (!db || !thread?.id || !messageId) return;

  try {
    const threadRef = db.collection('chat_threads').doc(String(thread.id));
    const msgRef = threadRef.collection('messages').doc(String(messageId));
    const now = admin.firestore.FieldValue.serverTimestamp();

    const batch = db.batch();
    batch.set(
      threadRef,
      {
        id: String(thread.id),
        listingId: thread.listing_id ? String(thread.listing_id) : null,
        listingTitle: thread.listing_title || 'Material',
        buyerId: String(thread.buyer_id),
        sellerId: String(thread.seller_id),
        participantIds: [String(thread.buyer_id), String(thread.seller_id)],
        lastMessage: text,
        updatedAt: now,
      },
      { merge: true }
    );
    batch.set(msgRef, {
      id: String(messageId),
      threadId: String(thread.id),
      senderId: String(senderId),
      text: String(text),
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    console.warn('[FirebaseAdmin] syncChatMessageToFirestore failed:', err.message);
  }
}

export async function sendChatPushNotification({
  recipientId,
  senderName,
  text,
  threadId,
}) {
  if (!ensureFirebaseAdmin() || !recipientId) return;

  try {
    const [tokenRows] = await pool.query(
      'SELECT fcm_token FROM device_tokens WHERE user_id = ?',
      [recipientId]
    );
    const tokens = tokenRows.map((r) => r.fcm_token).filter(Boolean);
    if (tokens.length === 0) return;

    await admin.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: senderName || 'New message',
        body: String(text).slice(0, 140),
      },
      data: {
        type: 'chat_message',
        threadId: String(threadId),
      },
    });
  } catch (err) {
    console.warn('[FirebaseAdmin] sendChatPushNotification failed:', err.message);
  }
}
