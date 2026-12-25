import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.resolve(__dirname, '../../firebase-applet-config.json');
    const raw = readFileSync(configPath, 'utf-8');
    return JSON.parse(raw) as FirebaseAppletConfig;
  } catch {
    return {};
  }
}

const config = loadFirebaseAppletConfig();
const rawProjectId = (config.projectId ?? '').trim();
const isValidProjectId = Boolean(rawProjectId && rawProjectId !== 'remixed-project-id');

function getFirebaseAdminAuth() {
  if (!isValidProjectId) return null;
  // Verifying ID tokens with verifyIdToken(token) needs NO IAM role and works on any project.
  // Do NOT call Firestore Admin or Auth user-management methods on Starter Tier projects.
  const app = getApps().length ? getApp() : initializeApp({ projectId: rawProjectId });
  return getAuth(app);
}

export function isFirebaseAuthConfigured(): boolean {
  return isValidProjectId;
}

export function getFirebaseProjectId(): string | null {
  return isValidProjectId ? rawProjectId : null;
}

/**
 * Cryptographically verifies a Firebase ID token (no revocation check, so no IAM required).
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken | null> {
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) return null;
  return adminAuth.verifyIdToken(idToken);
}
