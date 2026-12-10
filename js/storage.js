/**
 * storage.js — IndexedDB (오답노트 + 멘토톡) & LocalStorage (설정)
 */
const AppStorage = (() => {
  const DB_NAME = 'NayeonTutorDB';
  const DB_VERSION = 1;
  const NOTES_STORE = 'wrong_notes';
  const TALK_STORE = 'mentor_chats';
  const SETTINGS_KEY = 'nayeon_tutor_settings_v1';

  const DEFAULT_SETTINGS = {
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
    temperature: 0.15,
    studentName: '나연',
    examDate: '2027-11-18',
    goalPhrase: '내신에서 정시까지, 끝까지 완주!',
    familyPinHash: ''
  };

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(NOTES_STORE)) {
          const store = db.createObjectStore(NOTES_STORE, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('subjectCategory', 'subjectCategory', { unique: false });
        }
        if (!db.objectStoreNames.contains(TALK_STORE)) {
          db.createObjectStore(TALK_STORE, { keyPath: 'id', autoIncrement: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function getSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      // Auto-migrate deprecated 2.5 models to 3.5
      if (parsed.model === 'gemini-2.5-flash' || parsed.model === 'gemini-2.5-pro') {
        parsed.model = 'gemini-3.5-flash-lite';
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(parsed));
      }
      return parsed;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(partial) {
    const merged = { ...getSettings(), ...partial };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    return merged;
  }

  async function saveNote(note) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(NOTES_STORE, 'readwrite');
      tx.objectStore(NOTES_STORE).put(note);
      tx.oncomplete = () => resolve(note);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getAllNotes() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(NOTES_STORE, 'readonly');
      const req = tx.objectStore(NOTES_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result || []).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getNoteById(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(NOTES_STORE, 'readonly');
      const req = tx.objectStore(NOTES_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteNote(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(NOTES_STORE, 'readwrite');
      tx.objectStore(NOTES_STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function addTalkMessage(msg) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TALK_STORE, 'readwrite');
      tx.objectStore(TALK_STORE).add({
        ...msg,
        timestamp: new Date().toISOString()
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getTalkMessages() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TALK_STORE, 'readonly');
      const req = tx.objectStore(TALK_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearTalkMessages() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TALK_STORE, 'readwrite');
      tx.objectStore(TALK_STORE).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function exportAllNotes() {
    const notes = await getAllNotes();
    return JSON.stringify({ exportedAt: new Date().toISOString(), version: 1, notes }, null, 2);
  }

  async function importNotes(jsonText) {
    const parsed = JSON.parse(jsonText);
    const list = Array.isArray(parsed) ? parsed : (parsed.notes || []);
    let count = 0;
    for (const item of list) {
      if (item && item.id) {
        await saveNote(item);
        count++;
      }
    }
    return count;
  }

  return {
    getSettings,
    saveSettings,
    saveNote,
    getAllNotes,
    getNoteById,
    deleteNote,
    addTalkMessage,
    getTalkMessages,
    clearTalkMessages,
    exportAllNotes,
    importNotes
  };
})();
