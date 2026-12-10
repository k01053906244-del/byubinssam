/**
 * app.js — 뷰비서 다정쌤 Main Controller
 */
(() => {
  const MENTOR_QUOTES = [
    '“포기하지 않고 한 걸음씩 가면 돼.<br/>선생님이 끝까지 곁에 있을게!”',
    '“오늘 막힌 한 문제가 수능 날 너를<br/>지켜줄 가장 든든한 무기가 될 거야!”',
    '“혼자 버티지 마. 모르는 건 당연한 거고,<br/>같이 풀면 무조건 이해할 수 있어!”',
    '“조금 느려도 괜찮아. 멈추지만 않으면<br/>수능 완주선까지 반드시 도착해!”',
    '“지금 고민하고 질문하는 이 순간이<br/>실력이 가장 크게 자라는 시간이야 💛”'
  ];

  const DAILY_TIPS = [
    '“수학은 한 번에 이해되지 않아도 괜찮아. 같이 연구하다 보면 반드시 열릴 거야. 할 수 있어!”',
    '“그래프 문제를 만나면 당황하지 말고 ① 주기 ② 절편 ③ 교점 순서로 3가지만 먼저 찾아봐!”',
    '“틀린 문제는 부끄러운 게 아니라, 시험 전에 미리 발견한 보물 같은 약점이야. 오답노트에 차곡차곡 쌓아두자!”',
    '“1번 카드의 ‘내가 읽은 문제 조건’을 잠깐 확인하면 AI 오인식을 100% 막을 수 있어!”'
  ];

  let state = {
    settings: AppStorage.getSettings(),
    selectedSubject: '자동 판별',
    croppedImageUrl: null,
    currentNote: null, // Active solved problem object saved in IndexedDB
    followupExtraImageUrl: null,
    notesFilterSubject: '전체',
    notesOnlyUnreviewed: false,
    notesSearch: '',
    quoteIdx: 0
  };

  // ==================== HELPERS ====================
  function showToast(msg) {
    const el = document.getElementById('toastEl');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function calcDDay(dateStr) {
    if (!dateStr) return 'D-342';
    const target = new Date(dateStr + 'T00:00:00');
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
    if (isNaN(diff)) return 'D-342';
    if (diff > 0) return `D-${diff}`;
    if (diff === 0) return 'D-DAY';
    return `D+${Math.abs(diff)}`;
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));

    const targetPanel = document.getElementById(`tab-${tabName}`);
    const targetNav = document.querySelector(`.nav-item[data-tab="${tabName}"]`);
    if (targetPanel) targetPanel.classList.add('active');
    if (targetNav) targetNav.classList.add('active');

    document.getElementById('appMain').scrollTop = 0;

    if (tabName === 'notes') renderNotesList();
    if (tabName === 'profile') refreshPacemakerStats();
    if (tabName === 'talk') renderMentorTalk();
  }

  function applySettingsToUI() {
    const s = state.settings;
    const name = (s.studentName || '나연').trim();
    const dday = calcDDay(s.examDate);

    document.getElementById('heroGreeting').textContent = `${name}아, 오늘도 힘내자! 할 수 있어! 💛`;
    document.getElementById('ddayText').textContent = `수능 완주 페이스 | ${dday} (${s.goalPhrase || '내신에서 정시까지, 끝까지 완주!'})`;
    document.getElementById('statDday').textContent = dday;

    const apiPill = document.getElementById('headerApiStatus');
    if (s.apiKey && s.apiKey.trim()) {
      apiPill.classList.add('connected');
      apiPill.querySelector('.status-text').textContent = 'API 연결됨';
    } else {
      apiPill.classList.remove('connected');
      apiPill.querySelector('.status-text').textContent = 'API 설정';
    }

    document.getElementById('apiKeyInput').value = s.apiKey || '';
    document.getElementById('modelSelect').value = s.model || 'gemini-3.5-flash-lite';
    document.getElementById('studentNameInput').value = name;
    document.getElementById('examDateInput').value = s.examDate || '2027-11-18';
    document.getElementById('goalPhraseInput').value = s.goalPhrase || '내신에서 정시까지, 끝까지 완주!';
  }

  // ==================== IMAGE UPLOAD & CROP ====================
  async function handleFileSelected(file) {
    if (!file) return;
    try {
      const dataUrl = await CropperHandler.readFileAsDataUrl(file);
      CropperHandler.openCropModal(dataUrl, (croppedUrl) => {
        state.croppedImageUrl = croppedUrl;
        document.getElementById('croppedPreviewImg').src = croppedUrl;
        document.getElementById('croppedPreviewWrap').style.display = 'block';
        document.getElementById('uploadZone').style.display = 'none';
        showToast('✂️ 문제 영역을 깔끔하게 잘랐어요!');
      });
    } catch {
      showToast('이미지를 불러오는 중 문제가 생겼어요.');
    }
  }

  function resetComposer() {
    state.croppedImageUrl = null;
    state.currentNote = null;
    state.followupExtraImageUrl = null;
    document.getElementById('croppedPreviewWrap').style.display = 'none';
    document.getElementById('uploadZone').style.display = 'block';
    document.getElementById('questionTextInput').value = '';
    document.getElementById('composerCard').style.display = 'block';
    document.getElementById('solutionArea').style.display = 'none';
    document.getElementById('newQuestionBtn').style.display = 'none';
    document.getElementById('verifyResultBox').style.display = 'none';
    document.getElementById('correctionBox').style.display = 'none';
    document.getElementById('solveChatThread').innerHTML = '';
    document.getElementById('followupImgChip').style.display = 'none';
  }

  // ==================== SOLVE & RENDER SOLUTION ====================
  function displayNoteInSolveView(note) {
    state.currentNote = note;
    document.getElementById('composerCard').style.display = 'none';
    document.getElementById('solveLoadingCard').style.display = 'none';
    document.getElementById('solutionArea').style.display = 'block';
    document.getElementById('newQuestionBtn').style.display = 'inline-block';
    document.getElementById('verifyResultBox').style.display = 'none';
    document.getElementById('correctionBox').style.display = 'none';

    const strip = document.getElementById('solProblemStrip');
    if (note.imageDataUrl) {
      document.getElementById('solProblemThumb').src = note.imageDataUrl;
      strip.style.display = 'flex';
    } else {
      strip.style.display = 'none';
    }
    document.getElementById('solSubjectBadge').textContent = note.solutionData?.subjectDetail || note.subjectCategory || '수학';

    // Render 6 consistent cards
    SolutionRenderer.renderSixCards(document.getElementById('sixCardContainer'), note.solutionData);

    // Render one-click step re-explain chips
    const chipsWrap = document.getElementById('quickStepChips');
    chipsWrap.innerHTML = '';
    const steps = note.solutionData?.steps || [];
    steps.forEach((st, idx) => {
      const n = st.stepNumber || (idx + 1);
      const btn = document.createElement('button');
      btn.className = 'step-chip';
      btn.textContent = `🔍 Step ${n} 다시 쉽게 설명해 줘`;
      btn.addEventListener('click', () => sendFollowUpMessage(`Step ${n} (${st.title}) 부분이 조금 헷갈려! 더 천천히 한 줄씩 풀어서 다시 설명해 줘.`));
      chipsWrap.appendChild(btn);
    });

    // Render saved follow-up chats
    const thread = document.getElementById('solveChatThread');
    thread.innerHTML = '';
    (note.followUpChats || []).forEach((m) => SolutionRenderer.renderChatBubble(thread, m));

    // Render verification if already verified
    if (note.verificationReport) {
      renderVerificationBanner(note.verificationReport);
    }

    document.getElementById('appMain').scrollTop = 0;
  }

  function renderVerificationBanner(report) {
    const box = document.getElementById('verifyResultBox');
    box.className = `verify-result-box ${report.isConfirmed ? '' : 'warn'}`;
    let html = `<strong>${report.headline}</strong>
      <div style="font-size:0.78rem; color:#5C4B3E; margin:4px 0;">검증 방식: ${report.methodUsed}</div>
      <div>${SolutionRenderer.safeMarkdownToHtml(report.details)}</div>`;
    if (!report.isConfirmed && report.correctedAnswer) {
      html += `<div style="margin-top:8px; font-weight:800; color:#B03F2E;">수정된 정답: ${SolutionRenderer.safeMarkdownToHtml(report.correctedAnswer)}</div>`;
    }
    box.innerHTML = html;
    box.style.display = 'block';
    SolutionRenderer.renderMathIn(box);
  }

  async function runSolve(correctionNote = '') {
    const textQ = document.getElementById('questionTextInput').value.trim();
    const imgUrl = state.currentNote ? state.currentNote.imageDataUrl : state.croppedImageUrl;

    if (!imgUrl && !textQ) {
      showToast('문제 사진을 올리거나 질문을 입력해 주세요!');
      return;
    }

    if (!state.settings.apiKey || !state.settings.apiKey.trim()) {
      showToast('🔑 먼저 [내 정보]에서 Gemini API 키를 입력해 주세요!');
      switchTab('profile');
      document.getElementById('apiKeyInput').focus();
      return;
    }

    document.getElementById('composerCard').style.display = 'none';
    document.getElementById('solutionArea').style.display = 'none';
    document.getElementById('solveLoadingCard').style.display = 'block';
    document.getElementById('loadingTitle').textContent = correctionNote
      ? '수정해 준 조건으로 다시 꼼꼼히 풀고 있어요...'
      : '다정쌤이 문제를 꼼꼼히 읽고 있어요...';

    try {
      const solutionData = await GeminiClient.solveProblem({
        imageDataUrl: imgUrl,
        textQuestion: state.currentNote ? state.currentNote.userQuestion : textQ,
        subject: state.selectedSubject,
        settings: state.settings,
        correctionNote
      });

      const note = {
        id: state.currentNote ? state.currentNote.id : `note_${Date.now()}`,
        createdAt: state.currentNote ? state.currentNote.createdAt : new Date().toISOString(),
        subjectCategory: solutionData.subjectCategory || '수학',
        imageDataUrl: imgUrl || null,
        userQuestion: state.currentNote ? state.currentNote.userQuestion : textQ,
        solutionData,
        followUpChats: state.currentNote ? state.currentNote.followUpChats : [],
        verificationReport: null,
        isReviewed: false
      };

      await AppStorage.saveNote(note);
      displayNoteInSolveView(note);
      showToast('💛 풀이가 완성되어 오답노트에 저장됐어요!');
    } catch (err) {
      document.getElementById('solveLoadingCard').style.display = 'none';
      if (state.currentNote) {
        document.getElementById('solutionArea').style.display = 'block';
      } else {
        document.getElementById('composerCard').style.display = 'block';
      }
      showToast(`오류가 발생했어요: ${err.message}`);
    }
  }

  async function runDemo(key) {
    const demoData = SolutionRenderer.DEMO_SOLUTIONS[key];
    if (!demoData) return;
    const note = {
      id: `demo_${key}`,
      createdAt: new Date().toISOString(),
      subjectCategory: demoData.subjectCategory,
      imageDataUrl: null,
      userQuestion: key === 'log15' ? '15번 로그 문제 예시' : '11번 삼각함수 그래프 예시',
      solutionData: demoData,
      followUpChats: [],
      verificationReport: null,
      isReviewed: false,
      isDemo: true
    };
    await AppStorage.saveNote(note);
    displayNoteInSolveView(note);
    showToast('✨ 다정쌤 6단 풀이 예시를 불러왔어요!');
  }

  // ==================== 2ND VERIFICATION ====================
  async function runVerification() {
    if (!state.currentNote) return;
    if (!state.settings.apiKey || !state.settings.apiKey.trim()) {
      showToast('🔑 API 키를 설정하면 실시간 교차 검산이 작동해요!');
      return;
    }

    const btn = document.getElementById('verifyAnswerBtn');
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = '🧮 다른 방법으로 검산 중...';

    try {
      const report = await GeminiClient.verifySolution({
        imageDataUrl: state.currentNote.imageDataUrl,
        solutionData: state.currentNote.solutionData,
        settings: state.settings
      });
      state.currentNote.verificationReport = report;
      await AppStorage.saveNote(state.currentNote);
      renderVerificationBanner(report);
      showToast(report.isConfirmed ? '✅ 교차 검산 완료! 정답이 확실해요.' : '⚠️ 검산 중 수정할 부분을 찾았어요!');
    } catch (err) {
      showToast(`검산 중 오류: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  // ==================== FOLLOW-UP CHAT ====================
  async function sendFollowUpMessage(textOverride = null) {
    if (!state.currentNote) return;
    const input = document.getElementById('followupTextInput');
    const msgText = (textOverride !== null ? textOverride : input.value).trim();
    const extraImg = state.followupExtraImageUrl;

    if (!msgText && !extraImg) return;
    if (!state.settings.apiKey || !state.settings.apiKey.trim()) {
      showToast('🔑 [내 정보]에서 Gemini API 키를 먼저 설정해 주세요!');
      return;
    }

    if (textOverride === null) input.value = '';
    state.followupExtraImageUrl = null;
    document.getElementById('followupImgChip').style.display = 'none';

    const thread = document.getElementById('solveChatThread');
    const userMsg = {
      role: 'user',
      text: msgText || '추가 풀이 사진 봐줘!',
      imageDataUrl: extraImg || null,
      timestamp: new Date().toISOString()
    };
    SolutionRenderer.renderChatBubble(thread, userMsg);

    const pendingBubble = document.createElement('div');
    pendingBubble.className = 'chat-bubble model';
    pendingBubble.textContent = '다정쌤이 차근차근 답변 적는 중... 💛';
    thread.appendChild(pendingBubble);
    pendingBubble.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    try {
      const reply = await GeminiClient.askFollowUp({
        imageDataUrl: state.currentNote.imageDataUrl,
        solutionData: state.currentNote.solutionData,
        history: state.currentNote.followUpChats || [],
        userMessage: userMsg.text,
        extraImageDataUrl: extraImg,
        settings: state.settings
      });

      pendingBubble.remove();
      const modelMsg = { role: 'model', text: reply, timestamp: new Date().toISOString() };
      SolutionRenderer.renderChatBubble(thread, modelMsg);

      state.currentNote.followUpChats = [...(state.currentNote.followUpChats || []), userMsg, modelMsg];
      await AppStorage.saveNote(state.currentNote);
    } catch (err) {
      pendingBubble.textContent = `답변 중 오류가 났어 😢 (${err.message})`;
    }
  }

  // ==================== WRONG NOTES TAB ====================
  async function renderNotesList() {
    const all = await AppStorage.getAllNotes();
    document.getElementById('notesCountBadge').textContent = `${all.length}문제`;

    const filtered = all.filter((n) => {
      if (state.notesFilterSubject !== '전체' && n.subjectCategory !== state.notesFilterSubject) return false;
      if (state.notesOnlyUnreviewed && n.isReviewed) return false;
      if (state.notesSearch) {
        const hay = `${n.solutionData?.subjectDetail || ''} ${n.solutionData?.recognizedCondition || ''} ${n.userQuestion || ''}`.toLowerCase();
        if (!hay.includes(state.notesSearch.toLowerCase())) return false;
      }
      return true;
    });

    const listEl = document.getElementById('notesList');
    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="e-ico">📒</div>
          <strong>아직 저장된 오답노트가 없어요!</strong>
          <p style="font-size:0.8rem; margin:6px 0 0;">문제 질문 탭에서 사진을 찍어 물어보면 자동으로 차곡차곡 쌓여요.</p>
        </div>`;
      return;
    }

    listEl.innerHTML = '';
    filtered.forEach((n) => {
      const item = document.createElement('div');
      item.className = `note-item ${n.isReviewed ? 'reviewed' : ''}`;

      const dateStr = new Date(n.createdAt).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
      const titleText = n.solutionData?.recognizedCondition || n.userQuestion || '저장된 문제';
      const thumbHtml = n.imageDataUrl
        ? `<img src="${n.imageDataUrl}" class="note-thumb" alt="문제 썸네일" />`
        : `<div class="note-thumb">📐</div>`;

      item.innerHTML = `
        ${thumbHtml}
        <div class="note-body">
          <div class="note-top-row">
            <span class="subject-badge">${n.solutionData?.subjectDetail || n.subjectCategory}</span>
            <span class="note-date">${dateStr}</span>
          </div>
          <div class="note-preview">${titleText}</div>
          <div class="note-actions-row">
            <button class="mini-btn review-toggle-btn">${n.isReviewed ? '✅ 복습 완료' : '⬜ 복습 전'}</button>
            <button class="mini-btn danger del-note-btn">삭제</button>
          </div>
        </div>
      `;

      item.addEventListener('click', (e) => {
        if (e.target.closest('.review-toggle-btn') || e.target.closest('.del-note-btn')) return;
        switchTab('solve');
        displayNoteInSolveView(n);
      });

      item.querySelector('.review-toggle-btn').addEventListener('click', async (e) => {
        e.stopPropagation();
        n.isReviewed = !n.isReviewed;
        await AppStorage.saveNote(n);
        renderNotesList();
        showToast(n.isReviewed ? '✅ 복습 완료로 표시했어요! 멋져!' : '다시 복습할 문제로 옮겼어요.');
      });

      item.querySelector('.del-note-btn').addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm('이 오답노트를 삭제할까요?')) return;
        await AppStorage.deleteNote(n.id);
        renderNotesList();
        showToast('오답노트를 삭제했어요.');
      });

      listEl.appendChild(item);
    });
    SolutionRenderer.renderMathIn(listEl);
  }

  // ==================== MENTOR TALK TAB ====================
  async function renderMentorTalk() {
    const thread = document.getElementById('mentorTalkThread');
    const msgs = await AppStorage.getTalkMessages();
    thread.innerHTML = '';

    if (msgs.length === 0) {
      SolutionRenderer.renderChatBubble(thread, {
        role: 'model',
        text: `${state.settings.studentName || '나연'}아 안녕! 💛 공부하다 막히는 개념이나 마음이 답답할 때 언제든 여기로 와서 편하게 얘기해 줘. 선생님이 끝까지 같이 고민해 줄게!`
      });
      return;
    }

    msgs.forEach((m) => SolutionRenderer.renderChatBubble(thread, m));
    thread.scrollTop = thread.scrollHeight;
  }

  async function sendMentorTalk(textOverride = null) {
    const input = document.getElementById('mentorTalkInput');
    const text = (textOverride !== null ? textOverride : input.value).trim();
    if (!text) return;

    if (!state.settings.apiKey || !state.settings.apiKey.trim()) {
      showToast('🔑 [내 정보]에서 Gemini API 키를 먼저 설정해 주세요!');
      switchTab('profile');
      return;
    }

    if (textOverride === null) input.value = '';
    const thread = document.getElementById('mentorTalkThread');
    const history = await AppStorage.getTalkMessages();

    const userMsg = { role: 'user', text };
    await AppStorage.addTalkMessage(userMsg);
    SolutionRenderer.renderChatBubble(thread, userMsg);

    const pending = document.createElement('div');
    pending.className = 'chat-bubble model';
    pending.textContent = '다정쌤이 답장 쓰는 중... 💛';
    thread.appendChild(pending);
    thread.scrollTop = thread.scrollHeight;

    try {
      const reply = await GeminiClient.askMentorTalk({
        history,
        userMessage: text,
        settings: state.settings
      });
      pending.remove();
      const modelMsg = { role: 'model', text: reply };
      await AppStorage.addTalkMessage(modelMsg);
      SolutionRenderer.renderChatBubble(thread, modelMsg);
      thread.scrollTop = thread.scrollHeight;
    } catch (err) {
      pending.textContent = `답장 중 오류가 났어 😢 (${err.message})`;
    }
  }

  // ==================== PACEMAKER STATS ====================
  async function refreshPacemakerStats() {
    const all = await AppStorage.getAllNotes();
    const reviewed = all.filter((n) => n.isReviewed).length;
    document.getElementById('statTotalSolved').textContent = all.length;
    document.getElementById('statReviewed').textContent = reviewed;

    const counts = { 수학: 0, 국어: 0, 영어: 0, 탐구: 0 };
    all.forEach((n) => {
      const k = counts[n.subjectCategory] !== undefined ? n.subjectCategory : '수학';
      counts[k]++;
    });

    const maxVal = Math.max(1, ...Object.values(counts));
    const barsEl = document.getElementById('subjectBars');
    barsEl.innerHTML = Object.entries(counts)
      .map(([subj, cnt]) => `
        <div class="bar-row">
          <span class="bar-label">${subj}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((cnt / maxVal) * 100)}%"></div></div>
          <span class="bar-count">${cnt}</span>
        </div>
      `).join('');
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    CropperHandler.initControls();

    // Bottom nav & header shortcuts
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.getElementById('brandHomeBtn').addEventListener('click', () => switchTab('home'));
    document.getElementById('headerApiStatus').addEventListener('click', () => switchTab('profile'));
    document.getElementById('headerProfileBtn').addEventListener('click', () => switchTab('profile'));

    // Home actions
    document.getElementById('refreshQuoteBtn').addEventListener('click', () => {
      state.quoteIdx = (state.quoteIdx + 1) % MENTOR_QUOTES.length;
      document.getElementById('mentorQuoteText').innerHTML = MENTOR_QUOTES[state.quoteIdx];
      document.getElementById('dailyTipText').textContent = DAILY_TIPS[state.quoteIdx % DAILY_TIPS.length];
    });

    document.getElementById('homeCameraBtn').addEventListener('click', () => {
      resetComposer();
      switchTab('solve');
      document.getElementById('cameraInput').click();
    });
    document.getElementById('homeGalleryBtn').addEventListener('click', () => {
      resetComposer();
      switchTab('solve');
      document.getElementById('galleryInput').click();
    });
    document.getElementById('homeTextBtn').addEventListener('click', () => {
      resetComposer();
      switchTab('solve');
      document.getElementById('questionTextInput').focus();
    });

    document.getElementById('quickSolveBtn').addEventListener('click', () => switchTab('solve'));
    document.getElementById('quickNotesBtn').addEventListener('click', () => switchTab('notes'));
    document.getElementById('quickTalkBtn').addEventListener('click', () => switchTab('talk'));
    document.getElementById('quickPaceBtn').addEventListener('click', () => switchTab('profile'));

    // Solve tab inputs
    document.querySelectorAll('#subjectChips .chip').forEach((c) => {
      c.addEventListener('click', () => {
        document.querySelectorAll('#subjectChips .chip').forEach((x) => x.classList.remove('active'));
        c.classList.add('active');
        state.selectedSubject = c.dataset.subject;
      });
    });

    document.getElementById('triggerCameraBtn').addEventListener('click', () => document.getElementById('cameraInput').click());
    document.getElementById('triggerGalleryBtn').addEventListener('click', () => document.getElementById('galleryInput').click());
    document.getElementById('cameraInput').addEventListener('change', (e) => { handleFileSelected(e.target.files[0]); e.target.value = ''; });
    document.getElementById('galleryInput').addEventListener('change', (e) => { handleFileSelected(e.target.files[0]); e.target.value = ''; });

    // Paste image support on PC
    window.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          switchTab('solve');
          handleFileSelected(item.getAsFile());
          break;
        }
      }
    });

    document.getElementById('recropBtn').addEventListener('click', () => {
      CropperHandler.reopenLastImage((croppedUrl) => {
        state.croppedImageUrl = croppedUrl;
        document.getElementById('croppedPreviewImg').src = croppedUrl;
      });
    });

    document.getElementById('removeImgBtn').addEventListener('click', () => {
      state.croppedImageUrl = null;
      document.getElementById('croppedPreviewWrap').style.display = 'none';
      document.getElementById('uploadZone').style.display = 'block';
    });

    document.getElementById('submitSolveBtn').addEventListener('click', () => runSolve());
    document.getElementById('newQuestionBtn').addEventListener('click', resetComposer);
    document.getElementById('demoLogBtn').addEventListener('click', () => runDemo('log15'));
    document.getElementById('demoTrigBtn').addEventListener('click', () => runDemo('trig11'));

    // Verification & Condition correction & Similar problem
    document.getElementById('verifyAnswerBtn').addEventListener('click', runVerification);
    document.getElementById('fixConditionBtn').addEventListener('click', () => {
      const box = document.getElementById('correctionBox');
      box.style.display = box.style.display === 'none' ? 'block' : 'none';
      document.getElementById('correctionInput').focus();
    });
    document.getElementById('cancelCorrectionBtn').addEventListener('click', () => {
      document.getElementById('correctionBox').style.display = 'none';
    });
    document.getElementById('applyCorrectionBtn').addEventListener('click', () => {
      const note = document.getElementById('correctionInput').value.trim();
      if (!note) return showToast('수정할 조건을 적어 주세요!');
      document.getElementById('correctionBox').style.display = 'none';
      document.getElementById('correctionInput').value = '';
      runSolve(note);
    });
    document.getElementById('similarProblemBtn').addEventListener('click', () => {
      sendFollowUpMessage('방금 푼 문제랑 비슷한 난이도의 연습문제 1개만 내주고, 내가 풀어볼 수 있게 힌트만 살짝 줘! (정답은 맨 아래에 숨겨줘)');
    });

    // Follow-up chat
    document.getElementById('followupSendBtn').addEventListener('click', () => sendFollowUpMessage());
    document.getElementById('followupTextInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendFollowUpMessage();
    });
    document.getElementById('followupAttachBtn').addEventListener('click', () => document.getElementById('followupImgInput').click());
    document.getElementById('followupImgInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const raw = await CropperHandler.readFileAsDataUrl(file);
      state.followupExtraImageUrl = await CropperHandler.compressDataUrl(raw, 1024, 0.82);
      document.getElementById('followupImgChip').style.display = 'inline-flex';
      showToast('🖼️ 추가 풀이 사진이 첨부되었어요!');
    });
    document.getElementById('clearFollowupImgBtn').addEventListener('click', () => {
      state.followupExtraImageUrl = null;
      document.getElementById('followupImgChip').style.display = 'none';
    });

    // Notes filters
    document.querySelectorAll('#notesSubjectFilter .chip').forEach((c) => {
      c.addEventListener('click', () => {
        document.querySelectorAll('#notesSubjectFilter .chip').forEach((x) => x.classList.remove('active'));
        c.classList.add('active');
        state.notesFilterSubject = c.dataset.filter;
        renderNotesList();
      });
    });
    document.getElementById('notesSearchInput').addEventListener('input', (e) => {
      state.notesSearch = e.target.value.trim();
      renderNotesList();
    });
    document.getElementById('toggleUnreviewedBtn').addEventListener('click', (e) => {
      state.notesOnlyUnreviewed = !state.notesOnlyUnreviewed;
      e.target.classList.toggle('active', state.notesOnlyUnreviewed);
      renderNotesList();
    });

    // Mentor talk
    document.getElementById('mentorTalkSendBtn').addEventListener('click', () => sendMentorTalk());
    document.getElementById('mentorTalkInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendMentorTalk();
    });
    document.querySelectorAll('.starter-pill').forEach((p) => {
      p.addEventListener('click', () => sendMentorTalk(p.dataset.msg));
    });
    document.getElementById('clearTalkBtn').addEventListener('click', async () => {
      if (!confirm('멘토 톡 대화 기록을 모두 비울까요?')) return;
      await AppStorage.clearTalkMessages();
      renderMentorTalk();
      showToast('대화를 깔끔하게 비웠어요.');
    });

    // Profile & Settings
    document.getElementById('toggleApiVisBtn').addEventListener('click', (e) => {
      const inp = document.getElementById('apiKeyInput');
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      e.target.textContent = isPwd ? '숨기기' : '보기';
    });

    document.getElementById('saveSettingsBtn').addEventListener('click', () => {
      state.settings = AppStorage.saveSettings({
        apiKey: document.getElementById('apiKeyInput').value.trim(),
        model: document.getElementById('modelSelect').value
      });
      applySettingsToUI();
      showToast('✅ API 설정을 저장했어요!');
    });

    document.getElementById('testApiBtn').addEventListener('click', async () => {
      const resEl = document.getElementById('apiTestResult');
      const tempSettings = {
        ...state.settings,
        apiKey: document.getElementById('apiKeyInput').value.trim(),
        model: document.getElementById('modelSelect').value
      };
      resEl.style.color = '#746254';
      resEl.textContent = '연결 확인 중...';
      try {
        const reply = await GeminiClient.testConnection(tempSettings);
        state.settings = AppStorage.saveSettings({ apiKey: tempSettings.apiKey, model: tempSettings.model });
        applySettingsToUI();
        resEl.style.color = '#26734E';
        resEl.textContent = `✅ 연결 성공! (${reply})`;
      } catch (err) {
        resEl.style.color = '#C94A38';
        resEl.textContent = `❌ 연결 실패: ${err.message}`;
      }
    });

    document.getElementById('saveProfileBtn').addEventListener('click', () => {
      state.settings = AppStorage.saveSettings({
        studentName: document.getElementById('studentNameInput').value.trim() || '나연',
        examDate: document.getElementById('examDateInput').value,
        goalPhrase: document.getElementById('goalPhraseInput').value.trim()
      });
      applySettingsToUI();
      showToast('💛 나연이 맞춤 설정을 적용했어요!');
    });

    // Export / Import Notes
    document.getElementById('exportNotesBtn').addEventListener('click', async () => {
      const json = await AppStorage.exportAllNotes();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `뷰비서_다정쌤_오답노트_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('📤 오답노트 백업 파일을 저장했어요!');
    });

    document.getElementById('importNotesBtn').addEventListener('click', () => {
      document.getElementById('importNotesInput').click();
    });
    document.getElementById('importNotesInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const cnt = await AppStorage.importNotes(text);
        showToast(`📥 오답노트 ${cnt}문제를 복원했어요!`);
        refreshPacemakerStats();
      } catch {
        showToast('백업 파일을 읽는 중 오류가 발생했어요.');
      }
    });
  }

  // ==================== FAMILY PIN LOCK ====================
  const PIN_UNLOCK_SESSION_KEY = 'nayeon_tutor_unlocked_v1';

  async function hashPin(pin) {
    const raw = `dajeong_family_salt::${pin}`;
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return btoa(unescape(encodeURIComponent(raw)));
  }

  function updatePinSettingsUI() {
    const hasPin = Boolean(state.settings.familyPinHash);
    const clearBtn = document.getElementById('clearPinBtn');
    const msgEl = document.getElementById('pinStatusMsg');
    if (clearBtn) clearBtn.style.display = hasPin ? 'inline-block' : 'none';
    if (msgEl) {
      msgEl.style.color = hasPin ? '#26734E' : '#746254';
      msgEl.textContent = hasPin
        ? '🔒 가족 전용 비밀번호 잠금이 켜져 있어요.'
        : '현재 잠금이 꺼져 있어요. 4~6자리 숫자를 입력해 잠금을 켤 수 있어요.';
    }
  }

  function checkFamilyLockOnBoot() {
    const hash = state.settings.familyPinHash;
    if (!hash) return;
    const remembered = localStorage.getItem(PIN_UNLOCK_SESSION_KEY) === hash || sessionStorage.getItem(PIN_UNLOCK_SESSION_KEY) === hash;
    if (!remembered) {
      document.getElementById('pinLockOverlay').style.display = 'flex';
      setTimeout(() => document.getElementById('pinUnlockInput').focus(), 100);
    }
  }

  // ==================== INIT ====================
  document.addEventListener('DOMContentLoaded', () => {
    applySettingsToUI();
    updatePinSettingsUI();
    bindEvents();
    checkFamilyLockOnBoot();

    // PIN Save / Clear / Unlock events
    document.getElementById('savePinBtn').addEventListener('click', async () => {
      const pin = document.getElementById('familyPinInput').value.trim();
      if (!/^\d{4,6}$/.test(pin)) {
        return showToast('숫자 4~6자리로 입력해 주세요!');
      }
      const hashed = await hashPin(pin);
      state.settings = AppStorage.saveSettings({ familyPinHash: hashed });
      localStorage.setItem(PIN_UNLOCK_SESSION_KEY, hashed);
      document.getElementById('familyPinInput').value = '';
      updatePinSettingsUI();
      showToast('🔒 우리 가족 전용 잠금이 설정되었어요!');
    });

    document.getElementById('clearPinBtn').addEventListener('click', () => {
      if (!confirm('가족 비밀번호 잠금을 해제할까요?')) return;
      state.settings = AppStorage.saveSettings({ familyPinHash: '' });
      localStorage.removeItem(PIN_UNLOCK_SESSION_KEY);
      sessionStorage.removeItem(PIN_UNLOCK_SESSION_KEY);
      updatePinSettingsUI();
      showToast('잠금이 해제되었어요.');
    });

    async function tryUnlock() {
      const pin = document.getElementById('pinUnlockInput').value.trim();
      const errEl = document.getElementById('pinUnlockErr');
      if (!pin) return;
      const hashed = await hashPin(pin);
      if (hashed === state.settings.familyPinHash) {
        if (document.getElementById('pinRememberCheck').checked) {
          localStorage.setItem(PIN_UNLOCK_SESSION_KEY, hashed);
        } else {
          sessionStorage.setItem(PIN_UNLOCK_SESSION_KEY, hashed);
        }
        document.getElementById('pinLockOverlay').style.display = 'none';
        document.getElementById('pinUnlockInput').value = '';
        errEl.textContent = '';
        showToast('💛 환영해! 오늘도 다정쌤이랑 화이팅!');
      } else {
        errEl.textContent = '비밀번호가 맞지 않아요. 다시 확인해 주세요!';
        document.getElementById('pinUnlockInput').select();
      }
    }

    document.getElementById('pinUnlockBtn').addEventListener('click', tryUnlock);
    document.getElementById('pinUnlockInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryUnlock();
    });
  });
})();
