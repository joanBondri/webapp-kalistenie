// App start-up and navigation between screens.

import { createSound, createWakeLock } from './device.js';
import { rebuildState } from './engine.js';
import { createEmptyDocument } from './schema.js';
import { createStorage, requestPersistence } from './storage.js';
import { initUpdates } from './update.js';
import * as dataError from './screens/data-error.js';
import * as history from './screens/history.js';
import * as home from './screens/home.js';
import * as method from './screens/method.js';
import * as session from './screens/session.js';
import * as settings from './screens/settings.js';

const SCREENS = { home, settings, history, session, method };
const root = document.getElementById('app');
let leaveCallbacks = [];

const app = {
  storage: createStorage(),
  sound: createSound(),
  wakeLock: createWakeLock(),
  doc: null,
  loadError: null,
  version: null,

  load() {
    const result = this.storage.load();
    this.doc = result.ok ? result.doc : null;
    this.loadError = result.ok ? null : result;
    this.applySound();
  },

  // Writes first, then updates memory: what is on screen is always what is on disk.
  commit(doc) {
    const hadSessions = (this.doc?.sessions.length ?? 0) > 0;
    const result = this.storage.save(doc);
    if (result.ok) {
      this.doc = doc;
      this.loadError = null;
      this.applySound();
      // Once there is something worth keeping, ask the browser never to evict it.
      if (!hadSessions && doc.sessions.length > 0) requestPersistence();
    }
    return result;
  },

  erase() {
    const result = this.storage.clear();
    if (result.ok) {
      this.doc = createEmptyDocument();
      this.loadError = null;
      this.applySound();
    }
    return result;
  },

  applySound() {
    this.sound.setEnabled(this.doc?.soundOn ?? true);
  },

  // Maxes and targets are never stored: they are replayed from the session history.
  state() {
    return rebuildState(this.doc.sessions, this.doc.settings);
  },

  navigate(name, params = {}) {
    const callbacks = leaveCallbacks;
    leaveCallbacks = [];
    for (const callback of callbacks) callback();
    const screen = this.loadError ? dataError : SCREENS[name] ?? home;
    root.replaceChildren(screen.render(this, params));
    window.scrollTo(0, 0);
  },

  // Registers a clean-up (stop a ticker, release the wake lock) to run when the current screen is left.
  onLeave(callback) {
    leaveCallbacks.push(callback);
  },

  versionLabel() {
    return this.version ? `Version ${this.version}` : '';
  },
};

app.load();
app.navigate('home');

initUpdates({
  banner: document.getElementById('update-banner'),
  reloadButton: document.getElementById('update-reload'),
  onVersion(version) {
    app.version = version;
    for (const el of document.querySelectorAll('[data-version]')) el.textContent = app.versionLabel();
  },
});
