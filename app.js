app.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { 
  getAuth, 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  signOut 
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { 
  getFirestore, 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  Timestamp 
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// هەمان کۆنفیگی فایەربەیسەکەت لە firebase_options.dart
const firebaseConfig = {
  apiKey: "AIzaSyDYzYWUL30SyYYwSzBt1Xuqc4d1Up3f1hM",
  authDomain: "memory-app-2025-84c3f.firebaseapp.com",
  projectId: "memory-app-2025-84c3f",
  storageBucket: "memory-app-2025-84c3f.firebasestorage.app",
  messagingSenderId: "268732183976",
  appId: "1:268732183976:web:11bf0a2db48be0398c199d",
  measurementId: "G-BDF1HQNMGX"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Global State
const START_DATE = new Date(2020, 2, 26); // 26 - 3 - 2020
let currentUser = null;
let allMemories = [];
let unsubscribeMemories = null;

// Screen Navigation
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
}

// ------------------------------------------------------------
// 1. AUTHENTICATION (AuthGate & LoginScreen)
// ------------------------------------------------------------
onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    initHomeData();
    subscribeToMemories(user.uid);
    showScreen('homeScreen');
  } else {
    currentUser = null;
    allMemories = [];
    if (unsubscribeMemories) {
      unsubscribeMemories();
      unsubscribeMemories = null;
    }
    showScreen('loginScreen');
  }
});

const loginBtn = document.getElementById('loginBtn');
const emailInput = document.getElementById('emailInput');
const passwordInput = document.getElementById('passwordInput');
const loginError = document.getElementById('loginError');

loginBtn.addEventListener('click', async () => {
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  loginError.classList.add('hidden');
  loginBtn.disabled = true;
  document.getElementById('loginBtnText').classList.add('hidden');
  document.getElementById('loginSpinner').classList.remove('hidden');

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    loginError.classList.remove('hidden');
    if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-email') {
      loginError.textContent = 'ئیمەیڵێکی دروست بنووسە';
    } else if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
      loginError.textContent = 'وشەی نهێنی هەڵەیە';
    } else {
      loginError.textContent = 'هەڵەیەک ڕوویدا، تکایە دووبارە هەوڵبدەرەوە';
    }
  } finally {
    loginBtn.disabled = false;
    document.getElementById('loginBtnText').classList.remove('hidden');
    document.getElementById('loginSpinner').classList.add('hidden');
  }
});

// ------------------------------------------------------------
// 2. HOME COUNTER & DATE CALCULATIONS
// ------------------------------------------------------------
function initHomeData() {
  const now = new Date();
  
  // Update Current Date Label
  document.getElementById('todayDateLabel').textContent = 
    `یادگارییەکانی بەرواری ئەمڕۆ : ${now.getDate()} - ${now.getMonth() + 1} - ${now.getFullYear()}`;

  // Calculate Total Days since 26-3-2020
  const diffMs = now - START_DATE;
  const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  document.getElementById('daysCount').textContent = totalDays;

  // Calculate Days Until Thursday (4 = Thursday in JS getDay())
  const targetDay = 4;
  const todayWeekday = now.getDay();
  const badge = document.getElementById('thursdayBadge');
  const countSpan = document.getElementById('thursdayCount');
  const textSpan = document.getElementById('thursdayText');

  if (todayWeekday === targetDay) {
    badge.classList.add('love-day');
    countSpan.textContent = '';
    textSpan.textContent = ' 💙 ڕۆژی خۆشەویستی 💙 ';
    textSpan.className = '';
  } else {
    badge.classList.remove('love-day');
    let daysUntil = todayWeekday < targetDay 
      ? targetDay - todayWeekday 
      : 7 - todayWeekday + targetDay;
    countSpan.textContent = `${daysUntil} `;
    textSpan.textContent = ' ڕۆژ ماوە بۆ پێنج شەممە ';
    textSpan.className = 'blue-text';
  }
}

// ------------------------------------------------------------
// 3. FIRESTORE REAL-TIME STREAM & CRUD
// ------------------------------------------------------------
function subscribeToMemories(uid) {
  const memoriesRef = collection(db, 'users', uid, 'memories');
  
  unsubscribeMemories = onSnapshot(memoriesRef, (snapshot) => {
    const now = new Date();
    const loaded = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const memDate = data.date ? data.date.toDate() : new Date();
      const deletedAt = data.deletedAt ? data.deletedAt.toDate() : null;

      // Auto hard-delete after 3 days in trash
      if (deletedAt) {
        const diffDays = Math.floor((now - deletedAt) / (1000 * 60 * 60 * 24));
        if (diffDays >= 3) {
          hardDeleteMemory(docSnap.id);
          return;
        }
      }

      loaded.push({
        id: docSnap.id,
        date: memDate,
        description: data.description || '',
        deletedAt: deletedAt
      });
    });

    allMemories = loaded;
    renderAllViews();
  }, (error) => {
    console.error("Firestore error:", error);
  });
}

async function addMemory(dateObj, descriptionText) {
  if (!currentUser) return;
  const memoriesRef = collection(db, 'users', currentUser.uid, 'memories');
  await addDoc(memoriesRef, {
    date: Timestamp.fromDate(dateObj),
    description: descriptionText,
    deletedAt: null
  });
}

async function softDeleteMemory(id) {
  if (!currentUser) return;
  const docRef = doc(db, 'users', currentUser.uid, 'memories', id);
  await updateDoc(docRef, {
    deletedAt: Timestamp.now()
  });
}

async function restoreMemory(id) {
  if (!currentUser) return;
  const docRef = doc(db, 'users', currentUser.uid, 'memories', id);
  await updateDoc(docRef, {
    deletedAt: null
  });
}

async function hardDeleteMemory(id) {
  if (!currentUser) return;
  const docRef = doc(db, 'users', currentUser.uid, 'memories', id);
  await deleteDoc(docRef);
}

// ------------------------------------------------------------
// 4. RENDERING MEMORY CARDS & LISTS
// ------------------------------------------------------------
function formatDateDifference(date) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const memDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((today - memDay) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return ['ئەمڕۆ', ''];
  if (diffDays === 1) return ['1', 'ڕۆژ'];
  if (diffDays < 7) return [`${diffDays}`, 'ڕۆژ'];
  if (diffDays < 30) return [`${Math.floor(diffDays / 7)}`, 'هەفتە'];
  if (diffDays < 365) return [`${Math.floor(diffDays / 30)}`, 'مانگ'];
  return [`${Math.floor(diffDays / 365)}`, 'ساڵ'];
}

function createMemoryCardElement(memory, { isTrash = false, suffixText = 'تێپەڕیوە', showDeleteBtn = false }) {
  const card = document.createElement('div');
  card.className = `memory-card ${isTrash ? 'trash-card' : ''}`;

  const [numPart, unitPart] = formatDateDifference(memory.date);
  let timePassedHTML = '';
  if (numPart === 'ئەمڕۆ') {
    timePassedHTML = `<span class="today-pill">ئەمڕۆ</span>`;
  } else {
    timePassedHTML = `
      <span class="red-circle">${numPart}</span>
      <span>${unitPart} ${suffixText}</span>
    `;
  }

  const dateHTML = `
    <span>${memory.date.getFullYear()} - ${memory.date.getMonth() + 1} -</span>
    <span class="red-circle">${memory.date.getDate()}</span>
  `;

  // Format description with yellow timestamp before ' >>> '
  let bodyHTML = '';
  if (memory.description) {
    const parts = memory.description.split(' >>> ');
    if (parts.length > 1) {
      const timestamp = parts[0];
      const memo = parts.slice(1).join(' >>> ');
      bodyHTML = `<span class="yellow-timestamp">${escapeHTML(timestamp)} >>> </span>${escapeHTML(memo)}`;
    } else {
      bodyHTML = escapeHTML(memory.description);
    }
  }

  card.innerHTML = `
    <div class="card-header">
      <div class="time-passed-group">${timePassedHTML}</div>
      ${memory.description ? `
        <div class="card-arrow">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
          </svg>
        </div>
      ` : ''}
      <div class="date-group">
        ${dateHTML}
        ${showDeleteBtn ? `
          <button class="soft-delete-btn" title="سڕینەوە">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
            </svg>
          </button>
        ` : ''}
      </div>
    </div>
    ${memory.description ? `<div class="card-body">${bodyHTML}</div>` : ''}
  `;

  // Expand / Collapse on tap
  card.addEventListener('click', (e) => {
    if (e.target.closest('.soft-delete-btn')) return;
    if (memory.description) {
      card.classList.toggle('expanded');
    }
  });

  // Soft Delete button in Archive
  if (showDeleteBtn) {
    const delBtn = card.querySelector('.soft-delete-btn');
    delBtn.addEventListener('click', () => {
      showConfirmDialog(
        'دڵنیای لە سڕینەوە؟',
        'ئەم یادگارییە دەچێتە سەلەی سڕاوەکان.',
        'بەڵێ',
        () => softDeleteMemory(memory.id)
      );
    });
  }

  return card;
}

function renderAllViews() {
  const now = new Date();

  // 1. Today's Memories (Home Screen)
  const todaysListEl = document.getElementById('todaysMemoriesList');
  todaysListEl.innerHTML = '';
  const todaysMemories = allMemories.filter(m => 
    m.deletedAt === null &&
    m.date.getDate() === now.getDate() &&
    m.date.getMonth() === now.getMonth()
  );

  if (todaysMemories.length === 0) {
    todaysListEl.innerHTML = `<div class="empty-state">بۆ ئەمڕۆ هیچ یادگارییەک تۆمار نەکراوە</div>`;
  } else {
    todaysMemories.forEach(mem => {
      todaysListEl.appendChild(createMemoryCardElement(mem, { suffixText: 'تێپەڕی' }));
    });
  }

  // 2. Archive Memories (Sorted newest first)
  const archiveListEl = document.getElementById('archiveMemoriesList');
  archiveListEl.innerHTML = '';
  const activeMemories = allMemories
    .filter(m => m.deletedAt === null)
    .sort((a, b) => b.date - a.date);

  if (activeMemories.length === 0) {
    archiveListEl.innerHTML = `<div class="empty-state">هیچ یادگارییەکتان نییە</div>`;
  } else {
    activeMemories.forEach(mem => {
      archiveListEl.appendChild(createMemoryCardElement(mem, { 
        suffixText: 'تێپەڕیوە', 
        showDeleteBtn: true 
      }));
    });
  }

  // 3. Trash Bin Memories (Sorted by deletedAt descending)
  const trashListEl = document.getElementById('trashMemoriesList');
  trashListEl.innerHTML = '';
  const deletedMemories = allMemories
    .filter(m => m.deletedAt !== null)
    .sort((a, b) => b.deletedAt - a.deletedAt);

  if (deletedMemories.length === 0) {
    trashListEl.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" width="60" height="60" fill="#8E8E93">
          <path d="M15 16h4v2h-4zm0-8h7v2h-7zm0 4h6v2h-6zM3 18c0 1.1.9 2 2 2h6c1.1 0 2-.9 2-2V8H3v10zM14 5h-3l-1-1H6L5 5H2v2h12z"/>
        </svg>
        <div>سەلەکە بەتاڵە</div>
        <div class="sub-hint">ئەو یادگارییانە دوای ٣ ڕۆژ دەسڕێنەوە</div>
      </div>
    `;
  } else {
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    deletedMemories.forEach(mem => {
      const delMidnight = new Date(mem.deletedAt.getFullYear(), mem.deletedAt.getMonth(), mem.deletedAt.getDate());
      const daysInTrash = Math.floor((todayMidnight - delMidnight) / (1000 * 60 * 60 * 24));
      const daysLeft = 3 - daysInTrash;
      const daysLeftLabel = daysLeft > 1 ? `${daysLeft} ڕۆژی ماوە` : daysLeft === 1 ? '١ ڕۆژی ماوە' : 'دەسڕێتەوە...';

      const wrapper = document.createElement('div');
      wrapper.className = 'trash-item-wrapper';
      wrapper.appendChild(createMemoryCardElement(mem, { isTrash: true, suffixText: 'تێپەڕیوە' }));

      const controls = document.createElement('div');
      controls.className = 'trash-controls';
      controls.innerHTML = `
        <button class="trash-action-btn delete-forever" title="سڕینەوەی یەکجاری">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zm2.46-7.12l1.41-1.41L12 12.59l2.12-2.12 1.41 1.41L13.41 14l2.12 2.12-1.41 1.41L12 15.41l-2.12 2.12-1.41-1.41L10.59 14l-2.13-2.12zM15.5 4l-1-1h-5l-1 1H5v2h14V4z"/>
          </svg>
        </button>
        <div class="trash-info">
          <div class="days-left-text">${daysLeftLabel}</div>
          <div class="deleted-date-text">سڕاوەتەوە لە : ${mem.deletedAt.getDate()}/${mem.deletedAt.getMonth() + 1}/${mem.deletedAt.getFullYear()}</div>
        </div>
        <button class="trash-action-btn restore" title="گەڕاندنەوە بۆ ئەرشیف">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
            <path d="M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/>
          </svg>
        </button>
      `;

      controls.querySelector('.delete-forever').addEventListener('click', () => {
        showConfirmDialog(
          'سڕینەوەی یەکجاری',
          'دەتەوێ ئەم یادگاریە بەیەک جاری بسڕیتەوە ؟',
          'سڕینەوە',
          () => hardDeleteMemory(mem.id)
        );
      });

      controls.querySelector('.restore').addEventListener('click', () => {
        restoreMemory(mem.id);
      });

      wrapper.appendChild(controls);
      trashListEl.appendChild(wrapper);
    });
  }
}

// ------------------------------------------------------------
// 5. ADD MEMORY MODAL & KURDISH DAY FORMATTER
// ------------------------------------------------------------
const addModal = document.getElementById('addMemoryModal');
const memoryDateInput = document.getElementById('memoryDateInput');
const selectedDateDisplay = document.getElementById('selectedDateDisplay');
const memoryDescInput = document.getElementById('memoryDescInput');
const saveMemoryBtn = document.getElementById('saveMemoryBtn');

function getKurdishDayName(jsDay) {
  const days = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
  return days[jsDay] || '';
}

function resetAndOpenAddModal() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  
  memoryDateInput.max = `${yyyy}-${mm}-${dd}`;
  memoryDateInput.value = `${yyyy}-${mm}-${dd}`;
  selectedDateDisplay.textContent = `${yyyy}/${now.getMonth() + 1}/${now.getDate()}`;
  
  memoryDescInput.value = '';
  saveMemoryBtn.disabled = true;
  addModal.classList.remove('hidden');
}

memoryDateInput.addEventListener('change', () => {
  if (!memoryDateInput.value) return;
  const [y, m, d] = memoryDateInput.value.split('-').map(Number);
  selectedDateDisplay.textContent = `${y}/${m}/${d}`;
});

memoryDescInput.addEventListener('input', () => {
  saveMemoryBtn.disabled = memoryDescInput.value.trim().length === 0;
});

saveMemoryBtn.addEventListener('click', async () => {
  const text = memoryDescInput.value.trim();
  if (!text || !memoryDateInput.value) return;

  saveMemoryBtn.disabled = true;
  const [y, m, d] = memoryDateInput.value.split('-').map(Number);
  const selectedDate = new Date(y, m - 1, d);
  
  const now = new Date();
  const dayName = getKurdishDayName(selectedDate.getDay());
  let hour = now.getHours();
  if (hour > 12) hour -= 12;
  if (hour === 0) hour = 12;
  const formattedTime = `${hour}:${String(now.getMinutes()).padStart(2, '0')}`;

  const fullDescription = `ڕۆژی ${dayName} کاتژمێر ${formattedTime} >>> ${text}`;

  await addMemory(selectedDate, fullDescription);
  addModal.classList.add('hidden');
});

// Close modal when clicking backdrop
addModal.addEventListener('click', (e) => {
  if (e.target === addModal) {
    addModal.classList.add('hidden');
  }
});

// ------------------------------------------------------------
// 6. NAVIGATION & CONFIRM DIALOGS
// ------------------------------------------------------------
document.getElementById('openAddModalBtn').addEventListener('click', resetAndOpenAddModal);
document.getElementById('openArchiveBtn').addEventListener('click', () => showScreen('archiveScreen'));
document.getElementById('backFromArchiveBtn').addEventListener('click', () => showScreen('homeScreen'));
document.getElementById('openTrashBtn').addEventListener('click', () => showScreen('trashScreen'));
document.getElementById('backFromTrashBtn').addEventListener('click', () => showScreen('archiveScreen'));

document.getElementById('logoutBtn').addEventListener('click', () => {
  showConfirmDialog(
    'چوونەدەرەوە',
    'دڵنیای دەتەوێ بچیتە دەرەوە؟',
    'بەڵێ',
    () => signOut(auth)
  );
});

let confirmCallback = null;
const confirmDialog = document.getElementById('confirmDialog');

function showConfirmDialog(title, message, confirmText, onConfirm) {
  document.getElementById('dialogTitle').textContent = title;
  document.getElementById('dialogMessage').textContent = message;
  document.getElementById('dialogConfirmBtn').textContent = confirmText;
  confirmCallback = onConfirm;
  confirmDialog.classList.remove('hidden');
}

document.getElementById('dialogCancelBtn').addEventListener('click', () => {
  confirmDialog.classList.add('hidden');
  confirmCallback = null;
});

document.getElementById('dialogConfirmBtn').addEventListener('click', () => {
  confirmDialog.classList.add('hidden');
  if (confirmCallback) {
    confirmCallback();
    confirmCallback = null;
  }
});

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
