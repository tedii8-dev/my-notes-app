import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';
import { getFirestore, doc, setDoc, deleteDoc, updateDoc, getDoc, getDocFromServer, collection, query, where, getDocs, writeBatch, serverTimestamp, orderBy, onSnapshot } from 'firebase/firestore';

import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, (firebaseConfig as any).firestoreDatabaseId || '(default)');
export const googleProvider = new GoogleAuthProvider();

// Authentication Logic
export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error("Google Sign-In Error:", error);
    throw error;
  }
};

export const logout = () => signOut(auth);

// Firestore Utilities
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Guarantees data is written without loss.
 */
export const secureSave = async (data: any, collectionName: string, docId: string) => {
  const path = `${collectionName}/${docId}`;
  try {
    await setDoc(doc(db, collectionName, docId), data, { merge: true });
    // Successfully saved to ${path}
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

/**
 * Ensures when an item is deleted, it is permanently destroyed from Firestore.
 */
export const secureDelete = async (docId: string, collectionName: string) => {
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
    // Successfully deleted from ${path}
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

// Folder Logic
export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  level: number;
  createdAt: any;
}

export const getFolders = async (userId: string, parentId: string | null = null) => {
  const path = `users/${userId}/folders`;
  try {
    const q = query(
      collection(db, path),
      where('parentId', '==', parentId),
      orderBy('createdAt', 'asc')
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Folder[];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const createFolder = async (userId: string, name: string, parentId: string | null, level: number) => {
  const folderId = crypto.randomUUID();
  const path = `users/${userId}/folders/${folderId}`;
  const folderData: Folder = {
    id: folderId,
    name,
    parentId,
    level,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, `users/${userId}/folders`, folderId), folderData);
    return folderData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
};

export const renameFolder = async (userId: string, folderId: string, newName: string) => {
  const path = `users/${userId}/folders/${folderId}`;
  try {
    await updateDoc(doc(db, `users/${userId}/folders`, folderId), { name: newName });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const getAllFolders = async (userId: string) => {
  const path = `users/${userId}/folders`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Folder[];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const moveFolder = async (userId: string, folderId: string, newParentId: string | null, newLevel: number) => {
  const path = `users/${userId}/folders/${folderId}`;
  try {
    await updateDoc(doc(db, `users/${userId}/folders`, folderId), { parentId: newParentId, level: newLevel });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const deleteFolderRecursive = async (userId: string, folderId: string) => {
  const batch = writeBatch(db);
  const foldersPath = `users/${userId}/folders`;
  const notesPath = `users/${userId}/notes`;

  const findSubItems = async (id: string) => {
    // Add current folder to batch
    batch.delete(doc(db, foldersPath, id));

    // Find subfolders
    const subFoldersQuery = query(collection(db, foldersPath), where('parentId', '==', id));
    const subFoldersSnapshot = await getDocs(subFoldersQuery);
    
    for (const subDoc of subFoldersSnapshot.docs) {
      await findSubItems(subDoc.id);
    }

    // Find notes in this folder
    const notesQuery = query(collection(db, notesPath), where('folderId', '==', id));
    const notesSnapshot = await getDocs(notesQuery);
    notesSnapshot.docs.forEach(noteDoc => {
      batch.delete(doc(db, notesPath, noteDoc.id));
    });
  };

  try {
    await findSubItems(folderId);
    await batch.commit();
    // Successfully deleted folder ${folderId} and all sub-items.
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, foldersPath);
  }
};

// Note Logic
export interface NoteSection {
  id: string;
  title: string;
  content: string;
}

export interface Note {
  id: string;
  folderId: string;
  title: string;
  sections: NoteSection[];
  createdAt: any;
  isLocalOnly?: boolean;
}

export const getNotes = async (userId: string, folderId: string) => {
  const path = `users/${userId}/notes`;
  try {
    const q = query(
      collection(db, path),
      where('folderId', '==', folderId),
      orderBy('createdAt', 'asc')
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Note[];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const createNote = async (userId: string, folderId: string, title: string) => {
  const noteId = crypto.randomUUID();
  const path = `users/${userId}/notes/${noteId}`;
  const noteData: Note = {
    id: noteId,
    folderId,
    title,
    sections: [{ id: 's1', title: 'Introduction', content: '' }],
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, `users/${userId}/notes`, noteId), noteData);
    return noteData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
};

export const updateNote = async (userId: string, noteId: string, data: Partial<Note>) => {
  const path = `users/${userId}/notes/${noteId}`;
  try {
    await updateDoc(doc(db, `users/${userId}/notes`, noteId), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const deleteNote = async (userId: string, noteId: string) => {
  const path = `users/${userId}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

export const getNote = async (userId: string, noteId: string) => {
  const path = `users/${userId}/notes/${noteId}`;
  try {
    const docSnap = await getDoc(doc(db, path));
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as Note;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
};

// Connection Test
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration. The client is offline.");
    }
  }
}
testConnection();
